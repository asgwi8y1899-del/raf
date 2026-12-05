import {
  applyServerTime,
  b64ToBytes,
  bytesToB64,
  createHmacKey,
  currentSample,
  decodeClock,
  encodeClock,
  evaluateClock,
  importHmacKey,
  installClock,
  signClock,
  takeClock,
  verifyClock,
  type ClockRecord,
  type ClockVerdict,
} from "./clock-guard";

const KEY = "clock_key";
const RECORD = "clock_record";
const MAC = "clock_mac";

let hmac: CryptoKey | null = null;
let boot: Promise<void> | null = null;

function publish(verdict: ClockVerdict) {
  void import("./store").then(({ usePharmacy }) => {
    usePharmacy.setState({
      trustedAt: verdict.trustedMs,
      clockMessage: verdict.message,
      clockBlock: verdict.block,
    });
  });
}

function saleFloor() {
  return import("./store").then(({ usePharmacy }) => {
    let max = 0;
    for (const sale of usePharmacy.getState().sales) {
      const ms = Date.parse(sale.at);
      if (Number.isFinite(ms) && ms > max) max = ms;
    }
    return max;
  });
}

async function loadKey() {
  const { metaGet, metaSet } = await import("./local-db");
  const saved = await metaGet(KEY);
  if (saved) {
    hmac = await importHmacKey(b64ToBytes(saved));
    return;
  }
  const created = await createHmacKey();
  hmac = await importHmacKey(created.raw);
  await metaSet(KEY, bytesToB64(created.raw));
}

async function readSigned(): Promise<{ prior: ClockRecord | null; tampered: boolean }> {
  const { metaGet } = await import("./local-db");
  const body = await metaGet(RECORD);
  const mac = await metaGet(MAC);
  if (!body && !mac) return { prior: null, tampered: false };
  const parsed = body ? decodeClock(body) : null;
  if (!parsed || !mac || !hmac || !(await verifyClock(parsed, mac, hmac))) return { prior: null, tampered: true };
  return { prior: parsed, tampered: false };
}

export async function writeClock(record: ClockRecord) {
  if (!hmac) return;
  const { metaSet } = await import("./local-db");
  const mac = await signClock(record, hmac);
  await metaSet(RECORD, encodeClock(record));
  await metaSet(MAC, mac);
}

async function doBoot() {
  try {
    await loadKey();
    const { prior, tampered } = await readSigned();
    const floor = tampered ? await saleFloor() : 0;
    const sample = currentSample();
    const verdict = evaluateClock(prior, sample, { tampered, floorMs: floor, mode: "open" });
    installClock(verdict.next);
    await writeClock(verdict.next);
    publish(verdict);
  } catch (err) {
    console.warn("[pharmacy] clock guard unavailable", err);
  }
}

export function bootClock() {
  boot ??= doBoot();
  return boot;
}

export async function refreshClock() {
  await bootClock();
  const prior = takeClock();
  if (!prior) return;
  const verdict = evaluateClock(prior, currentSample(), { mode: "open" });
  installClock(verdict.next);
  await writeClock(verdict.next);
  publish(verdict);
}

export async function noteSale(ms: number) {
  await bootClock();
  const prior = takeClock();
  if (!prior) return;
  const verdict = evaluateClock(prior, currentSample(), { mode: "sale", saleMs: ms });
  installClock(verdict.next);
  await writeClock(verdict.next);
  publish(verdict);
}

export async function acceptServerTime(iso: string) {
  await bootClock();
  const prior = takeClock();
  const ms = Date.parse(iso);
  if (!prior || !Number.isFinite(ms)) return;
  const sample = currentSample();
  const next = applyServerTime(prior, ms, sample);
  installClock(next);
  const verdict = evaluateClock(next, sample, { mode: "read" });
  await writeClock(next);
  publish(verdict);
}

export function resetClockModule() {
  boot = null;
  hmac = null;
  installClock(null, null);
}

export async function persistCurrent() {
  const record = takeClock();
  if (!record) return;
  try {
    await bootClock();
    installClock(record);
    await writeClock(record);
  } catch (err) {
    console.warn("[pharmacy] clock save failed", err);
  }
}
