import { stableUuid } from "./ids.ts";
import type { CartLine, Customer, Expense, LedgerEntry, LicenseStatus, Medicine, PharmacyData, Pull, Sale } from "./types";

export const SYNC_TABLES = [
  "medicines",
  "batches",
  "sales",
  "sale_items",
  "customers",
  "debts",
  "payments",
  "expenses",
  "license",
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

export type SyncRow = {
  id: string;
  updated_at: string;
  deleted: number;
  synced: number;
  device_id: string;
  position: number;
} & Record<string, string | number>;

const INT_COLS = new Set([
  "sale_price",
  "cost_price",
  "reorder_at",
  "qty",
  "total",
  "unit_price",
  "amount",
  "position",
  "deleted",
  "synced",
]);

const SKIP = new Set(["updated_at", "synced", "device_id", "position", "deleted"]);

export const COLUMNS: Record<SyncTable, string[]> = {
  medicines: ["id", "name", "generic", "barcode", "form", "sale_price", "cost_price", "reorder_at", "position", "updated_at", "deleted", "synced", "device_id"],
  batches: ["id", "medicine_id", "code", "expiry", "qty", "position", "updated_at", "deleted", "synced", "device_id"],
  sales: ["id", "at", "total", "kind", "customer_id", "customer_name", "position", "updated_at", "deleted", "synced", "device_id"],
  sale_items: ["id", "sale_id", "medicine_id", "name", "qty", "unit_price", "pulls", "position", "updated_at", "deleted", "synced", "device_id"],
  customers: ["id", "name", "phone", "position", "updated_at", "deleted", "synced", "device_id"],
  debts: ["id", "customer_id", "at", "due", "amount", "note", "sale_id", "position", "updated_at", "deleted", "synced", "device_id"],
  payments: ["id", "customer_id", "at", "amount", "note", "sale_id", "position", "updated_at", "deleted", "synced", "device_id"],
  expenses: ["id", "at", "amount", "label", "position", "updated_at", "deleted", "synced", "device_id"],
  license: ["id", "device_id", "status", "trial_ends", "active_until", "pharmacy_name", "pharmacist_name", "support_whatsapp", "position", "updated_at", "deleted", "synced"],
};

export function schemaSql() {
  const typeOf = (col: string) => (INT_COLS.has(col) ? "integer" : "text");
  const tables = SYNC_TABLES.map((table) => {
    const cols = COLUMNS[table].map((col) => {
      if (col === "id") return "id text primary key";
      const fallback = INT_COLS.has(col) ? "0" : "''";
      return `${col} ${typeOf(col)} not null default ${fallback}`;
    });
    return `create table if not exists ${table} (${cols.join(", ")});\ncreate index if not exists ${table}_updated_idx on ${table} (updated_at);`;
  });
  return `${tables.join("\n")}\ncreate table if not exists app_meta (key text primary key, value text not null);`;
}

export function upsertSql(table: SyncTable) {
  const cols = COLUMNS[table];
  const updates = cols.filter((col) => col !== "id").map((col) => `${col} = excluded.${col}`);
  return `insert into ${table} (${cols.join(", ")}) values (${cols.map(() => "?").join(", ")}) on conflict(id) do update set ${updates.join(", ")}`;
}

export function rowValues(table: SyncTable, row: SyncRow) {
  return COLUMNS[table].map((col) => {
    const value = row[col];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") return value;
    return INT_COLS.has(col) ? 0 : "";
  });
}

export function num(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function str(value: unknown) {
  return value == null ? "" : String(value);
}

export function canonical(row: SyncRow) {
  const copy: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(row)) {
    if (SKIP.has(key)) continue;
    if (typeof value === "number" || typeof value === "string") copy[key] = value;
  }
  const keys = Object.keys(copy).sort();
  return JSON.stringify(keys.map((key) => [key, copy[key]]));
}

export function coerceRow(table: SyncTable, raw: Record<string, unknown>): SyncRow | null {
  const id = str(raw.id).trim();
  if (!id || !str(raw.updated_at)) return null;
  const row: SyncRow = {
    id,
    updated_at: str(raw.updated_at),
    deleted: num(raw.deleted) ? 1 : 0,
    synced: num(raw.synced) ? 1 : 0,
    device_id: str(raw.device_id),
    position: num(raw.position),
  };
  for (const col of COLUMNS[table]) {
    if (col === "id" || col === "updated_at" || col === "deleted" || col === "synced" || col === "device_id" || col === "position") {
      continue;
    }
    row[col] = INT_COLS.has(col) ? Math.round(num(raw[col])) : str(raw[col]);
  }
  return row;
}

export function emptyMaps(): Record<SyncTable, Map<string, SyncRow>> {
  return Object.fromEntries(SYNC_TABLES.map((table) => [table, new Map<string, SyncRow>()])) as Record<
    SyncTable,
    Map<string, SyncRow>
  >;
}

export function mapsFromRows(grouped: Record<SyncTable, SyncRow[]>) {
  const maps = emptyMaps();
  for (const table of SYNC_TABLES) {
    for (const row of grouped[table]) maps[table].set(row.id, row);
  }
  return maps;
}

function blank(id: string, position: number, deviceId: string): SyncRow {
  return { id, position, updated_at: "", deleted: 0, synced: 0, device_id: deviceId };
}

export function rowsFromState(data: PharmacyData, otherLicenses: SyncRow[] = []): Record<SyncTable, SyncRow[]> {
  const deviceId = data.license.deviceId;
  const medicines = data.medicines.map((medicine, index) => ({
    ...blank(medicine.id, index, deviceId),
    name: medicine.name,
    generic: medicine.generic,
    barcode: medicine.barcode,
    form: medicine.form,
    sale_price: Math.round(medicine.salePrice),
    cost_price: Math.round(medicine.costPrice),
    reorder_at: Math.round(medicine.reorderAt),
  }));
  const batches: SyncRow[] = [];
  for (const medicine of data.medicines) {
    medicine.batches.forEach((batch, index) => {
      batches.push({
        ...blank(batch.id, index, deviceId),
        medicine_id: medicine.id,
        code: batch.code,
        expiry: batch.expiry,
        qty: Math.round(batch.qty),
      });
    });
  }
  const sales = data.sales.map((sale, index) => ({
    ...blank(sale.id, index, deviceId),
    at: sale.at,
    total: Math.round(sale.total),
    kind: sale.kind,
    customer_id: sale.customerId ?? "",
    customer_name: sale.customerName ?? "",
  }));
  const saleItems: SyncRow[] = [];
  for (const sale of data.sales) {
    sale.lines.forEach((line, index) => {
      saleItems.push({
        ...blank(line.id || stableUuid(`${sale.id}:${index}:${line.medicineId}`), index, deviceId),
        sale_id: sale.id,
        medicine_id: line.medicineId,
        name: line.name,
        qty: Math.round(line.qty),
        unit_price: Math.round(line.unitPrice),
        pulls: JSON.stringify(line.pulls),
      });
    });
  }
  const customers = data.customers.map((customer, index) => ({
    ...blank(customer.id, index, deviceId),
    name: customer.name,
    phone: customer.phone,
  }));
  const debts: SyncRow[] = [];
  const payments: SyncRow[] = [];
  for (const customer of data.customers) {
    customer.entries.forEach((entry, index) => {
      if (entry.kind === "payment") {
        payments.push({
          ...blank(entry.id, index, deviceId),
          customer_id: customer.id,
          at: entry.at,
          amount: Math.round(entry.amount),
          note: entry.note,
          sale_id: entry.saleId ?? "",
        });
        return;
      }
      debts.push({
        ...blank(entry.id, index, deviceId),
        customer_id: customer.id,
        at: entry.at,
        due: entry.due ?? "",
        amount: Math.round(entry.amount),
        note: entry.note,
        sale_id: entry.saleId ?? "",
      });
    });
  }
  const expenses = data.expenses.map((expense, index) => ({
    ...blank(expense.id, index, deviceId),
    at: expense.at,
    amount: Math.round(expense.amount),
    label: expense.label,
  }));
  const mine: SyncRow = {
    ...blank(deviceId, 0, deviceId),
    status: data.license.status,
    trial_ends: data.license.trialEnds,
    active_until: data.license.activeUntil ?? "",
    pharmacy_name: data.pharmacyName,
    pharmacist_name: data.pharmacistName,
    support_whatsapp: data.supportWhatsapp,
  };
  const license = [
    mine,
    ...otherLicenses.filter((row) => row.deleted === 0 && row.id !== mine.id && row.device_id !== deviceId),
  ];
  return {
    medicines,
    batches,
    sales,
    sale_items: saleItems,
    customers,
    debts,
    payments,
    expenses,
    license,
  };
}

export type TableMaps = Record<SyncTable, Map<string, SyncRow>>;

export type PlannedWrite = { table: SyncTable; row: SyncRow };

export function planWrites(prev: TableMaps, next: Record<SyncTable, SyncRow[]>, deviceId: string, now: string): PlannedWrite[] {
  const writes: PlannedWrite[] = [];
  for (const table of SYNC_TABLES) {
    const prevMap = prev[table];
    const seen = new Set<string>();
    for (const row of next[table]) {
      seen.add(row.id);
      const foreign = table === "license" && row.device_id !== "" && row.device_id !== deviceId;
      const positioned: SyncRow = { ...row, device_id: foreign ? row.device_id : deviceId };
      const old = prevMap.get(row.id);
      if (!old || old.deleted || canonical(old) !== canonical(positioned)) {
        if (foreign) continue;
        writes.push({
          table,
          row: { ...positioned, updated_at: now, deleted: 0, synced: 0, device_id: deviceId },
        });
      } else if (old.position !== positioned.position) {
        writes.push({ table, row: { ...old, position: positioned.position } });
      }
    }
    for (const [id, old] of prevMap) {
      if (seen.has(id) || old.deleted) continue;
      if (table === "license" && old.device_id !== deviceId) continue;
      writes.push({
        table,
        row: { ...old, deleted: 1, synced: 0, updated_at: now, device_id: deviceId },
      });
    }
  }
  return writes;
}

/** Newer updated_at wins, including a newer soft-delete. Equal timestamps keep local. */
export function shouldApply(local: SyncRow | undefined, remote: SyncRow) {
  if (!remote.id || !remote.updated_at) return false;
  if (!local) return true;
  return remote.updated_at > local.updated_at;
}

function alive(rows: SyncRow[]) {
  return rows
    .filter((row) => row.deleted === 0)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

function parsePulls(value: unknown): Pull[] {
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is Pull => {
      if (!item || typeof item !== "object") return false;
      const pull = item as Pull;
      return typeof pull.batchId === "string" && typeof pull.qty === "number";
    });
  } catch {
    return [];
  }
}

