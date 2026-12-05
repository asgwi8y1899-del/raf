export type Batch = {
  id: string;
  code: string;
  expiry: string;
  qty: number;
};

export type Medicine = {
  id: string;
  name: string;
  generic: string;
  barcode: string;
  form: string;
  salePrice: number;
  costPrice: number;
  reorderAt: number;
  batches: Batch[];
};

export type Pull = {
  batchId: string;
  code: string;
  qty: number;
  expiry: string;
};

export type SaleLine = {
  id?: string;
  medicineId: string;
  name: string;
  qty: number;
  unitPrice: number;
  pulls: Pull[];
};

export type Sale = {
  id: string;
  at: string;
  lines: SaleLine[];
  total: number;
  kind: "cash" | "debt";
  customerId?: string;
  customerName?: string;
};

export type LedgerEntry = {
  id: string;
  at: string;
  due?: string;
  amount: number;
  kind: "charge" | "payment";
  note: string;
  saleId?: string;
};

export type Customer = {
  id: string;
  name: string;
  phone: string;
  entries: LedgerEntry[];
};

export type Expense = {
  id: string;
  at: string;
  amount: number;
  label: string;
};

export type LicenseStatus = "trial" | "pending" | "active";

export type License = {
  deviceId: string;
  status: LicenseStatus;
  trialEnds: string;
  activeUntil: string | null;
};

export type CartLine = {
  medicineId: string;
  qty: number;
};

export type ViewId = "sale" | "stock" | "expiry" | "debt" | "report" | "license";

export type PharmacyData = {
  pharmacyName: string;
  pharmacistName: string;
  supportWhatsapp: string;
  medicines: Medicine[];
  customers: Customer[];
  sales: Sale[];
  expenses: Expense[];
  cart: CartLine[];
  license: License;
  pinHash: string | null;
};
