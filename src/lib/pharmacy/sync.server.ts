import { getSql } from "@/lib/db";
import { SYNC_TABLES, coerceRow, rowValues, type SyncTable } from "./rows";
import { PHARMACY_KEY_HEADER, SYNC_API_KEY } from "./sync-config";
import { authorizeHeader, collectPushRows, parseAllowedKeys } from "./sync-auth";
import { PULL_LIMIT, pullStatement, upsertStatement } from "./sync-sql";

function allowedKeys() {
  const env = [process.env.PHARMACY_SYNC_KEY, process.env.PHARMACY_SYNC_KEYS].filter(Boolean).join(",");
  return parseAllowedKeys(env, SYNC_API_KEY);
}

export function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin");
  return {
    "access-control-allow-origin": origin && origin !== "null" ? origin : "*",
    "access-control-allow-headers": `content-type, ${PHARMACY_KEY_HEADER}`,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

function json(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...corsHeaders(request),
    },
  });
}

export function handleOptions(request: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

function authorize(request: Request) {
  const result = authorizeHeader(request.headers.get(PHARMACY_KEY_HEADER), allowedKeys());
  if (!result.ok) return { ok: false as const, response: json(request, { error: "unauthorized" }, 401) };
  return { ok: true as const, pharmacyId: result.pharmacyId };
}

function isoStamp(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === "string" || typeof value === "number") {
    const time = new Date(value).getTime();
    if (Number.isFinite(time)) return new Date(time).toISOString();
  }
  return "";
}

export async function handlePush(request: Request) {
  const auth = authorize(request);
  if (!auth.ok) return auth.response;
  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return json(request, { error: "invalid body" }, 400);
  }
  if (raw.length > 1_500_000) return json(request, { error: "too large" }, 413);
  let parsed: unknown;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    return json(request, { error: "invalid body" }, 400);
  }
  const collected = collectPushRows(parsed);
  if (!collected.ok) return json(request, { error: collected.error }, 400);

  const accepted = {} as Record<SyncTable, number>;
  try {
    const sql = await getSql();
    for (const table of SYNC_TABLES) {
      accepted[table] = 0;
      const statement = upsertStatement(table);
      for (const row of collected.tables[table]) {
        await sql.query(statement, [auth.pharmacyId, ...rowValues(table, row)]);
        accepted[table] += 1;
      }
    }
  } catch (err) {
    console.error("[pharmacy] sync push failed", err);
    return json(request, { error: "sync failed" }, 500);
  }
  return json(request, { ok: true, accepted, server_time: new Date().toISOString() });
}

export async function handlePull(request: Request) {
  const auth = authorize(request);
  if (!auth.ok) return auth.response;
  const sinceParam = new URL(request.url).searchParams.get("since") ?? "";
  let since = new Date(0);
  if (sinceParam) {
    const time = Date.parse(sinceParam);
    if (!Number.isFinite(time)) return json(request, { error: "bad since" }, 400);
    since = new Date(time);
  }
  const startedAt = new Date();
  let cursor = startedAt.toISOString();
  let more = false;
  const tables = {} as Record<SyncTable, Record<string, string | number>[]>;
  try {
    const sql = await getSql();
    for (const table of SYNC_TABLES) {
      const rows = await sql.query<Record<string, unknown>>(pullStatement(table), [auth.pharmacyId, since]);
      let page = rows;
      if (rows.length > PULL_LIMIT) {
        more = true;
        page = rows.slice(0, PULL_LIMIT);
        const last = isoStamp(page[page.length - 1]?.received_at);
        if (last && last < cursor) cursor = last;
      }
      const out: Record<string, string | number>[] = [];
      for (const row of page) {
        const coerced = coerceRow(table, row);
        if (!coerced) continue;
        coerced.synced = 1;
        out.push(coerced);
      }
      tables[table] = out;
    }
  } catch (err) {
    console.error("[pharmacy] sync pull failed", err);
    return json(request, { error: "sync failed" }, 500);
  }
  if (!more) cursor = startedAt.toISOString();
  return json(request, { ok: true, cursor, more, tables, server_time: startedAt.toISOString() });
}
