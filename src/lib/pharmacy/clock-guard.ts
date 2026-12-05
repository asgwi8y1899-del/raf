/** حماية ساعة الجهاز: أعلى وقت شوهد، تقدير السيرفر، ومنع البيع فقط. */

export const ROLLBACK_MS = 10 * 60 * 1000;
export const OFFLINE_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;
export const CLOCK_MESSAGE = "الوقت غير صحيح، صحّح ساعة الهاتف أو اتصل بالإنترنت";
export const OFFLINE_MESSAGE = "يلزم الاتصال بالإنترنت قبل البيع الجديد. مضى أكثر من ٧ أيام بدون مزامنة.";

export type Sample = { wallMs: number; monoMs: number; session: string };

export type ClockRecord = {
  maxSeenMs: number;
  firstSeenMs: number;
  originWallMs: number;
  originMonoMs: number;
  originSession: string;
  serverMs: number;
  syncWallMs: number;
  syncMonoMs: number;
  syncSession: string;
  elapsedMs: number;
  lastDeviceMs: number;
  trustServer: 0 | 1;
  tamperLatch: 0 | 1;
};

export type ClockIssue = "clock" | "offline";

export type ClockVerdict = {
  trustedMs: number;
  deviceMs: number;
  serverEstimateMs: number | null;
  elapsedMs: number;
  rollback: boolean;
  offlineExpired: boolean;
  block: ClockIssue | null;
  message: string | null;
  next: ClockRecord;
};

const SESSION = `s${Math.random().toString(36).slice(2, 12)}`;

let memory: ClockRecord | null = null;
let sampleOverride: Sample | null = null;

export function clockSession() {
  return SESSION;
}

export function liveSample(): Sample {
  const mono = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : 0;
  return { wallMs: Date.now(), monoMs: mono, session: SESSION };
}

export function currentSample(): Sample {
  return sampleOverride ?? liveSample();
}

export function installClock(record: ClockRecord | null, sample?: Sample | null) {
  memory = record;
  if (sample !== undefined) sampleOverride = sample;
}

export function takeClock() {
  return memory;
}

export function freshClock(sample: Sample, floorMs = 0): ClockRecord {
  const seen = Math.max(sample.wallMs, floorMs > 0 ? floorMs : 0);
  return {
    maxSeenMs: seen,
    firstSeenMs: sample.wallMs,
    originWallMs: sample.wallMs,
    originMonoMs: sample.monoMs,
    originSession: sample.session,
    serverMs: 0,
    syncWallMs: 0,
    syncMonoMs: 0,
    syncSession: "",
    elapsedMs: 0,
    lastDeviceMs: sample.wallMs,
    trustServer: 0,
    tamperLatch: 0,
  };
}

/** نفس الجلسة: ساعة رتيبة لا تتأثر بتغيير الساعة. بعد إعادة التشغيل: فرق Date.now. */
export function anchorElapsed(wallMs: number, monoMs: number, session: string, sample: Sample) {
  if (session && sample.session === session) {
    const mono = sample.monoMs - monoMs;
    if (mono >= 0) return mono;
  }
  return sample.wallMs - wallMs;
}

export function trustedMillis(deviceMs: number, maxSeenMs: number, serverMs: number | null) {
  return Math.max(deviceMs, maxSeenMs > 0 ? maxSeenMs : 0, serverMs ?? 0);
}

export function encodeClock(record: ClockRecord) {
  return [
    Math.round(record.maxSeenMs),
    Math.round(record.firstSeenMs),
    Math.round(record.originWallMs),
    Math.round(record.originMonoMs),
    sanitize(record.originSession),
    Math.round(record.serverMs),
    Math.round(record.syncWallMs),
    Math.round(record.syncMonoMs),
    sanitize(record.syncSession),
    Math.round(record.elapsedMs),
    Math.round(record.lastDeviceMs),
    record.trustServer ? 1 : 0,
    record.tamperLatch ? 1 : 0,
  ].join("|");
}

export function decodeClock(value: string): ClockRecord | null {
  const parts = value.split("|");
  if (parts.length !== 13) return null;
  const nums = [0, 1, 2, 3, 5, 6, 7, 9, 10].map((index) => Number(parts[index]));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const trust = parts[11];
  const latch = parts[12];
  if (trust !== "0" && trust !== "1") return null;
  if (latch !== "0" && latch !== "1") return null;
  return {
    maxSeenMs: nums[0]!,
    firstSeenMs: nums[1]!,
    originWallMs: nums[2]!,
    originMonoMs: nums[3]!,
    originSession: parts[4] ?? "",
    serverMs: nums[4]!,
    syncWallMs: nums[5]!,
    syncMonoMs: nums[6]!,
    syncSession: parts[8] ?? "",
    elapsedMs: nums[7]!,
    lastDeviceMs: nums[8]!,
    trustServer: trust === "1" ? 1 : 0,
    tamperLatch: latch === "1" ? 1 : 0,
  };
}

function sanitize(value: string) {
  return value.replace(/[|\r\n]/g, "");
}

