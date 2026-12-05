import type { PharmacyData } from "./types";
import {
  SYNC_TABLES,
  coerceRow,
  emptyMaps,
  mapsFromRows,
  parseCart,
  planWrites,
  rowsFromState,
  schemaSql,
  shouldApply,
  stateFromRows,
  upsertSql,
  rowValues,
  type SyncRow,
  type SyncTable,
  type TableMaps,
} from "./rows";

type Store = {
  read(table: SyncTable): Promise<Record<string, unknown>[]>;
  write(table: SyncTable, row: SyncRow): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
  commit(): Promise<void>;
};

let baseline: TableMaps = emptyMaps();
let enabled = false;
let pendingImport = false;
let pending: PharmacyData | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
let storePromise: Promise<Store> | null = null;

export function persistEnabled() {
  return enabled;
}

export function setPersistEnabled(value: boolean) {
  enabled = value;
  if (value && pending && !timer) {
    timer = setTimeout(() => {
      timer = null;
      void flushPersist();
    }, 300);
  }
}

export function schedulePersist(data: PharmacyData) {
  pending = data;
  if (!enabled) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushPersist();
  }, 300);
}

export function flushPersist(latest?: PharmacyData) {
  if (latest) pending = latest;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const data = pending;
  pending = null;
  if (!data) return chain;
  const snapshot = data;
  chain = chain.then(() => writeDiff(snapshot)).catch((err) => {
    console.warn("[pharmacy] local save failed", err);
  });
  return chain;
}

async function openStore(): Promise<Store> {
  storePromise ??= createStore().catch((err) => {
    storePromise = null;
    throw err;
  });
  return storePromise;
}

async function createStore(): Promise<Store> {
  if (typeof window === "undefined") return memoryStore();
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) return await capacitorStore();
  } catch (err) {
    console.warn("[pharmacy] native sqlite unavailable", err);
  }
  try {
    return await sqlJsStore();
  } catch (err) {
    console.warn("[pharmacy] sql.js unavailable, using memory", err);
    return memoryStore();
  }
}

function memoryStore(): Store {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const meta = new Map<string, string>();
  for (const table of SYNC_TABLES) tables.set(table, new Map());
  return {
    async read(table) {
      return [...(tables.get(table)?.values() ?? [])];
    },
    async write(table, row) {
      tables.get(table)?.set(row.id, { ...row });
    },
    async getMeta(key) {
      return meta.get(key) ?? null;
    },
    async setMeta(key, value) {
      meta.set(key, value);
    },
    async commit() {},
  };
}

async function sqlJsStore(): Promise<Store> {
  const loaded = await import("sql.js");
  const initSqlJs = loaded.default;
  const wasm = await import("sql.js/dist/sql-wasm.wasm?url");
  const SQL = await initSqlJs({ locateFile: () => wasm.default });
  const saved = await idbGet("db");
  const db = saved ? new SQL.Database(saved) : new SQL.Database();
  db.exec(schemaSql());
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const exportNow = () => db.export();
  return {
    async read(table) {
      const stmt = db.prepare(`select * from ${table}`);
      const rows: Record<string, unknown>[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      stmt.free();
      return rows;
    },
    async write(table, row) {
      db.run(upsertSql(table), rowValues(table, row));
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = null;
        void idbSet("db", exportNow());
      }, 200);
    },
    async getMeta(key) {
      const stmt = db.prepare("select value from app_meta where key = ?");
      stmt.bind([key]);
      const value = stmt.step() ? strOrNull(stmt.getAsObject().value) : null;
      stmt.free();
      return value;
    },
    async setMeta(key, value) {
      db.run("insert into app_meta (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", [key, value]);
    },
    async commit() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      await idbSet("db", exportNow());
    },
  };
}

async function capacitorStore(): Promise<Store> {
  const { CapacitorSQLite, SQLiteConnection } = await import("@capacitor-community/sqlite");
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const name = "pharmacy";
  const existing = await sqlite.isConnection(name, false);
  const db = existing.result
    ? await sqlite.retrieveConnection(name, false)
    : await sqlite.createConnection(name, false, "no-encryption", 1, false);
  await db.open();
  await db.execute(schemaSql());
  return {
    async read(table) {
      const result = await db.query(`select * from ${table}`);
      return (result.values ?? []).filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && "id" in row);
    },
    async write(table, row) {
      await db.run(upsertSql(table), rowValues(table, row));
    },
    async getMeta(key) {
      const result = await db.query("select value from app_meta where key = ?", [key]);
      const row = result.values?.find((item) => item && typeof item === "object" && "value" in item);
      return row ? strOrNull(row.value) : null;
    },
    async setMeta(key, value) {
      await db.run("insert into app_meta (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", [key, value]);
    },
    async commit() {},
  };
}

function strOrNull(value: unknown) {
  return typeof value === "string" ? value : value == null ? null : String(value);
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("raff-pharmacy-sqlite", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("files")) request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idbGet(key: string): Promise<Uint8Array | null> {
  return idb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction("files", "readonly");
        const request = tx.objectStore("files").get(key);
        request.onsuccess = () => {
          const value = request.result;
          if (value instanceof Uint8Array) resolve(value);
          else if (value instanceof ArrayBuffer) resolve(new Uint8Array(value));
          else resolve(null);
        };
        request.onerror = () => reject(request.error);
      }),
  );
}

