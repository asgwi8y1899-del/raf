import { Minus, Plus, ScanBarcode, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { addDays, dayKey, daysUntil, expiryLabel, isoDate, money, norm, num } from "@/lib/pharmacy/format";
import { canSell, phase } from "@/lib/pharmacy/license";
import { bestSellers, sumSales } from "@/lib/pharmacy/stats";
import { nearestExpiry, stockOf } from "@/lib/pharmacy/stock";
import { usePharmacy } from "@/lib/pharmacy/store";
import type { Medicine } from "@/lib/pharmacy/types";
import { Button, IconButton, Modal, Pill, TextField } from "./ui";

export function SaleView() {
  const medicines = usePharmacy((state) => state.medicines);
  const sales = usePharmacy((state) => state.sales);
  const cart = usePharmacy((state) => state.cart);
  const customers = usePharmacy((state) => state.customers);
  const license = usePharmacy((state) => state.license);
  const trustedAt = usePharmacy((state) => state.trustedAt);
  const clockBlock = usePharmacy((state) => state.clockBlock);
  const clockMessage = usePharmacy((state) => state.clockMessage);
  const addToCart = usePharmacy((state) => state.addToCart);
  const setCartQty = usePharmacy((state) => state.setCartQty);
  const checkout = usePharmacy((state) => state.checkout);
  const undoSale = usePharmacy((state) => state.undoSale);
  const createCustomer = usePharmacy((state) => state.createCustomer);
  const setView = usePharmacy((state) => state.setView);

  const [query, setQuery] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [debtOpen, setDebtOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [buyer, setBuyer] = useState("");
  const [phone, setPhone] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const now = new Date(trustedAt || Date.now());
  const currentPhase = phase(license, now);
  const selling = canSell(currentPhase) && !clockBlock;
  const today = isoDate(new Date());
  const todayTotal = sumSales(sales.filter((sale) => dayKey(sale.at) === today));

  const picks = useMemo(() => {
    const ranked = bestSellers(sales, addDays(new Date(), -30), 6);
    return ranked
      .map((item) => medicines.find((medicine) => medicine.id === item.id))
      .filter((medicine): medicine is Medicine => Boolean(medicine && stockOf(medicine) > 0));
  }, [medicines, sales]);

  const results = useMemo(() => {
    const q = norm(query);
    if (!q) return [];
    return medicines.filter((medicine) => {
      return (
        norm(medicine.name).includes(q) ||
        norm(medicine.generic).includes(q) ||
        medicine.barcode.includes(query.trim())
      );
    });
  }, [medicines, query]);

  const lines = cart
    .map((line) => {
      const medicine = medicines.find((item) => item.id === line.medicineId);
      if (!medicine) return null;
      return { line, medicine };
    })
    .filter((item): item is { line: (typeof cart)[number]; medicine: Medicine } => Boolean(item));

  const total = lines.reduce((sum, item) => sum + item.line.qty * item.medicine.salePrice, 0);
  const count = lines.reduce((sum, item) => sum + item.line.qty, 0);
  const hasExpired = lines.some((item) => onlyExpired(item.medicine, today));

  const add = (medicine: Medicine) => {
    if (clockBlock && clockMessage) {
      toast.error(clockMessage);
      return;
    }
    if (!selling) {
      toast.error("انتهى الترخيص. البيانات محفوظة، والبيع الجديد متوقف.");
      setView("license");
      return;
    }
    const ok = addToCart(medicine.id);
    if (!ok) toast.error("الكمية غير متوفرة في المخزن");
  };

  const finish = (kind: "cash" | "debt", customerId?: string) => {
    const result = checkout(kind, customerId);
    if (!result.ok) {
      if (result.reason === "clock" || result.reason === "offline") {
        toast.error(clockMessage ?? "البيع متوقف حتى تصحيح الوقت أو الاتصال.");
      } else if (result.reason === "locked") {
        toast.error("انتهى الترخيص. البيانات محفوظة، والبيع الجديد متوقف.");
        setView("license");
      } else if (result.reason === "stock") toast.error("الكمية لم تعد كافية");
      else if (result.reason === "empty") toast.error("الفاتورة فارغة");
      else toast.error("تعذر إتمام البيع");
      return;
    }
    setDebtOpen(false);
    setCartOpen(false);
    setBuyer("");
    setPhone("");
    toast.success(`تم البيع · ${money(result.sale.total)}`, {
      action: { label: "تراجع", onClick: () => undoSale(result.sale.id) },
    });
  };

  const onCode = (code: string) => {
    const clean = code.replace(/\s/g, "");
    const match = medicines.find((medicine) => medicine.barcode === clean);
    setScanOpen(false);
    if (match) add(match);
    else {
      setQuery(clean);
      toast.error("لا يوجد صنف بهذا الباركود");
    }
  };

  return (
    <div className="flex flex-col items-start gap-4 lg:flex-row">
      <section className="min-w-0 w-full flex-1">
        {clockBlock && clockMessage ? (
          <div className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{clockMessage}</div>
        ) : !canSell(currentPhase) ? (
          <div className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            انتهى الترخيص. لا يُحذف شيء، ويتوقف البيع الجديد فقط حتى إدخال كود التفعيل.
          </div>
        ) : currentPhase === "grace" ? (
          <div className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
            فترة السماح سارية. جدّد الاشتراك حتى لا يتوقف البيع.
          </div>
        ) : null}

        <div className="mb-4 flex flex-wrap gap-2">
          <Pill tone="ok">اليوم {money(todayTotal)}</Pill>
          <button type="button" onClick={() => setView("stock")}>
            <Pill tone="warn">منخفض {num(medicines.filter((item) => stockOf(item) <= item.reorderAt).length)}</Pill>
          </button>
          <button type="button" onClick={() => setView("expiry")}>
            <Pill tone="danger">
              صلاحية{" "}
              {num(
                medicines.filter((item) => {
                  const expiry = nearestExpiry(item);
                  return expiry != null && daysUntil(expiry) <= 60;
                }).length,
              )}
            </Pill>
          </button>
        </div>

        <div className="panel flex items-center gap-2 p-2">
          <Search className="ms-2 size-5 shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && results[0]) add(results[0]);
            }}
            placeholder="اسم الدواء أو الباركود"
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
            autoFocus
          />
          <Button variant="soft" className="h-12 shrink-0 px-3" onClick={() => setScanOpen(true)}>
            <ScanBarcode className="size-5" />
            <span className="hidden sm:inline">مسح</span>
          </Button>
        </div>

        {query.trim() ? (
          <div className="panel mt-4 divide-y divide-line">
            {results.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">لا يوجد دواء بهذا الاسم.</p>
            ) : (
              results.map((medicine) => (
                <MedicineRow key={medicine.id} medicine={medicine} onAdd={() => add(medicine)} />
              ))
            )}
          </div>
        ) : (
          <div className="mt-4">
            <p className="mb-3 text-sm text-muted">الأكثر مبيعاً — ضغطة واحدة للإضافة</p>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              {picks.map((medicine) => (
                <button
                  key={medicine.id}
                  type="button"
                  onClick={() => add(medicine)}
                  className="panel press flex min-h-28 flex-col items-start p-4 text-start"
                >
                  <span className="text-xs text-muted">{medicine.form}</span>
                  <span className="mt-1 font-medium">{medicine.name}</span>
                  <span className="mt-auto pt-3 text-lg font-semibold tabular-nums">{money(medicine.salePrice)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <aside className="panel sticky top-20 hidden w-full shrink-0 p-4 lg:block lg:w-80">
        <CartBody
          lines={lines}
          total={total}
          hasExpired={hasExpired}
          selling={selling}
          onQty={setCartQty}
          onCash={() => finish("cash")}
          onDebt={() => setDebtOpen(true)}
        />
      </aside>

      {count > 0 ? (
        <div className="fixed inset-x-0 bottom-16 z-30 border-t border-line bg-surface p-3 lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{num(count)} في الفاتورة</p>
              <p className="truncate text-lg font-semibold tabular-nums">{money(total)}</p>
            </div>
            <Button className="h-12" onClick={() => setCartOpen(true)}>
              إتمام
            </Button>
          </div>
        </div>
      ) : null}

      {cartOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink/30" aria-label="إغلاق الفاتورة" onClick={() => setCartOpen(false)} />
          <div className="panel absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-auto rounded-b-none p-4">
            <CartBody
              lines={lines}
              total={total}
              hasExpired={hasExpired}
              selling={selling}
              onQty={setCartQty}
              onCash={() => finish("cash")}
              onDebt={() => setDebtOpen(true)}
            />
          </div>
        </div>
      ) : null}

      <Modal open={debtOpen} onOpenChange={setDebtOpen} title="بيع آجل" description="اختر الزبون أو سجّل اسماً جديداً. السداد يُسجّل لاحقاً من شاشة الدين.">
        <ul className="mb-4 max-h-56 space-y-1 overflow-auto">
          {customers.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg px-3 py-3 text-start hover:bg-paper"
                onClick={() => finish("debt", customer.id)}
              >
                <span>
                  <span className="block font-medium">{customer.name}</span>
                  <span className="block text-xs text-muted" dir="ltr">
                    {customer.phone}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <form
          className="space-y-3 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!buyer.trim()) return;
            const customer = createCustomer(buyer, phone);
            finish("debt", customer.id);
          }}
        >
          <TextField label="زبون جديد" value={buyer} onChange={(event) => setBuyer(event.target.value)} />
          <TextField label="الهاتف" value={phone} onChange={(event) => setPhone(event.target.value)} dir="ltr" inputMode="tel" />
          <Button type="submit" className="w-full" disabled={!buyer.trim()}>
            بيع آجل لهذا الاسم
          </Button>
        </form>
      </Modal>

      <Scanner open={scanOpen} onClose={() => setScanOpen(false)} onDetect={onCode} />
    </div>
  );
}

function onlyExpired(medicine: Medicine, today: string) {
  const available = medicine.batches.filter((batch) => batch.qty > 0);
  return available.length > 0 && available.every((batch) => batch.expiry < today);
}

function MedicineRow({ medicine, onAdd }: { medicine: Medicine; onAdd: () => void }) {
  const qty = stockOf(medicine);
  const expiry = nearestExpiry(medicine);
  const days = expiry ? daysUntil(expiry) : null;
  const low = qty <= medicine.reorderAt;
  return (
    <button type="button" onClick={onAdd} disabled={qty <= 0} className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-paper disabled:opacity-50">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{medicine.name}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{medicine.generic}</span>
          <span dir="ltr">{medicine.barcode}</span>
        </span>
        <span className="mt-2 flex flex-wrap gap-2">
          <Pill tone={qty === 0 ? "danger" : low ? "warn" : "ok"}>{qty === 0 ? "نفد" : `المتوفر ${num(qty)}`}</Pill>
          {days != null && days <= 60 ? <Pill tone={days < 0 ? "danger" : "warn"}>{expiryLabel(days)}</Pill> : null}
        </span>
      </span>
      <span className="shrink-0 text-base font-semibold tabular-nums">{money(medicine.salePrice)}</span>
    </button>
  );
}

function CartBody({
  lines,
  total,
  hasExpired,
  selling,
  onQty,
  onCash,
  onDebt,
}: {
  lines: { line: { medicineId: string; qty: number }; medicine: Medicine }[];
  total: number;
  hasExpired: boolean;
  selling: boolean;
  onQty: (id: string, qty: number) => void;
  onCash: () => void;
  onDebt: () => void;
}) {
  return (
    <div>
      <h2 className="text-lg font-semibold">الفاتورة</h2>
      {lines.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">ابحث عن الدواء أو اختر من الأكثر مبيعاً.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {lines.map(({ line, medicine }) => (
            <li key={line.medicineId} className="flex items-center gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{medicine.name}</p>
                <p className="text-sm text-muted tabular-nums">{money(medicine.salePrice)}</p>
              </div>
              <div className="flex items-center">
                <IconButton label="إنقاص" onClick={() => onQty(line.medicineId, line.qty - 1)}>
                  {line.qty === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                </IconButton>
                <span className="w-6 text-center text-sm tabular-nums">{num(line.qty)}</span>
                <IconButton label="زيادة" onClick={() => onQty(line.medicineId, line.qty + 1)}>
                  <Plus className="size-4" />
                </IconButton>
              </div>
                <p className="shrink-0 text-end text-sm font-medium tabular-nums">{money(line.qty * medicine.salePrice)}</p>
            </li>
          ))}
        </ul>
      )}
      {hasExpired ? <p className="mt-3 text-sm text-danger">في الفاتورة صنف منتهٍ الصلاحية.</p> : null}
      <div className="mt-4 flex items-end justify-between border-t border-line pt-4">
        <span className="text-sm text-muted">الإجمالي</span>
        <span className="text-2xl font-semibold tabular-nums">{money(total)}</span>
      </div>
      <div className="mt-4 grid gap-2">
        <Button disabled={!selling || lines.length === 0} onClick={onCash}>
          بيع نقدي
        </Button>
        <Button variant="secondary" disabled={!selling || lines.length === 0} onClick={onDebt}>
          بيع آجل
        </Button>
      </div>
    </div>
  );
}

