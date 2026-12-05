import { PHARMACY_KEY_HEADER, resolveServerUrl, resolveSyncKey } from "./sync-config";
import type { SyncTable } from "./rows";

type PullBody = {
  ok?: boolean;
  cursor?: string;
  more?: boolean;
  tables?: Partial<Record<SyncTable, unknown[]>>;
  error?: string;
  server_time?: string;
};

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;

function rewind(iso: string) {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Date(time - 5000).toISOString();
}

async function endpointFor(path: string, override: string) {
  const base = resolveServerUrl(override);
  if (base) return `${base}${path}`;
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) return "";
  } catch {
    /* المتصفح لا يملك الإضافة، فيُستخدم نفس الموقع */
  }
  return path;
}

async function remember(message: string, at?: string) {
  const { metaSet } = await import("./local-db");
  const { usePharmacy } = await import("./store");
  if (at) {
    await metaSet("last_sync_at", at);
    usePharmacy.setState({ lastSyncAt: at });
  }
  await metaSet("last_sync_message", message);
  usePharmacy.setState({ lastSyncMessage: message });
}

export function scheduleSync() {
  if (typeof window === "undefined") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runSync();
  }, 4000);
}

export function runSync() {
  if (inflight) return inflight;
  inflight = doSync().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function doSync() {
  const { usePharmacy, pharmacySnapshot } = await import("./store");
  const state = usePharmacy.getState();
  const key = resolveSyncKey(state.syncKey);
  if (!key) {
    await remember("أدخل مفتاح الصيدلية أولاً");
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    await remember("لا يوجد اتصال. البيانات محفوظة على الجهاز.");
    return;
  }
  const pushUrl = await endpointFor("/api/sync/push", state.serverUrl);
  if (!pushUrl) {
    await remember("ضع عنوان السيرفر في شاشة الاشتراك.");
    return;
  }

  const { applyRemote, dirtyPayload, flushPersist, markPushed, metaGet, metaSet, readState, setPersistEnabled } =
    await import("./local-db");
  usePharmacy.setState({ syncing: true });
  try {
    await flushPersist(pharmacySnapshot(usePharmacy.getState()));
    const dirty = dirtyPayload();
    const controller = new AbortController();
    const kill = setTimeout(() => controller.abort(), 20000);
    let pushStatus = 0;
    let serverTime = "";
    try {
      const pushRes = await fetch(pushUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [PHARMACY_KEY_HEADER]: key,
        },
        body: JSON.stringify({ device_id: usePharmacy.getState().license.deviceId, tables: dirty }),
        signal: controller.signal,
      });
      pushStatus = pushRes.status;
      if (pushRes.ok) {
        const pushBody = (await pushRes.json().catch(() => null)) as { server_time?: string } | null;
        if (pushBody?.server_time) serverTime = pushBody.server_time;
      } else if (pushRes.status !== 401) {
        throw new Error(`push ${pushRes.status}`);
      }
    } finally {
      clearTimeout(kill);
    }
    if (pushStatus === 401) {
      await remember("رُفض المفتاح. تحقق من مفتاح الصيدلية.");
      return;
    }
    await markPushed(dirty);

    let cursor = (await metaGet("sync_cursor")) ?? "";
    for (let page = 0; page < 20; page += 1) {
      const since = rewind(cursor);
      const pullUrl = await endpointFor(`/api/sync/pull?since=${encodeURIComponent(since)}`, usePharmacy.getState().serverUrl);
      if (!pullUrl) throw new Error("missing server");
      const pullController = new AbortController();
      const pullKill = setTimeout(() => pullController.abort(), 20000);
      let body: PullBody;
      try {
        const pullRes = await fetch(pullUrl, {
          headers: { [PHARMACY_KEY_HEADER]: key },
          signal: pullController.signal,
        });
        if (pullRes.status === 401) {
          await remember("رُفض المفتاح. تحقق من مفتاح الصيدلية.");
          return;
        }
        if (!pullRes.ok) throw new Error(`pull ${pullRes.status}`);
        body = (await pullRes.json()) as PullBody;
        if (body.server_time) serverTime = body.server_time;
      } finally {
        clearTimeout(pullKill);
      }
      if (body.tables) await applyRemote(body.tables);
      if (body.cursor) cursor = body.cursor;
      if (!body.more) break;
    }
    if (cursor) await metaSet("sync_cursor", cursor);
    if (serverTime) {
      const { acceptServerTime } = await import("./clock-persist");
      await acceptServerTime(serverTime);
    }

    const { buildSeed } = await import("./seed");
    const next = await readState(buildSeed());
    const at = new Date().toISOString();
    const message = "تمت المزامنة";
    await metaSet("last_sync_at", at);
    await metaSet("last_sync_message", message);
    const latest = usePharmacy.getState();
    setPersistEnabled(false);
    usePharmacy.setState({
      ...next,
      view: latest.view,
      serverUrl: latest.serverUrl,
      syncKey: latest.syncKey,
      syncing: false,
      lastSyncAt: at,
      lastSyncMessage: message,
    });
    setPersistEnabled(true);
  } catch (err) {
    console.warn("[pharmacy] sync failed", err);
    await remember("تعذرت المزامنة. البيانات محفوظة على الجهاز.");
  } finally {
    if (usePharmacy.getState().syncing) usePharmacy.setState({ syncing: false });
  }
}

export { resolveSyncKey };
