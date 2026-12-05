import { useState } from "react";
import { toast } from "sonner";
import { daysUntil, money, num, parseAmount, shortDate } from "@/lib/pharmacy/format";
import { balanceOf, nextDue, openCharges, totalDebt } from "@/lib/pharmacy/stats";
import { usePharmacy } from "@/lib/pharmacy/store";
import { cn } from "@/lib/utils";
import { Button, Modal, TextField } from "./ui";

export function DebtView() {
  const customers = usePharmacy((state) => state.customers);
  const createCustomer = usePharmacy((state) => state.createCustomer);
  const recordPayment = usePharmacy((state) => state.recordPayment);
  const [selected, setSelected] = useState<string | null>(customers[0]?.id ?? null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [opening, setOpening] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const customer = customers.find((item) => item.id === selected) ?? null;
  const owed = totalDebt(customers);

  return (
    <div>
      <div className="panel mb-4 flex flex-wrap items-end justify-between gap-3 p-4">
        <div>
          <p className="text-sm text-muted">إجمالي الدين</p>
          <p className="text-3xl font-semibold tabular-nums">{money(owed)}</p>
        </div>
        <Button
          onClick={() => {
            setName("");
            setPhone("");
            setOpening("");
            setOpen(true);
          }}
        >
          زبون جديد
        </Button>
      </div>
      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <ul className="panel w-full shrink-0 divide-y divide-line lg:w-72">
          {customers.length === 0 ? <li className="px-4 py-8 text-sm text-muted">لا ديون مسجّلة.</li> : null}
          {customers.map((item) => {
            const balance = balanceOf(item);
            const due = nextDue(item);
            const late = due && due.length === 10 && daysUntil(due) < 0 && balance > 0;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelected(item.id)}
                  className={cn("flex w-full items-center justify-between gap-3 px-4 py-3 text-start", selected === item.id && "bg-paper")}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{item.name}</span>
                    <span className={cn("block text-xs", late ? "text-danger" : "text-muted")}>
                      {balance <= 0 ? "مسدد" : due ? (due.length === 10 ? `مستحق ${shortDate(due)}` : `منذ ${shortDate(due)}`) : "دين مفتوح"}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{money(Math.max(0, balance))}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <section className="panel w-full min-w-0 flex-1 p-4">
          {!customer ? (
            <p className="py-10 text-center text-sm text-muted">اختر زبوناً لعرض حسابه.</p>
          ) : (
            <CustomerDetail
              name={customer.name}
              phone={customer.phone}
              balance={balanceOf(customer)}
              entries={[...customer.entries].sort((a, b) => b.at.localeCompare(a.at))}
              openCount={openCharges(customer).length}
              amount={amount}
              note={note}
              onAmount={setAmount}
              onNote={setNote}
              onPay={() => {
                const value = parseAmount(amount);
                if (!value) {
                  toast.error("اكتب مبلغ السداد");
                  return;
                }
                const ok = recordPayment(customer.id, value, note);
                if (!ok) {
                  toast.error("المبلغ أكبر من الدين");
                  return;
                }
                setAmount("");
                setNote("");
                toast.success("سُجّل السداد");
              }}
            />
          )}
        </section>
      </div>

      <Modal open={open} onOpenChange={setOpen} title="زبون جديد" description="يمكن تسجيل دين سابق حتى قبل أول بيع من التطبيق.">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            const created = createCustomer(name, phone, parseAmount(opening) ?? 0);
            setSelected(created.id);
            setOpen(false);
            toast.success("أُضيف الزبون");
          }}
        >
          <TextField label="الاسم" value={name} onChange={(event) => setName(event.target.value)} />
          <TextField label="الهاتف" dir="ltr" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
          <TextField label="دين افتتاحي" inputMode="numeric" value={opening} onChange={(event) => setOpening(event.target.value)} />
          <Button type="submit" className="w-full" disabled={!name.trim()}>
            حفظ
          </Button>
        </form>
      </Modal>
    </div>
  );
}

function CustomerDetail({
  name,
  phone,
  balance,
  entries,
  openCount,
  amount,
  note,
  onAmount,
  onNote,
  onPay,
}: {
  name: string;
  phone: string;
  balance: number;
  entries: { id: string; at: string; due?: string; amount: number; kind: "charge" | "payment"; note: string }[];
  openCount: number;
  amount: string;
  note: string;
  onAmount: (value: string) => void;
  onNote: (value: string) => void;
  onPay: () => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{name}</h2>
          <p className="text-sm text-muted" dir="ltr">
            {phone || "بدون هاتف"}
          </p>
        </div>
        <div className="text-end">
          <p className="text-sm text-muted">عليه الآن</p>
          <p className="text-2xl font-semibold tabular-nums">{money(Math.max(0, balance))}</p>
          <p className="text-xs text-faint">{num(openCount)} حركات مفتوحة</p>
        </div>
      </div>
      {balance > 0 ? (
        <form
          className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            onPay();
          }}
        >
          <input
            value={amount}
            onChange={(event) => onAmount(event.target.value)}
            inputMode="numeric"
            placeholder="مبلغ السداد"
            className="h-12 rounded-sm border border-line px-3 text-base"
          />
          <input
            value={note}
            onChange={(event) => onNote(event.target.value)}
            placeholder="ملاحظة"
            className="h-12 rounded-sm border border-line px-3 text-base"
          />
          <Button type="submit">تسجيل السداد</Button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-primary">الحساب مسدد.</p>
      )}
      <ul className="mt-4 divide-y divide-line">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-medium">{entry.kind === "charge" ? entry.note || "دين" : entry.note || "سداد"}</p>
              <p className="text-xs text-muted">
                {shortDate(entry.at)}
                {entry.due ? ` · الاستحقاق ${shortDate(entry.due)}` : ""}
              </p>
            </div>
            <p className={cn("tabular-nums font-medium", entry.kind === "payment" ? "text-primary" : "text-ink")}>
              {entry.kind === "payment" ? "−" : ""}
              {money(entry.amount)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
