import { COLUMNS, SYNC_TABLES, type SyncTable } from "./rows.ts";

export const PULL_LIMIT = 500;

export function upsertStatement(table: SyncTable) {
  if (!SYNC_TABLES.includes(table)) throw new Error("unknown table");
  const cols = COLUMNS[table];
  const insertCols = ["pharmacy_id", ...cols, "received_at"];
  const placeholders = cols.map((_, index) => `$${index + 2}`).join(", ");
  const updates = cols
    .filter((col) => col !== "id")
    .map((col) => `${col} = excluded.${col}`)
    .concat("received_at = now()");
  return `insert into ${table} (${insertCols.join(", ")}) values ($1, ${placeholders}, now()) on conflict (pharmacy_id, id) do update set ${updates.join(", ")} where ${table}.updated_at < excluded.updated_at`;
}

export function pullStatement(table: SyncTable) {
  if (!SYNC_TABLES.includes(table)) throw new Error("unknown table");
  return `select ${COLUMNS[table].join(", ")}, received_at from ${table} where pharmacy_id = $1 and received_at > $2 order by received_at asc limit ${PULL_LIMIT + 1}`;
}
