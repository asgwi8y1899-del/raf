import type { Batch, Medicine, Pull } from "./types";

export function stockOf(medicine: Medicine) {
  return medicine.batches.reduce((sum, batch) => sum + batch.qty, 0);
}

export function nearestExpiry(medicine: Medicine) {
  const dates = medicine.batches.filter((batch) => batch.qty > 0).map((batch) => batch.expiry);
  if (!dates.length) return null;
  return dates.sort()[0] ?? null;
}

export function pullFrom(batches: Batch[], qty: number, todayIso: string) {
  const next = batches
    .map((batch) => ({ ...batch }))
    .sort((a, b) => {
      const aExpired = a.expiry < todayIso ? 1 : 0;
      const bExpired = b.expiry < todayIso ? 1 : 0;
      if (aExpired !== bExpired) return aExpired - bExpired;
      return a.expiry.localeCompare(b.expiry);
    });

  let need = qty;
  const pulls: Pull[] = [];
  for (const batch of next) {
    if (need <= 0) break;
    const use = Math.min(batch.qty, need);
    if (use <= 0) continue;
    batch.qty -= use;
    need -= use;
    pulls.push({ batchId: batch.id, code: batch.code, qty: use, expiry: batch.expiry });
  }
  if (need > 0) return null;
  return { batches: next.filter((batch) => batch.qty > 0), pulls };
}
