import { create } from "zustand";
import { addDays, isoDate } from "./format";
import { uid } from "./ids";
import { commitObservation, peekSalesBlock, trustedNowDate } from "./clock-guard";
import { canSell, phase } from "./license";
import { buildSeed } from "./seed";
import { pullFrom, stockOf } from "./stock";
import type { CartLine, Customer, Expense, Medicine, PharmacyData, Sale, ViewId } from "./types";

type CheckoutResult =
  | { ok: true; sale: Sale }
  | { ok: false; reason: "locked" | "empty" | "stock" | "missing" | "customer" | "clock" | "offline" };

type Actions = {
  view: ViewId;
  setView: (view: ViewId) => void;
  addToCart: (medicineId: string) => boolean;
  setCartQty: (medicineId: string, qty: number) => void;
  clearCart: () => void;
  checkout: (kind: "cash" | "debt", customerId?: string) => CheckoutResult;
  undoSale: (saleId: string) => void;
  saveMedicine: (medicine: Medicine) => void;
  removeMedicine: (medicineId: string) => void;
  createCustomer: (name: string, phone: string, opening?: number) => Customer;
  recordPayment: (customerId: string, amount: number, note: string) => boolean;
  addExpense: (amount: number, label: string, day?: string) => void;
  removeExpense: (expenseId: string) => void;
  updateProfile: (patch: Partial<Pick<PharmacyData, "pharmacyName" | "pharmacistName" | "supportWhatsapp">>) => void;
  setPin: (pinHash: string | null) => void;
  markPending: () => void;
  activateUntil: (until: string) => void;
  resetDemo: () => void;
  serverUrl: string;
  syncKey: string;
  lastSyncAt: string | null;
  lastSyncMessage: string;
  syncing: boolean;
  setServerUrl: (url: string) => void;
  setSyncKey: (key: string) => void;
  syncNow: () => Promise<void>;
  trustedAt: number;
  clockMessage: string | null;
  clockBlock: "clock" | "offline" | null;
};

type Store = PharmacyData & Actions;

const empty = buildSeed();