function asStatus(value: string): LicenseStatus {
  if (value === "pending" || value === "active" || value === "trial") return value;
  return "trial";
}

export type LocalMeta = {
  cart: CartLine[];
  pinHash: string | null;
  deviceId: string;
};

export function stateFromRows(
  grouped: Record<SyncTable, SyncRow[]>,
  meta: LocalMeta,
  fallback: PharmacyData,
): PharmacyData {
  const batchRows = alive(grouped.batches);
  const medicines: Medicine[] = alive(grouped.medicines).map((row) => ({
    id: row.id,
    name: str(row.name),
    generic: str(row.generic),
    barcode: str(row.barcode),
    form: str(row.form),
    salePrice: num(row.sale_price),
    costPrice: num(row.cost_price),
    reorderAt: num(row.reorder_at),
    batches: batchRows
      .filter((batch) => batch.medicine_id === row.id)
      .map((batch) => ({
        id: batch.id,
        code: str(batch.code),
        expiry: str(batch.expiry),
        qty: num(batch.qty),
      })),
  }));

  const itemRows = alive(grouped.sale_items);
  const sales: Sale[] = alive(grouped.sales).map((row) => ({
    id: row.id,
    at: str(row.at),
    total: num(row.total),
    kind: row.kind === "debt" ? "debt" : "cash",
    customerId: str(row.customer_id) || undefined,
    customerName: str(row.customer_name) || undefined,
    lines: itemRows
      .filter((item) => item.sale_id === row.id)
      .map((item) => ({
        id: item.id,
        medicineId: str(item.medicine_id),
        name: str(item.name),
        qty: num(item.qty),
        unitPrice: num(item.unit_price),
        pulls: parsePulls(item.pulls),
      })),
  }));

  const debtRows = alive(grouped.debts);
  const paymentRows = alive(grouped.payments);
  const customers: Customer[] = alive(grouped.customers).map((row) => {
    const entries: LedgerEntry[] = [
      ...debtRows
        .filter((entry) => entry.customer_id === row.id)
        .map((entry) => ({
          id: entry.id,
          at: str(entry.at),
          due: str(entry.due) || undefined,
          amount: num(entry.amount),
          kind: "charge" as const,
          note: str(entry.note),
          saleId: str(entry.sale_id) || undefined,
          position: entry.position,
        })),
      ...paymentRows
        .filter((entry) => entry.customer_id === row.id)
        .map((entry) => ({
          id: entry.id,
          at: str(entry.at),
          amount: num(entry.amount),
          kind: "payment" as const,
          note: str(entry.note),
          saleId: str(entry.sale_id) || undefined,
          position: entry.position,
        })),
    ]
      .sort((a, b) => a.position - b.position || a.at.localeCompare(b.at))
      .map(({ position: _position, ...entry }) => entry);
    return { id: row.id, name: str(row.name), phone: str(row.phone), entries };
  });

  const expenses: Expense[] = alive(grouped.expenses).map((row) => ({
    id: row.id,
    at: str(row.at),
    amount: num(row.amount),
    label: str(row.label),
  }));

  const licenses = alive(grouped.license);
  const mine =
    licenses.find((row) => row.device_id === meta.deviceId || row.id === meta.deviceId) ??
    (licenses.length === 1 && !meta.deviceId ? licenses[0] : undefined);
  const newestName = [...licenses].sort((a, b) => str(b.updated_at).localeCompare(str(a.updated_at)))[0];

  return {
    pharmacyName: str(newestName?.pharmacy_name) || (mine ? str(mine.pharmacy_name) : fallback.pharmacyName),
    pharmacistName: str(newestName?.pharmacist_name) || (mine ? str(mine.pharmacist_name) : fallback.pharmacistName),
    supportWhatsapp: newestName ? str(newestName.support_whatsapp) : mine ? str(mine.support_whatsapp) : fallback.supportWhatsapp,
    medicines,
    customers,
    sales,
    expenses,
    cart: meta.cart,
    pinHash: meta.pinHash,
    license: mine
      ? {
          deviceId: str(mine.device_id) || str(mine.id),
          status: asStatus(str(mine.status)),
          trialEnds: str(mine.trial_ends) || fallback.license.trialEnds,
          activeUntil: str(mine.active_until) || null,
        }
      : fallback.license,
  };
}

export function parseCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartLine => {
      if (!item || typeof item !== "object") return false;
      const line = item as CartLine;
      return typeof line.medicineId === "string" && typeof line.qty === "number";
    });
  } catch {
    return [];
  }
}
