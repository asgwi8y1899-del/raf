import { useMemo, useState } from "react";
import { toast } from "sonner";
import { daysUntil, expiryLabel, isoDate, money, norm, num, parseAmount } from "@/lib/pharmacy/format";
import { uid } from "@/lib/pharmacy/ids";
import { nearestExpiry, stockOf } from "@/lib/pharmacy/stock";
import { usePharmacy } from "@/lib/pharmacy/store";
import type { Batch, Medicine } from "@/lib/pharmacy/types";
import { Button, Modal, Pill, TextField } from "./ui";

const FORMS = ["أقراص", "كبسولات", "شراب", "جل", "قطرة", "أمبول", "كريم"];

export function StockView() {
  const medicines = usePharmacy((state) => state.medicines);
  const saveMedicine = usePharmacy((state) => state.saveMedicine);
  const removeMedicine = usePharmacy((state) => state.removeMedicine);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "low">("all");
  const [draft, setDraft] = useState<Medicine | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const rows = useMemo(() => {
    const q = norm(query);
    return medicines.filter((medicine) => {
      const matches =
        !q || norm(medicine.name).includes(q) || norm(medicine.generic).includes(q) || medicine.barcode.includes(query.trim());
      const low = stockOf(medicine) <= medicine.reorderAt;
      return matches && (filter === "all" || low);
    });
  }, [filter, medicines, query]);

  const openNew = () => {
    setConfirmDelete(false);
    setDraft({
      id: uid("m"),
      name: "",
      generic: "",
      barcode: "",
      form: "أقراص",
      salePrice: 0,
      costPrice: 0,
      reorderAt: 10,
      batches: [{ id: uid("b"), code: "", expiry: isoDate(new Date(Date.now() + 1000 * 60 * 60 * 24 * 365)), qty: 1 }],
    });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="بحث في المخزن"
          className="h-12 min-w-0 flex-1 rounded-sm border border-line bg-surface px-3 text-base"
        />
        <button type="button" className={chip(filter === "all")} onClick={() => setFilter("all")}>
          الكل
        </button>
        <button type="button" className={chip(filter === "low")} onClick={() => setFilter("low")}>
          منخفض
        </button>
        <Button onClick={openNew}>إضافة صنف</Button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map((medicine) => {
          const qty = stockOf(medicine);
          const expiry = nearestExpiry(medicine);
          const days = expiry ? daysUntil(expiry) : null;
          const low = qty <= medicine.reorderAt;
          return (
            <button
              key={medicine.id}
              type="button"
              className="panel press p-4 text-start"
              onClick={() => {
                setConfirmDelete(false);
                setDraft(structuredClone(medicine));
              }}
            >
              <span className="flex items-start justify-between gap-3">
                <span>
                  <span className="block font-medium">{medicine.name}</span>
                  <span className="mt-1 block text-sm text-muted">{medicine.generic}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{money(medicine.salePrice)}</span>
              </span>
              <span className="mt-3 flex flex-wrap gap-2">
                <Pill tone={qty === 0 ? "danger" : low ? "warn" : "ok"}>{qty === 0 ? "نفد" : `${num(qty)} متوفر`}</Pill>
                {days != null ? (
                  <Pill tone={days < 0 ? "danger" : days <= 60 ? "warn" : "neutral"}>{expiryLabel(days)}</Pill>
                ) : null}
                <Pill>{medicine.form}</Pill>
              </span>
            </button>
          );
        })}
      </div>
      {rows.length === 0 ? <p className="mt-8 text-center text-sm text-muted">لا توجد أصناف مطابقة.</p> : null}

      <Modal
        open={draft != null}
        onOpenChange={(open) => {
          if (!open) setDraft(null);
        }}
        title={draft && medicines.some((item) => item.id === draft.id) ? "تعديل صنف" : "صنف جديد"}
        description="الكمية تُحسب من الدفعات. البيع يخصم من أقرب صلاحية."
      >
        {draft ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!draft.name.trim()) {
                toast.error("اكتب اسم الصنف");
                return;
              }
              const batches = draft.batches.filter((batch) => batch.code.trim() && batch.expiry && batch.qty > 0);
              if (!batches.length) {
                toast.error("أضف دفعة بكمية وتاريخ صلاحية");
                return;
              }
              saveMedicine({ ...draft, name: draft.name.trim(), batches });
              setDraft(null);
              toast.success("حُفظ الصنف");
            }}
          >
            <TextField label="الاسم" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            <TextField label="المادة" value={draft.generic} onChange={(event) => setDraft({ ...draft, generic: event.target.value })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="الباركود" dir="ltr" value={draft.barcode} onChange={(event) => setDraft({ ...draft, barcode: event.target.value })} />
              <label className="block">
                <span className="mb-1.5 block text-sm text-muted">الشكل</span>
                <select
                  value={draft.form}
                  onChange={(event) => setDraft({ ...draft, form: event.target.value })}
                  className="h-12 w-full rounded-sm border border-line bg-surface px-3 text-base"
                >
                  {FORMS.map((form) => (
                    <option key={form}>{form}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField
                label="سعر البيع"
                inputMode="numeric"
                value={draft.salePrice ? String(draft.salePrice) : ""}
                onChange={(event) => setDraft({ ...draft, salePrice: parseAmount(event.target.value) ?? 0 })}
              />
              <TextField
                label="التكلفة"
                inputMode="numeric"
                value={draft.costPrice ? String(draft.costPrice) : ""}
                onChange={(event) => setDraft({ ...draft, costPrice: parseAmount(event.target.value) ?? 0 })}
              />
              <TextField
                label="حد التنبيه"
                inputMode="numeric"
                value={String(draft.reorderAt)}
                onChange={(event) => setDraft({ ...draft, reorderAt: parseAmount(event.target.value) ?? 0 })}
              />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">الدفعات</p>
              {draft.batches.map((batch) => (
                <BatchRow
                  key={batch.id}
                  batch={batch}
                  onChange={(next) =>
                    setDraft({
                      ...draft,
                      batches: draft.batches.map((item) => (item.id === batch.id ? next : item)),
                    })
                  }
                  onRemove={() => setDraft({ ...draft, batches: draft.batches.filter((item) => item.id !== batch.id) })}
                />
              ))}
              <Button
                variant="secondary"
                className="w-full"
                onClick={() =>
                  setDraft({
                    ...draft,
                    batches: [
                      ...draft.batches,
                      { id: uid("b"), code: "", expiry: isoDate(new Date()), qty: 1 },
                    ],
                  })
                }
              >
                دفعة جديدة
              </Button>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" className="flex-1">
                حفظ
              </Button>
              {medicines.some((item) => item.id === draft.id) ? (
                <Button
                  variant="danger"
                  onClick={() => {
                    if (!confirmDelete) {
                      setConfirmDelete(true);
                      return;
                    }
                    removeMedicine(draft.id);
                    setDraft(null);
                    toast.success("حُذف الصنف");
                  }}
                >
                  {confirmDelete ? "تأكيد الحذف" : "حذف"}
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

function chip(active: boolean) {
  return active
    ? "press h-12 rounded-sm bg-ink px-4 text-sm font-medium text-primary-ink"
    : "press h-12 rounded-sm bg-nav px-4 text-sm font-medium text-ink";
}

function BatchRow({
  batch,
  onChange,
  onRemove,
}: {
  batch: Batch;
  onChange: (batch: Batch) => void;
  onRemove: () => void;
}) {
  return (
    <div className="grid gap-2 rounded-lg bg-paper p-3 sm:grid-cols-[1fr_1fr_5rem_auto]">
      <input
        dir="ltr"
        value={batch.code}
        onChange={(event) => onChange({ ...batch, code: event.target.value })}
        placeholder="رقم الدفعة"
        className="h-11 rounded-sm border border-line bg-surface px-3 text-base"
      />
      <input
        dir="ltr"
        type="date"
        value={batch.expiry}
        onChange={(event) => onChange({ ...batch, expiry: event.target.value })}
        className="h-11 rounded-sm border border-line bg-surface px-3 text-base"
      />
      <input
        inputMode="numeric"
        value={String(batch.qty)}
        onChange={(event) => onChange({ ...batch, qty: parseAmount(event.target.value) ?? 0 })}
        className="h-11 rounded-sm border border-line bg-surface px-3 text-base"
        aria-label="الكمية"
      />
      <Button variant="ghost" className="h-11" onClick={onRemove}>
        حذف
      </Button>
    </div>
  );
}