export const usePharmacy = create<Store>()((set, get) => ({
      ...empty,
      view: "sale",
      serverUrl: "",
      syncKey: "",
      lastSyncAt: null,
      lastSyncMessage: "لم تتم المزامنة بعد",
      syncing: false,
      trustedAt: 0,
      clockMessage: null,
      clockBlock: null,
      setView: (view) => set({ view }),
      addToCart: (medicineId) => {
        const state = get();
        const medicine = state.medicines.find((item) => item.id === medicineId);
        if (!medicine) return false;
        const available = stockOf(medicine);
        const current = state.cart.find((line) => line.medicineId === medicineId);
        const nextQty = (current?.qty ?? 0) + 1;
        if (nextQty > available) return false;
        const cart: CartLine[] = current
          ? state.cart.map((line) => (line.medicineId === medicineId ? { ...line, qty: nextQty } : line))
          : [...state.cart, { medicineId, qty: 1 }];
        set({ cart });
        return true;
      },
      setCartQty: (medicineId, qty) => {
        const state = get();
        if (qty <= 0) {
          set({ cart: state.cart.filter((line) => line.medicineId !== medicineId) });
          return;
        }
        const medicine = state.medicines.find((item) => item.id === medicineId);
        const next = Math.min(qty, medicine ? stockOf(medicine) : 0);
        if (next <= 0) {
          set({ cart: state.cart.filter((line) => line.medicineId !== medicineId) });
          return;
        }
        set({
          cart: state.cart.map((line) => (line.medicineId === medicineId ? { ...line, qty: next } : line)),
        });
      },
      clearCart: () => set({ cart: [] }),
      checkout: (kind, customerId) => {
        const state = get();
        const gate = peekSalesBlock();
        if (gate.block) return { ok: false, reason: gate.reason };
        const now = trustedNowDate();
        if (!canSell(phase(state.license, now))) return { ok: false, reason: "locked" };
        if (!state.cart.length) return { ok: false, reason: "empty" };
        const customer = kind === "debt" ? state.customers.find((item) => item.id === customerId) : undefined;
        if (kind === "debt" && !customer) return { ok: false, reason: "customer" };

        const today = isoDate(now);
        const medicines = state.medicines.map((medicine) => ({
          ...medicine,
          batches: medicine.batches.map((batch) => ({ ...batch })),
        }));
        const lines: Sale["lines"] = [];
        for (const line of state.cart) {
          const medicine = medicines.find((item) => item.id === line.medicineId);
          if (!medicine) return { ok: false, reason: "missing" };
          const pulled = pullFrom(medicine.batches, line.qty, today);
          if (!pulled) return { ok: false, reason: "stock" };
          medicine.batches = pulled.batches;
          lines.push({
            medicineId: medicine.id,
            name: medicine.name,
            qty: line.qty,
            unitPrice: medicine.salePrice,
            pulls: pulled.pulls,
          });
        }
        const total = lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
        const at = now.toISOString();
        const observed = commitObservation("sale", now.getTime());
        const sale: Sale = {
          id: uid("s"),
          at,
          lines,
          total,
          kind,
          customerId: customer?.id,
          customerName: customer?.name,
        };
        const customers = customer
          ? state.customers.map((item) =>
              item.id === customer.id
                ? {
                    ...item,
                    entries: [
                      ...item.entries,
                      {
                        id: uid("e"),
                        at,
                        due: isoDate(addDays(now, 30)),
                        amount: total,
                        kind: "charge" as const,
                        note: "بيع آجل",
                        saleId: sale.id,
                      },
                    ],
                  }
                : item,
            )
          : state.customers;
        set({
          medicines,
          customers,
          sales: [sale, ...state.sales],
          cart: [],
          ...(observed
            ? { trustedAt: observed.trustedMs, clockMessage: observed.message, clockBlock: observed.block }
            : {}),
        });
        if (observed) void import("./clock-persist").then((mod) => mod.persistCurrent());
        return { ok: true, sale };
      },
      undoSale: (saleId) => {
        const state = get();
        const sale = state.sales.find((item) => item.id === saleId);
        if (!sale) return;
        const medicines = state.medicines.map((medicine) => ({
          ...medicine,
          batches: medicine.batches.map((batch) => ({ ...batch })),
        }));
        for (const line of sale.lines) {
          const medicine = medicines.find((item) => item.id === line.medicineId);
          if (!medicine) continue;
          for (const pull of line.pulls) {
            const batch = medicine.batches.find((item) => item.id === pull.batchId);
            if (batch) batch.qty += pull.qty;
            else medicine.batches.push({ id: pull.batchId, code: pull.code, expiry: pull.expiry, qty: pull.qty });
          }
        }
        set({
          medicines,
          sales: state.sales.filter((item) => item.id !== saleId),
          customers: state.customers.map((customer) => ({
            ...customer,
            entries: customer.entries.filter((entry) => entry.saleId !== saleId),
          })),
        });
      },
      saveMedicine: (medicine) => {
        const clean: Medicine = {
          ...medicine,
          batches: medicine.batches.filter((batch) => batch.code.trim() && batch.expiry && batch.qty > 0),
        };
        set((state) => ({
          medicines: state.medicines.some((item) => item.id === clean.id)
            ? state.medicines.map((item) => (item.id === clean.id ? clean : item))
            : [clean, ...state.medicines],
        }));
      },
      removeMedicine: (medicineId) =>
        set((state) => ({
          medicines: state.medicines.filter((item) => item.id !== medicineId),
          cart: state.cart.filter((line) => line.medicineId !== medicineId),
        })),
      createCustomer: (name, phone, opening = 0) => {
        const customer: Customer = {
          id: uid("c"),
          name: name.trim(),
          phone: phone.trim(),
          entries:
            opening > 0
              ? [
                  {
                    id: uid("e"),
                    at: new Date().toISOString(),
                    due: isoDate(addDays(new Date(), 30)),
                    amount: opening,
                    kind: "charge",
                    note: "دين افتتاحي",
                  },
                ]
              : [],
        };
        set((state) => ({ customers: [customer, ...state.customers] }));
        return customer;
      },
      recordPayment: (customerId, amount, note) => {
        if (amount <= 0) return false;
        const customer = get().customers.find((item) => item.id === customerId);
        if (!customer) return false;
        const owed = customer.entries.reduce(
          (sum, entry) => sum + (entry.kind === "charge" ? entry.amount : -entry.amount),
          0,
        );
        if (amount > owed) return false;
        const entry = {
          id: uid("e"),
          at: new Date().toISOString(),
          amount,
          kind: "payment" as const,
          note: note.trim() || "سداد",
        };
        set((state) => ({
          customers: state.customers.map((item) =>
            item.id === customerId ? { ...item, entries: [...item.entries, entry] } : item,
          ),
        }));
        return true;
      },
      addExpense: (amount, label, day) => {
        const expense: Expense = {
          id: uid("x"),
          at: day ? new Date(`${day}T12:00:00`).toISOString() : new Date().toISOString(),
          amount,
          label: label.trim() || "مصروف",
        };
        set((state) => ({ expenses: [expense, ...state.expenses] }));
      },
      removeExpense: (expenseId) =>
        set((state) => ({ expenses: state.expenses.filter((item) => item.id !== expenseId) })),
      updateProfile: (patch) => set(patch),
      setPin: (pinHash) => set({ pinHash }),
      markPending: () =>
        set((state) => ({
          license: state.license.activeUntil
            ? state.license
            : { ...state.license, status: "pending" },
        })),
      activateUntil: (until) =>
        set((state) => ({
          license: { ...state.license, status: "active", activeUntil: until },
        })),
      resetDemo: () => {
        const state = get();
        const fresh = buildSeed();
        set({
          ...fresh,
          license: state.license,
          pinHash: state.pinHash,
          pharmacyName: state.pharmacyName,
          pharmacistName: state.pharmacistName,
          supportWhatsapp: state.supportWhatsapp,
          view: state.view,
        });
      },
      setServerUrl: (serverUrl) => set({ serverUrl }),
      setSyncKey: (syncKey) => set({ syncKey }),
      syncNow: async () => {
        const { runSync } = await import("./sync-client");
        await runSync();
      },
}));