function Scanner({
  open,
  onClose,
  onDetect,
}: {
  open: boolean;
  onClose: () => void;
  onDetect: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [manual, setManual] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const onDetectRef = useRef(onDetect);
  onDetectRef.current = onDetect;

  useEffect(() => {
    if (!open) return;
    let stop = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const Detector = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
        };
      }
    ).BarcodeDetector;

    const run = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stop || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (!Detector) {
          setMessage("الكاميرا مفتوحة، وهذا المتصفح لا يقرأ الباركود تلقائياً. اكتب الرقم.");
          return;
        }
        const detector = new Detector({ formats: ["ean_13", "ean_8", "code_128", "upc_a", "qr_code"] });
        const tick = async () => {
          if (stop || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue;
            if (value) {
              onDetectRef.current(value);
              return;
            }
          } catch {
            /* keep scanning */
          }
          timer = window.setTimeout(tick, 280);
        };
        timer = window.setTimeout(tick, 300);
      } catch {
        setMessage("تعذر فتح الكاميرا. اكتب رقم الباركود.");
      }
    };
    void run();
    return () => {
      stop = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open]);

  return (
    <Modal open={open} onOpenChange={(next) => !next && onClose()} title="مسح الباركود" description="وجّه الكاميرا إلى الباركود، أو اكتب الرقم.">
      <div className="overflow-hidden rounded-lg bg-ink">
        <video ref={videoRef} className="aspect-video w-full object-cover" muted playsInline />
      </div>
      {message ? <p className="mt-3 text-sm text-muted">{message}</p> : null}
      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (manual.trim()) onDetect(manual.trim());
        }}
      >
        <input
          dir="ltr"
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          inputMode="numeric"
          placeholder="625..."
          className="h-12 min-w-0 flex-1 rounded-sm border border-line px-3 text-base"
        />
        <Button type="submit">إضافة</Button>
      </form>
    </Modal>
  );
}
