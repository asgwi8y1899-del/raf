import { addDays, dayKey, daysUntil, expiryLabel, isoDate, startOfDay } from "./format";
import { nearestExpiry, stockOf } from "./stock";
import type { Customer, Expense, LedgerEntry, Medicine, Sale, ViewId } from "./types";

export function balanceOf(customer: Customer) {
  return customer.entries.reduce(
    (sum, entry) => sum + (entry.kind === "charge" ? entry.amount : -entry.amount),
    0,
  );
}

export function openCharges(customer: Customer) {
  let pool = customer.entries
    .filter((entry) => entry.kind === "payment")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const charges = customer.entries
    .filter((entry) => entry.kind === "charge")
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at));
  const open: { entry: LedgerEntry; remaining: number }[] = [];
  for (const entry of charges) {
    const cover = Math.min(pool, entry.amount);
    pool -= cover;
    const remaining = entry.amount - cover;
    if (remaining > 0) open.push({ entry, remaining });
  }
  return open;
}

export function nextDue(customer: Customer) {
  const open = openCharges(customer);
  const dues = open.map((item) => item.entry.due).filter((due): due is string => Boolean(due));
  if (dues.length) return dues.sort()[0] ?? null;
  return open[0]?.entry.at ?? null;
}

export function totalDebt(customers: Customer[]) {
  return customers.reduce((sum, customer) => sum + Math.max(0, balanceOf(customer)), 0);
}

export type ShelfAlert = {
  id: string;
  tone: "danger" | "warn";
  title: string;
  detail: string;
  view: Extract<ViewId, "stock" | "expiry">;
};

export function shelfAlerts(medicines: Medicine[], now = new Date()): ShelfAlert[] {
  const alerts: ShelfAlert[] = [];
  for (const medicine of medicines) {
    const qty = stockOf(medicine);
    if (qty <= medicine.reorderAt) {
      alerts.push({
        id: `low-${medicine.id}`,
        tone: qty === 0 ? "danger" : "warn",
        title: medicine.name,
        detail: qty === 0 ? "نفد من المخزن" : `متبقي ${qty}`,
        view: "stock",
      });
    }
    for (const batch of medicine.batches) {
      if (batch.qty <= 0) continue;
      const days = daysUntil(batch.expiry, now);
      if (days <= 60) {
        alerts.push({
          id: `exp-${batch.id}`,
          tone: days < 0 ? "danger" : "warn",
          title: medicine.name,
          detail: `${batch.code} · ${expiryLabel(days)}`,
          view: "expiry",
        });
      }
    }
  }
  return alerts.sort((a, b) => {
    if (a.tone === b.tone) return 0;
    return a.tone === "danger" ? -1 : 1;
  });
}

export function sumSales(sales: Sale[]) {
  return sales.reduce((sum, sale) => sum + sale.total, 0);
}

export function salesOn(sales: Sale[], day: string) {
  return sales.filter((sale) => dayKey(sale.at) === day);
}

export function expensesOn(expenses: Expense[], day: string) {
  return expenses.filter((expense) => dayKey(expense.at) === day);
}

export function paymentsOn(customers: Customer[], day: string) {
  return customers
    .flatMap((customer) => customer.entries)
    .filter((entry) => entry.kind === "payment" && dayKey(entry.at) === day)
    .reduce((sum, entry) => sum + entry.amount, 0);
}

export function changePct(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function windowDays(end: Date, count: number) {
  const days = [];
  const start = startOfDay(end);
  for (let i = count - 1; i >= 0; i -= 1) days.push(addDays(start, -i));
  return days;
}

export function seriesFor(sales: Sale[], end: Date, count: number) {
  const days = windowDays(end, count);
  const salesByDay = days.map((day) => sumSales(salesOn(sales, isoDate(day))));
  const trend = salesByDay.map((value, index) => {
    const a = salesByDay[Math.max(0, index - 1)] ?? value;
    const c = salesByDay[Math.min(salesByDay.length - 1, index + 1)] ?? value;
    return Math.round((a + value + c) / 3);
  });
  return days.map((day, index) => ({
    day: isoDate(day),
    label: day,
    sales: salesByDay[index] ?? 0,
    trend: trend[index] ?? 0,
  }));
}

export function bestSellers(sales: Sale[], since: Date, limit = 5) {
  const map = new Map<string, { id: string; name: string; qty: number; revenue: number }>();
  for (const sale of sales) {
    if (new Date(sale.at) < since) continue;
    for (const line of sale.lines) {
      const current = map.get(line.medicineId) ?? { id: line.medicineId, name: line.name, qty: 0, revenue: 0 };
      current.qty += line.qty;
      current.revenue += line.qty * line.unitPrice;
      current.name = line.name;
      map.set(line.medicineId, current);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

export function stockHealth(medicines: Medicine[], now = new Date()) {
  if (!medicines.length) return { score: 100, ok: 0, watch: 0 };
  let ok = 0;
  for (const medicine of medicines) {
    const qty = stockOf(medicine);
    const low = qty <= medicine.reorderAt;
    const expiry = nearestExpiry(medicine);
    const soon = expiry != null && daysUntil(expiry, now) <= 60;
    if (!low && !soon) ok += 1;
  }
  return {
    score: Math.round((ok / medicines.length) * 100),
    ok,
    watch: medicines.length - ok,
  };
}