export function pharmacySnapshot(state: PharmacyData): PharmacyData {
  return {
    pharmacyName: state.pharmacyName,
    pharmacistName: state.pharmacistName,
    supportWhatsapp: state.supportWhatsapp,
    medicines: state.medicines,
    customers: state.customers,
    sales: state.sales,
    expenses: state.expenses,
    cart: state.cart,
    license: state.license,
    pinHash: state.pinHash,
  };
}

function dataChanged(next: Store, prev: Store) {
  return (
    next.pharmacyName !== prev.pharmacyName ||
    next.pharmacistName !== prev.pharmacistName ||
    next.supportWhatsapp !== prev.supportWhatsapp ||
    next.medicines !== prev.medicines ||
    next.customers !== prev.customers ||
    next.sales !== prev.sales ||
    next.expenses !== prev.expenses ||
    next.cart !== prev.cart ||
    next.license !== prev.license ||
    next.pinHash !== prev.pinHash
  );
}

let wired = false;

function wirePersist() {
  if (wired) return;
  wired = true;
  usePharmacy.subscribe((state, prev) => {
    if (state.serverUrl !== prev.serverUrl) {
      void import("./local-db").then(({ saveServerUrl }) => saveServerUrl(state.serverUrl));
    }
    if (state.syncKey !== prev.syncKey) {
      void import("./local-db").then(({ metaSet }) => metaSet("sync_key", state.syncKey));
    }
    if (!dataChanged(state, prev)) return;
    void import("./local-db").then(({ schedulePersist }) => schedulePersist(pharmacySnapshot(state)));
  });
}

export async function hydratePharmacy() {
  const { loadPersisted, readSyncMeta, setPersistEnabled } = await import("./local-db");
  const current = usePharmacy.getState();
  try {
    const loaded = await loadPersisted(pharmacySnapshot(current));
    const meta = await readSyncMeta();
    const { metaGet } = await import("./local-db");
    const syncKey = (await metaGet("sync_key")) ?? "";
    setPersistEnabled(false);
    if (loaded) {
      usePharmacy.setState({
        ...loaded,
        view: current.view,
        serverUrl: meta.serverUrl,
        syncKey,
        lastSyncAt: meta.lastSyncAt,
        lastSyncMessage: meta.lastSyncMessage,
        syncing: false,
      });
    } else {
      usePharmacy.setState({
        serverUrl: meta.serverUrl,
        syncKey,
        lastSyncAt: meta.lastSyncAt,
        lastSyncMessage: meta.lastSyncMessage,
      });
    }
    wirePersist();
    setPersistEnabled(true);
    if (!loaded || meta.pendingImport) {
      const { flushPersist } = await import("./local-db");
      await flushPersist(pharmacySnapshot(usePharmacy.getState()));
    }
  } catch (err) {
    console.warn("[pharmacy] hydrate failed", err);
    wirePersist();
    setPersistEnabled(true);
  }
  try {
    const { bootClock } = await import("./clock-persist");
    await bootClock();
  } catch (err) {
    console.warn("[pharmacy] clock boot failed", err);
  }
}
