import { useMemo, useState } from "react";
import { daysUntil, expiryLabel, num, shortDate } from "@/lib/pharmacy/format";
import { usePharmacy } from "@/lib/pharmacy/store";
import { cn } from "@/lib/utils";

type Filter = "all" | "soon" | "expired";

export function ExpiryView() {
  const medicines = usePharmacy((state) => state.medicines);
  const [filter, setFilter] = useState<Filter>("soon");

  const rows = useMemo(() => {
    const list = medicines.flatMap((medicine) =>
      medicine.batches
        .filter((batch) => batch.qty > 0)
        .map((batch) => ({
          id: batch.id,
          name: medicine.name,
          form: medicine.form,
          code: batch.code,
          expiry: batch.expiry,
          qty: batch.qty,
          days: daysUntil(batch.expiry),
        })),
    );
    return list
      .filter((row) => {
        if (filter === "soon") return row.days >= 0 && row.days <= 60;
        if (filter === "expired") return row.days < 0;
        return true;
      })
      .sort((a, b) => a.days - b.days);
  }, [filter, medicines]);

  const expired = medicines
    .flatMap((medicine) => medicine.batches)
    .filter((batch) => batch.qty > 0 && daysUntil(batch.expiry) < 0).length;
  const soon = medicines
    .flatMap((medicine) => medicine.batches)
    .filter((batch) => batch.qty > 0 && daysUntil(batch.expiry) >= 0 && daysUntil(batch.expiry) <= 60).length;

  return (
    <div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="منتهٍ" value={num(expired)} tone="danger" />
        <Stat label="خلال شهرين" value={num(soon)} tone="warn" />
        <Stat label="يُعرض الآن" value={num(rows.length)} tone="neutral" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ["soon", "خلال شهرين"],
            ["expired", "منتهٍ"],
            ["all", "كل الدفعات"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={cn(
              "press h-11 rounded-sm px-4 text-sm font-medium",
              filter === id ? "bg-ink text-primary-ink" : "bg-nav text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="panel divide-y divide-line">
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">لا دفعات في هذا التصنيف.</p>
        ) : (
          rows.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{row.name}</p>
                <p className="text-sm text-muted">
                  دفعة {row.code} · {row.form} · {num(row.qty)}
                </p>
              </div>
              <div className="text-end">
                <p className={cn("text-sm font-medium", row.days < 0 ? "text-danger" : row.days <= 60 ? "text-warn" : "text-muted")}>
                  {expiryLabel(row.days)}
                </p>
                <p className="text-xs text-faint">{shortDate(row.expiry)}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "danger" | "warn" | "neutral" }) {
  return (
    <div className="panel p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "danger" && "text-danger", tone === "warn" && "text-warn")}>
        {value}
      </p>
    </div>
  );
}
