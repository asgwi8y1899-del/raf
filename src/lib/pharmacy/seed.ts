import { addDays, isoDate } from "./format";
import { TRIAL_DAYS } from "./license";
import { pullFrom, stockOf } from "./stock";
import type { Customer, Expense, Medicine, PharmacyData, Sale } from "./types";

function ean13(base12: string) {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return base12 + String((10 - (sum % 10)) % 10);
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATALOG: Omit<Medicine, "batches">[] = [
  ["m1", "أموكسيسيلين ٥٠٠", "Amoxicillin", "كبسولات", 4500, 2800],
  ["m2", "باراسيتامول ٥٠٠", "Paracetamol", "أقراص", 1200, 700],
  ["m3", "أموكلان ٦٢٥", "Amoxicillin / Clavulanate", "أقراص", 12000, 8200],
  ["m4", "أوميبرازول ٢٠", "Omeprazole", "كبسولات", 3200, 1900],
  ["m5", "ميترونيدازول ٥٠٠", "Metronidazole", "أقراص", 2800, 1600],
  ["m6", "سيتريزين ١٠", "Cetirizine", "أقراص", 1800, 900],
  ["m7", "أملوديبين ٥", "Amlodipine", "أقراص", 2200, 1200],
  ["m8", "ميتفورمين ٥٠٠", "Metformin", "أقراص", 2600, 1400],
  ["m9", "أزيثروميسين ٥٠٠", "Azithromycin", "أقراص", 9500, 6100],
  ["m10", "إيبوبروفين ٤٠٠", "Ibuprofen", "أقراص", 1500, 800],
  ["m11", "شراب أموكسيسيلين", "Amoxicillin syrup", "شراب", 6500, 4100],
  ["m12", "ديكلوفيناك جل", "Diclofenac gel", "جل", 4800, 2900],
  ["m13", "لوسارتان ٥٠", "Losartan", "أقراص", 3400, 2000],
  ["m14", "فيتامين سي", "Vitamin C", "أقراص", 2000, 1100],
  ["m15", "حمض الفوليك", "Folic acid", "أقراص", 900, 400],
  ["m16", "جلوكوفاج ٥٠٠", "Metformin XR", "أقراص", 5500, 3600],
  ["m17", "قطرة توبرامايسين", "Tobramycin", "قطرة", 7200, 4800],
  ["m18", "أمبول جنتاميسين", "Gentamicin", "أمبول", 1500, 800],
].map(([id, name, generic, form, sale, cost], index) => ({
  id: String(id),
  name: String(name),
  generic: String(generic),
  form: String(form),
  barcode: ean13(`62510000${String(index + 1).padStart(4, "0")}`),
  salePrice: Number(sale),
  costPrice: Number(cost),
  reorderAt: 8,
}));

const WEIGHTS = [3, 8, 2, 3, 3, 2, 5, 4, 2, 6, 3, 2, 3, 2, 2, 2, 1, 2];

function atTime(day: Date, hour: number, minute: number) {
  const next = new Date(day);
  next.setHours(hour, minute, 0, 0);
  return next.toISOString();
}

export function buildSeed(now = new Date()): PharmacyData {
  const rng = mulberry32(20261125);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayIso = isoDate(today);

  const medicines: Medicine[] = CATALOG.map((item) => {
    const far = isoDate(addDays(today, 220 + Math.floor(rng() * 160)));
    const farther = isoDate(addDays(today, 420 + Math.floor(rng() * 180)));
    return {
      ...item,
      batches: [
        {
          id: `${item.id}-a`,
          code: `A${item.id.slice(1)}`,
          expiry: far,
          qty: 36 + Math.floor(rng() * 28),
        },
        {
          id: `${item.id}-b`,
          code: `B${item.id.slice(1)}`,
          expiry: farther,
          qty: 24 + Math.floor(rng() * 20),
        },
      ],
    };
  });

  const customers: Customer[] = [
    { id: "c1", name: "محمد أحمد", phone: "0912233445", entries: [] },
    { id: "c2", name: "فاطمة علي", phone: "0923344556", entries: [] },
    { id: "c3", name: "عيادة د. حسن", phone: "0115566778", entries: [] },
  ];

  const sales: Sale[] = [];
  const expenses: Expense[] = [];
  let saleNo = 0;

  const pick = () => {
    const total = WEIGHTS.reduce((sum, weight) => sum + weight, 0);
    let roll = rng() * total;
    for (let i = 0; i < medicines.length; i += 1) {
      roll -= WEIGHTS[i] ?? 1;
      if (roll <= 0) return medicines[i]!;
    }
    return medicines[0]!;
  };

  for (let ago = 13; ago >= 0; ago -= 1) {
    const day = addDays(today, -ago);
    const count = 5 + Math.floor(rng() * 3);
    for (let n = 0; n < count; n += 1) {
      const lineCount = 1 + Math.floor(rng() * 3);
      const lines: Sale["lines"] = [];
      const used = new Set<string>();
      for (let i = 0; i < lineCount; i += 1) {
        const medicine = pick();
        if (!medicine || used.has(medicine.id)) continue;
        used.add(medicine.id);
        const qty = 1 + Math.floor(rng() * 2);
        const pulled = pullFrom(medicine.batches, qty, todayIso);
        if (!pulled) continue;
        medicine.batches = pulled.batches;
        lines.push({
          medicineId: medicine.id,
          name: medicine.name,
          qty,
          unitPrice: medicine.salePrice,
          pulls: pulled.pulls,
        });
      }
      if (!lines.length) continue;
      saleNo += 1;
      const total = lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
      const debt = rng() < 0.2;
      const customer = customers[saleNo % customers.length]!;
      const at = atTime(day, 9 + Math.floor(rng() * 9), Math.floor(rng() * 60));
      const sale: Sale = {
        id: `s-${ago}-${n}`,
        at,
        lines,
        total,
        kind: debt ? "debt" : "cash",
        customerId: debt ? customer.id : undefined,
        customerName: debt ? customer.name : undefined,
      };
      sales.push(sale);
      if (debt) {
        customer.entries.push({
          id: `e-${sale.id}`,
          at,
          due: isoDate(addDays(new Date(at), 30)),
          amount: total,
          kind: "charge",
          note: "بيع آجل",
          saleId: sale.id,
        });
      }
    }

    expenses.push({
      id: `x-move-${ago}`,
      at: atTime(day, 8, 15),
      amount: 1500 + Math.floor(rng() * 2000),
      label: ago % 2 === 0 ? "مواصلات" : "أكياس",
    });
  }

  expenses.push(
    { id: "x-power", at: atTime(addDays(today, -10), 11, 0), amount: 18000, label: "كهرباء" },
    { id: "x-water", at: atTime(addDays(today, -4), 11, 30), amount: 7000, label: "مياه" },
  );

  customers[2]?.entries.push(
    {
      id: "e-open",
      at: atTime(addDays(today, -25), 10, 0),
      due: isoDate(addDays(today, -2)),
      amount: 45000,
      kind: "charge",
      note: "حساب سابق",
    },
    {
      id: "e-pay",
      at: atTime(addDays(today, -6), 16, 10),
      amount: 15000,
      kind: "payment",
      note: "سداد جزئي",
    },
  );

  const forceQty = (id: string, qty: number, reorderAt: number) => {
    const medicine = medicines.find((item) => item.id === id);
    if (!medicine) return;
    const expiry = isoDate(addDays(today, 240));
    medicine.reorderAt = reorderAt;
    medicine.batches = [
      {
        id: `${id}-low`,
        code: `L${id.slice(1)}`,
        expiry,
        qty,
      },
    ];
  };

  forceQty("m6", 3, 12);
  forceQty("m15", 2, 10);

  const touchExpiry = (id: string, days: number) => {
    const medicine = medicines.find((item) => item.id === id);
    if (!medicine) return;
    const expiry = isoDate(addDays(today, days));
    const first = medicine.batches[0];
    if (!first) {
      medicine.batches = [{ id: `${id}-e`, code: `E${id.slice(1)}`, expiry, qty: 10 }];
      return;
    }
    medicine.batches[0] = { ...first, expiry, qty: Math.max(first.qty, 8) };
  };

  touchExpiry("m1", 25);
  touchExpiry("m4", 48);
  touchExpiry("m11", 12);

  const vitamin = medicines.find((item) => item.id === "m14");
  if (vitamin) {
    vitamin.batches = [
      { id: "m14-exp", code: "C14X", expiry: isoDate(addDays(today, -18)), qty: 8 },
      { id: "m14-ok", code: "C14K", expiry: isoDate(addDays(today, 280)), qty: 22 },
    ];
    vitamin.reorderAt = Math.max(6, Math.round(stockOf(vitamin) * 0.15));
  }

  for (const medicine of medicines) {
    if (medicine.id === "m6" || medicine.id === "m15") continue;
    const qty = stockOf(medicine);
    medicine.reorderAt = Math.max(6, Math.round(qty * 0.18));
  }

  const deviceId = `PH-${1000 + Math.floor(Math.random() * 9000)}`;

  return {
    pharmacyName: "صيدلية النيل",
    pharmacistName: "سارة عثمان",
    supportWhatsapp: "",
    medicines,
    customers,
    sales: sales.sort((a, b) => b.at.localeCompare(a.at)),
    expenses: expenses.sort((a, b) => b.at.localeCompare(a.at)),
    cart: [],
    license: {
      deviceId,
      status: "trial",
      trialEnds: isoDate(addDays(today, TRIAL_DAYS)),
      activeUntil: null,
    },
    pinHash: null,
  };
}
