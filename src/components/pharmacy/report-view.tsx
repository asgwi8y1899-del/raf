import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import {
  addDays,
  chartLabel,
  clock,
  dayKey,
  isoDate,
  longDate,
  money,
  num,
  parseAmount,
  parseIsoDate,
  pct,
  startOfDay,
} from "@/lib/pharmacy/format";
import {
  bestSellers,
  changePct,
  expensesOn,
  paymentsOn,
  salesOn,
  seriesFor,
  shelfAlerts,
  stockHealth,
  sumSales,
  totalDebt,
} from "@/lib/pharmacy/stats";
import { stockOf } from "@/lib/pharmacy/stock";
import { usePharmacy } from "@/lib/pharmacy/store";
import { cn } from "@/lib/utils";
import { Button, Modal, Pill } from "./ui";

const LABELS = ["مواصلات", "أكياس", "كهرباء", "مياه", "أخرى"];

export function ReportView() {
  const sales = usePharmacy((state) => state.sales);
  const expenses = usePharmacy((state) => state.expenses);
  const customers = usePharmacy((state) => state.customers);
  const medicines = usePharmacy((state) => state.medicines);
  const addExpense = usePharmacy((state) => state.addExpense);
  const removeExpense = usePharmacy((state) => state.removeExpense);
  const [day, setDay] = useState(() => isoDate(new Date()));
  const [narrow, setNarrow] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("مواصلات");

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  const count = narrow ? 7 : 14;
  const today = new Date();
  const current = seriesFor(sales, today, count);
  const previous = seriesFor(sales, addDays(startOfDay(today), -count), count);
  const currentSum = current.reduce((sum, point) => sum + point.sales, 0);
  const previousSum = previous.reduce((sum, point) => sum + point.sales, 0);
  const periodChange = changePct(currentSum, previousSum);
  const points = current.map((point) => ({ ...point, label: chartLabel(point.label) }));

  const daySales = salesOn(sales, day);
  const dayExpenses = expensesOn(expenses, day);
  const salesTotal = sumSales(daySales);
  const expenseTotal = dayExpenses.reduce((sum, item) => sum + item.amount, 0);
  const net = salesTotal - expenseTotal;
  const drawer =
    daySales.filter((sale) => sale.kind === "cash").reduce((sum, sale) => sum + sale.total, 0) +
    paymentsOn(customers, day) -
    expenseTotal;

  const previousDay = isoDate(addDays(parseIsoDate(day), -1));
  const prevSales = sumSales(salesOn(sales, previousDay));
  const prevExpenses = expensesOn(expenses, previousDay).reduce((sum, item) => sum + item.amount, 0);
  const prevNet = prevSales - prevExpenses;
  const prevDrawer =
    salesOn(sales, previousDay)
      .filter((sale) => sale.kind === "cash")
      .reduce((sum, sale) => sum + sale.total, 0) +
    paymentsOn(customers, previousDay) -
    prevExpenses;

  const inWindow = (at: string) => current.some((point) => point.day === dayKey(at));
  const cashSales = sales.filter((sale) => inWindow(sale.at) && sale.kind === "cash");
  const debtSales = sales.filter((sale) => inWindow(sale.at) && sale.kind === "debt");
  const cashTotal = sumSales(cashSales);
  const debtTotal = sumSales(debtSales);
  const channelTotal = cashTotal + debtTotal || 1;
  const health = stockHealth(medicines);
  const low = medicines.filter((medicine) => stockOf(medicine) <= medicine.reorderAt).length;
  const expiring = shelfAlerts(medicines).filter((alert) => alert.view === "expiry").length;
  const sellers = bestSellers(sales, addDays(today, -30), 5);
  const atToday = day === isoDate(today);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="press grid size-11 place-items-center rounded-sm border border-line bg-surface"
            aria-label="اليوم السابق"
            onClick={() => setDay(isoDate(addDays(parseIsoDate(day), -1)))}
          >
            <ChevronRight className="size-5" />
          </button>
          <p className="min-w-40 text-center text-sm font-medium">{longDate(parseIsoDate(day))}</p>
          <button
            type="button"
            className="press grid size-11 place-items-center rounded-sm border border-line bg-surface disabled:opacity-40"
            aria-label="اليوم التالي"
            disabled={atToday}
            onClick={() => setDay(isoDate(addDays(parseIsoDate(day), 1)))}
          >
            <ChevronLeft className="size-5" />
          </button>
        </div>
        <Button onClick={() => setExpenseOpen(true)}>مصروف</Button>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="المبيعات" value={salesTotal} change={changePct(salesTotal, prevSales)} goodWhenUp />
        <Kpi label="المصروفات" value={expenseTotal} change={changePct(expenseTotal, prevExpenses)} />
        <Kpi label="الصافي" value={net} hint="مبيعات − مصروفات" change={changePct(net, prevNet)} goodWhenUp />
        <Kpi label="الصندوق" value={drawer} hint="نقدي + سداد − مصروف" change={changePct(drawer, prevDrawer)} goodWhenUp />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <article className="panel p-4 xl:col-span-2">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted">حركة المبيعات</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{money(currentSum)}</p>
            </div>
            {periodChange != null ? (
              <p className="flex items-center gap-2 text-sm text-muted">
                <Delta value={periodChange} good={periodChange >= 0} />
                مقارنة بالفترة السابقة
              </p>
            ) : null}
          </div>
          <div dir="ltr" className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={points} margin={{ top: 28, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                  interval={narrow ? 1 : 0}
                />
                <YAxis hide />
                <Tooltip content={<ChartTip />} cursor={{ fill: "var(--color-primary-soft)" }} />
                <Bar dataKey="sales" fill="var(--color-bar)" radius={[8, 8, 0, 0]} maxBarSize={36} />
                <Line type="monotone" dataKey="trend" stroke="var(--color-primary)" strokeDasharray="4 6" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="panel p-4">
          <p className="text-sm text-muted">النقدي والآجل</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{money(cashTotal + debtTotal)}</p>
          <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-bar">
            <div className="bg-primary" style={{ width: `${(cashTotal / channelTotal) * 100}%` }} />
            <div className="bg-primary-soft" style={{ width: `${(debtTotal / channelTotal) * 100}%` }} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Channel label="نقدي" amount={cashTotal} count={cashSales.length} />
            <Channel label="آجل" amount={debtTotal} count={debtSales.length} />
          </div>
          <p className="mt-4 text-xs text-muted">آخر {num(count)} يوماً</p>
        </article>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Mini label="فواتير اليوم" value={num(daySales.length)} />
        <Mini label="أصناف منخفضة" value={num(low)} />
        <Mini label="قرب الانتهاء" value={num(expiring)} />
        <Mini label="ديون مفتوحة" value={money(totalDebt(customers))} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="panel p-4">
          <p className="text-sm font-medium">صحة المخزن</p>
          <div className="mt-4 flex items-center gap-6">
            <div
              className="grid size-36 place-items-center rounded-full"
              style={{ background: `conic-gradient(var(--color-primary) ${health.score * 3.6}deg, var(--color-bar) 0)` }}
            >
              <div className="grid size-24 place-items-center rounded-full bg-surface text-center">
                <span>
                  <span className="block text-2xl font-semibold tabular-nums">{num(health.score)}٪</span>
                  <span className="block text-xs text-muted">سليم</span>
                </span>
              </div>
            </div>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-primary" />
                سليم {num(health.ok)}
              </li>
              <li className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-bar" />
                يحتاج متابعة {num(health.watch)}
              </li>
            </ul>
          </div>
        </article>
        <article className="panel p-4">
          <p className="mb-1 text-sm font-medium">الأكثر مبيعاً</p>
          <p className="text-xs text-muted">آخر ٣٠ يوماً</p>
          <ul className="mt-2 divide-y divide-line">
            {sellers.length === 0 ? <li className="py-6 text-sm text-muted">لا مبيعات بعد.</li> : null}
            {sellers.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-primary-soft text-sm font-medium text-primary">
                  {item.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.name}</span>
                  <span className="block text-xs text-muted">{num(item.qty)} قطعة</span>
                </span>
                <span className="shrink-0 text-sm font-medium tabular-nums">{money(item.revenue)}</span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="panel p-4">
          <p className="text-sm font-medium">فواتير اليوم</p>
          <ul className="mt-2 divide-y divide-line">
            {daySales.length === 0 ? <li className="py-6 text-sm text-muted">لا مبيعات في هذا اليوم.</li> : null}
            {daySales.map((sale) => (
              <li key={sale.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{sale.lines.map((line) => line.name).join("، ")}</p>
                  <p className="text-xs text-muted">
                    {clock(sale.at)} · {sale.kind === "debt" ? sale.customerName || "آجل" : "نقدي"}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-medium tabular-nums">{money(sale.total)}</span>
              </li>
            ))}
          </ul>
        </article>
        <article className="panel p-4">
          <p className="text-sm font-medium">مصروفات اليوم</p>
          <ul className="mt-2 divide-y divide-line">
            {dayExpenses.length === 0 ? <li className="py-6 text-sm text-muted">لا مصروفات.</li> : null}
            {dayExpenses.map((expense) => (
              <li key={expense.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium">{expense.label}</p>
                  <p className="text-xs text-muted">{clock(expense.at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium tabular-nums">{money(expense.amount)}</span>
                  <button type="button" className="text-xs text-muted" onClick={() => removeExpense(expense.id)}>
                    حذف
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <Modal open={expenseOpen} onOpenChange={setExpenseOpen} title="مصروف" description={`يُسجّل في ${longDate(parseIsoDate(day))}`}>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const value = parseAmount(amount);
            if (!value) {
              toast.error("اكتب المبلغ");
              return;
            }
            addExpense(value, label, day);
            setAmount("");
            setExpenseOpen(false);
            toast.success("سُجّل المصروف");
          }}
        >
          <div className="flex flex-wrap gap-2">
            {LABELS.map((item) => (
              <button key={item} type="button" onClick={() => setLabel(item)}>
                <Pill tone={label === item ? "ok" : "neutral"}>{item}</Pill>
              </button>
            ))}
          </div>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="numeric"
            placeholder="المبلغ"
            className="h-12 w-full rounded-sm border border-line bg-surface px-3 text-base"
          />
          <Button type="submit" className="w-full">
            حفظ
          </Button>
        </form>
      </Modal>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  change,
  goodWhenUp = false,
}: {
  label: string;
  value: number;
  hint?: string;
  change: number | null;
  goodWhenUp?: boolean;
}) {
  const good = change == null ? true : goodWhenUp ? change >= 0 : change <= 0;
  return (
    <article className="panel p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums md:text-2xl">{money(value)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {change != null ? <Delta value={change} good={good} /> : <span className="text-xs text-faint">—</span>}
        <span className="text-xs text-faint">مقارنة بالأمس</span>
      </div>
      {hint ? <p className="mt-2 text-xs text-faint">{hint}</p> : null}
    </article>
  );
}

function Delta({ value, good }: { value: number; good: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        good ? "bg-primary-soft text-primary" : "bg-danger-soft text-danger",
      )}
    >
      {value >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
      {pct(value)}
    </span>
  );
}

function ChartTip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string | number; value?: number }>;
}) {
  const sales = payload?.find((item) => item.dataKey === "sales")?.value;
  if (!active || sales == null) return null;
  return <div className="rounded-lg bg-primary px-3 py-1 text-sm font-medium text-primary-ink">{money(sales)}</div>;
}

function Channel({ label, amount, count }: { label: string; amount: number; count: number }) {
  return (
    <div className="rounded-lg bg-paper p-3">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-semibold tabular-nums">{money(amount)}</p>
      <p className="text-xs text-faint">{num(count)} فاتورة</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <article className="panel p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </article>
  );
}