export function evaluateClock(
  prior: ClockRecord | null,
  sample: Sample,
  opts: { tampered?: boolean; floorMs?: number; mode: "open" | "sale" | "read"; saleMs?: number },
): ClockVerdict {
  const floor = opts.floorMs && opts.floorMs > 0 ? opts.floorMs : 0;
  if (!prior) {
    const next = freshClock(sample, floor);
    if (opts.tampered) next.tamperLatch = 1;
    const rollback = next.tamperLatch === 1 || sample.wallMs < next.maxSeenMs - ROLLBACK_MS;
    return pack(sample, null, 0, rollback, false, next);
  }

  const seenFloor = Math.max(prior.maxSeenMs, floor);
  const localElapsed = anchorElapsed(prior.originWallMs, prior.originMonoMs, prior.originSession, sample);
  const localEstimate = prior.firstSeenMs + Math.max(0, localElapsed);
  const syncElapsed = prior.serverMs > 0 ? anchorElapsed(prior.syncWallMs, prior.syncMonoMs, prior.syncSession, sample) : 0;
  const serverEstimate = prior.serverMs > 0 ? prior.serverMs + Math.max(0, syncElapsed) : null;
  const trustedMs = trustedMillis(sample.wallMs, Math.max(seenFloor, localEstimate), serverEstimate);
  const stepped = prior.lastDeviceMs > 0 && sample.wallMs < prior.lastDeviceMs - ROLLBACK_MS;
  let trust = prior.trustServer;
  if (stepped) trust = 0;
  const behindSeen = seenFloor > 0 && sample.wallMs < seenFloor - ROLLBACK_MS;
  const behindServer = serverEstimate != null && sample.wallMs < serverEstimate - ROLLBACK_MS;
  const latched = prior.tamperLatch === 1 || Boolean(opts.tampered);
  const rollback = latched || stepped || (trust ? false : behindSeen || behindServer);
  const sinceElapsed = prior.serverMs > 0 ? Math.max(0, syncElapsed) : Math.max(0, localElapsed);
  const offlineExpired = sinceElapsed > OFFLINE_LIMIT_MS;
  const bump = opts.mode !== "read";
  const saleMs = opts.saleMs && opts.saleMs > 0 ? opts.saleMs : 0;
  const next: ClockRecord = {
    ...prior,
    maxSeenMs: bump ? Math.max(seenFloor, sample.wallMs, localEstimate, serverEstimate ?? 0, saleMs) : seenFloor,
    elapsedMs: prior.serverMs > 0 ? Math.max(0, Math.round(syncElapsed)) : 0,
    lastDeviceMs: bump ? Math.max(prior.lastDeviceMs, sample.wallMs) : prior.lastDeviceMs,
    trustServer: trust,
    tamperLatch: latched ? 1 : 0,
  };
  return pack(sample, serverEstimate, Math.max(0, syncElapsed), rollback, offlineExpired, next, trustedMs);
}

function pack(
  sample: Sample,
  serverEstimateMs: number | null,
  elapsedMs: number,
  rollback: boolean,
  offlineExpired: boolean,
  next: ClockRecord,
  trustedOverride?: number,
): ClockVerdict {
  const trustedMs =
    trustedOverride ??
    trustedMillis(sample.wallMs, next.maxSeenMs, serverEstimateMs);
  let block: ClockIssue | null = null;
  let message: string | null = null;
  if (rollback) {
    block = "clock";
    message = CLOCK_MESSAGE;
  } else if (offlineExpired) {
    block = "offline";
    message = OFFLINE_MESSAGE;
  }
  return {
    trustedMs,
    deviceMs: sample.wallMs,
    serverEstimateMs,
    elapsedMs,
    rollback,
    offlineExpired,
    block,
    message,
    next,
  };
}

export function applyServerTime(prior: ClockRecord, serverMs: number, sample: Sample): ClockRecord {
  return {
    ...prior,
    maxSeenMs: Math.max(prior.maxSeenMs, serverMs, sample.wallMs),
    serverMs,
    syncWallMs: sample.wallMs,
    syncMonoMs: sample.monoMs,
    syncSession: sample.session,
    elapsedMs: 0,
    lastDeviceMs: sample.wallMs,
    trustServer: 1,
    tamperLatch: 0,
  };
}

export function commitObservation(mode: "open" | "sale", saleMs = 0) {
  if (!memory) return null;
  const verdict = evaluateClock(memory, currentSample(), { mode, saleMs });
  memory = verdict.next;
  return verdict;
}

export function trustedNowDate() {
  if (!memory) return new Date(currentSample().wallMs);
  return new Date(evaluateClock(memory, currentSample(), { mode: "read" }).trustedMs);
}

export function peekSalesBlock():
  | { block: false }
  | { block: true; reason: ClockIssue; message: string } {
  if (!memory) return { block: false };
  const verdict = evaluateClock(memory, currentSample(), { mode: "read" });
  if (!verdict.block || !verdict.message) return { block: false };
  return { block: true, reason: verdict.block, message: verdict.message };
}

export async function importHmacKey(raw: Uint8Array) {
  const bytes = new Uint8Array(raw.byteLength);
  bytes.set(raw);
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createHmacKey() {
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  return { raw };
}

export async function signClock(record: ClockRecord, key: CryptoKey) {
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encodeClock(record)));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyClock(record: ClockRecord, macHex: string, key: CryptoKey) {
  const bytes = hexToBytes(macHex);
  if (!bytes) return false;
  return crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(encodeClock(record)));
}

export function bytesToB64(bytes: Uint8Array) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function b64ToBytes(value: string) {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function hexToBytes(value: string) {
  if (!value || value.length % 2 !== 0) return null;
  const out = new Uint8Array(value.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    const n = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
    if (!Number.isFinite(n)) return null;
    out[i] = n;
  }
  return out;
}
