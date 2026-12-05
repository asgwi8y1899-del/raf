import { createHash, timingSafeEqual } from "node:crypto";
import { SYNC_TABLES, coerceRow, type SyncRow, type SyncTable } from "./rows.ts";

export function parseAllowedKeys(envList: string | undefined, fallback: string) {
  const fromEnv = (envList ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (fromEnv.length > 0) return fromEnv;
  const fileKey = fallback.trim();
  return fileKey ? [fileKey] : [];
}

export function pharmacyIdForKey(key: string) {
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}

function sameSecret(expected: string, presented: string) {
  const left = createHash("sha256").update(expected).digest();
  const right = createHash("sha256").update(presented).digest();
  return timingSafeEqual(left, right);
}

export function authorizeHeader(presented: string | null, allowed: string[]) {
  const key = (presented ?? "").trim();
  if (!key || allowed.length === 0) return { ok: false as const };
  const match = allowed.find((candidate) => sameSecret(candidate, key));
  if (!match) return { ok: false as const };
  return { ok: true as const, pharmacyId: pharmacyIdForKey(match) };
}

export function collectPushRows(
  body: unknown,
): { ok: true; tables: Record<SyncTable, SyncRow[]> } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "invalid body" };
  const tablesIn = (body as { tables?: unknown }).tables;
  if (!tablesIn || typeof tablesIn !== "object") return { ok: false, error: "invalid tables" };
  const tables = {} as Record<SyncTable, SyncRow[]>;
  for (const table of SYNC_TABLES) {
    const list = (tablesIn as Record<string, unknown>)[table];
    tables[table] = [];
    if (list == null) continue;
    if (!Array.isArray(list)) return { ok: false, error: "invalid table" };
    if (list.length > 2000) return { ok: false, error: "too many rows" };
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const row = coerceRow(table, item as Record<string, unknown>);
      if (row) tables[table].push(row);
    }
  }
  return { ok: true, tables };
}