function idbSet(key: string, value: Uint8Array): Promise<void> {
  return idb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

async function readGrouped(store: Store) {
  const grouped = {} as Record<SyncTable, SyncRow[]>;
  for (const table of SYNC_TABLES) {
    const raw = await store.read(table);
    grouped[table] = [];
    for (const item of raw) {
      const row = coerceRow(table, item);
      if (row) grouped[table].push(row);
    }
  }
  return grouped;
}

async function readMeta(store: Store) {
  return {
    cart: parseCart(await store.getMeta("cart")),
    pinHash: (await store.getMeta("pin_hash")) || null,
    deviceId: (await store.getMeta("device_id")) ?? "",
  };
}

export async function loadPersisted(fallback: PharmacyData): Promise<PharmacyData | null> {
  if (typeof window === "undefined") return null;
  const store = await openStore();
  const grouped = await readGrouped(store);
  const hasRows = SYNC_TABLES.some((table) => grouped[table].length > 0);
  if (hasRows) {
    baseline = mapsFromRows(grouped);
    return stateFromRows(grouped, await readMeta(store), fallback);
  }
  const legacy = readLegacy();
  baseline = emptyMaps();
  if (legacy) {
    pendingImport = true;
    return legacy;
  }
  return null;
}

export async function readState(fallback: PharmacyData) {
  const store = await openStore();
  const grouped = await readGrouped(store);
  baseline = mapsFromRows(grouped);
  return stateFromRows(grouped, await readMeta(store), fallback);
}

export async function readSyncMeta() {
  const store = await openStore();
  return {
    serverUrl: (await store.getMeta("server_url")) ?? "",
    lastSyncAt: (await store.getMeta("last_sync_at")) || null,
    lastSyncMessage: (await store.getMeta("last_sync_message")) || "لم تتم المزامنة بعد",
    pendingImport,
  };
}

export async function metaGet(key: string) {
  const store = await openStore();
  return store.getMeta(key);
}

export async function metaSet(key: string, value: string) {
  const store = await openStore();
  await store.setMeta(key, value);
  await store.commit();
}

export function saveServerUrl(url: string) {
  return metaSet("server_url", url.trim());
}

export function dirtyPayload() {
  const tables = {} as Record<SyncTable, SyncRow[]>;
  for (const table of SYNC_TABLES) {
    tables[table] = [...baseline[table].values()].filter((row) => row.synced === 0);
  }
  return tables;
}

export async function markPushed(sent: Record<SyncTable, SyncRow[]>) {
  const store = await openStore();
  let changed = false;
  for (const table of SYNC_TABLES) {
    for (const row of sent[table] ?? []) {
      const local = baseline[table].get(row.id);
      if (!local || local.updated_at !== row.updated_at || local.synced === 1) continue;
      const next = { ...local, synced: 1 };
      await store.write(table, next);
      baseline[table].set(row.id, next);
      changed = true;
    }
  }
  if (changed) await store.commit();
}

export async function applyRemote(tables: Partial<Record<SyncTable, unknown[]>>) {
  const store = await openStore();
  for (const table of SYNC_TABLES) {
    const list = tables[table];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const row = coerceRow(table, item as Record<string, unknown>);
      if (!row) continue;
      row.synced = 1;
      if (!shouldApply(baseline[table].get(row.id), row)) continue;
      await store.write(table, row);
      baseline[table].set(row.id, row);
    }
  }
  await store.commit();
}

async function writeDiff(data: PharmacyData) {
  const now = new Date().toISOString();
  const next = rowsFromState(data, [...baseline.license.values()]);
  const writes = planWrites(baseline, next, data.license.deviceId, now);
  const store = await openStore();
  let content = false;
  for (const write of writes) {
    await store.write(write.table, write.row);
    baseline[write.table].set(write.row.id, write.row);
    if (write.row.synced === 0 && write.row.updated_at === now) content = true;
  }
  await store.setMeta("cart", JSON.stringify(data.cart));
  await store.setMeta("pin_hash", data.pinHash ?? "");
  await store.setMeta("device_id", data.license.deviceId);
  await store.commit();
  if (pendingImport) {
    try {
      localStorage.removeItem("raff-pharmacy-v1");
    } catch {
      /* ignore */
    }
    pendingImport = false;
  }
  if (content) {
    const { scheduleSync } = await import("./sync-client");
    scheduleSync();
  }
}

function readLegacy(): PharmacyData | null {
  try {
    const raw = localStorage.getItem("raff-pharmacy-v1");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: PharmacyData };
    const state = parsed.state ?? (parsed as PharmacyData);
    if (!state || !Array.isArray(state.medicines) || !state.license?.deviceId) return null;
    return {
      pharmacyName: state.pharmacyName || "صيدلية",
      pharmacistName: state.pharmacistName || "",
      supportWhatsapp: state.supportWhatsapp || "",
      medicines: state.medicines,
      customers: Array.isArray(state.customers) ? state.customers : [],
      sales: Array.isArray(state.sales) ? state.sales : [],
      expenses: Array.isArray(state.expenses) ? state.expenses : [],
      cart: Array.isArray(state.cart) ? state.cart : [],
      license: state.license,
      pinHash: state.pinHash ?? null,
    };
  } catch {
    return null;
  }
}

if (typeof window !== "undefined") {
  void openStore().catch((err) => console.warn("[pharmacy] database open failed", err));
}
