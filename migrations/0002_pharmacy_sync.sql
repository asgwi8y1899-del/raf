-- صفوف المزامنة. pharmacy_id هو أثر مفتاح الصيدلية (لا يُخزَّن المفتاح نفسه).
-- التعارض: الأحدث updated_at يفوز. الحذف deleted = 1 ولا يُمسح الصف.

create table if not exists medicines (
  pharmacy_id text not null,
  id text not null,
  name text not null default '',
  generic text not null default '',
  barcode text not null default '',
  form text not null default '',
  sale_price integer not null default 0,
  cost_price integer not null default 0,
  reorder_at integer not null default 0,
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists medicines_received_idx on medicines (pharmacy_id, received_at);

create table if not exists batches (
  pharmacy_id text not null,
  id text not null,
  medicine_id text not null default '',
  code text not null default '',
  expiry text not null default '',
  qty integer not null default 0,
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists batches_received_idx on batches (pharmacy_id, received_at);

create table if not exists sales (
  pharmacy_id text not null,
  id text not null,
  at text not null default '',
  total integer not null default 0,
  kind text not null default '',
  customer_id text not null default '',
  customer_name text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists sales_received_idx on sales (pharmacy_id, received_at);

create table if not exists sale_items (
  pharmacy_id text not null,
  id text not null,
  sale_id text not null default '',
  medicine_id text not null default '',
  name text not null default '',
  qty integer not null default 0,
  unit_price integer not null default 0,
  pulls text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists sale_items_received_idx on sale_items (pharmacy_id, received_at);

create table if not exists customers (
  pharmacy_id text not null,
  id text not null,
  name text not null default '',
  phone text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists customers_received_idx on customers (pharmacy_id, received_at);

create table if not exists debts (
  pharmacy_id text not null,
  id text not null,
  customer_id text not null default '',
  at text not null default '',
  due text not null default '',
  amount integer not null default 0,
  note text not null default '',
  sale_id text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists debts_received_idx on debts (pharmacy_id, received_at);

create table if not exists payments (
  pharmacy_id text not null,
  id text not null,
  customer_id text not null default '',
  at text not null default '',
  amount integer not null default 0,
  note text not null default '',
  sale_id text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists payments_received_idx on payments (pharmacy_id, received_at);

create table if not exists expenses (
  pharmacy_id text not null,
  id text not null,
  at text not null default '',
  amount integer not null default 0,
  label text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  device_id text not null default '',
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists expenses_received_idx on expenses (pharmacy_id, received_at);

create table if not exists license (
  pharmacy_id text not null,
  id text not null,
  device_id text not null default '',
  status text not null default '',
  trial_ends text not null default '',
  active_until text not null default '',
  pharmacy_name text not null default '',
  pharmacist_name text not null default '',
  support_whatsapp text not null default '',
  position integer not null default 0,
  updated_at text not null default '',
  deleted integer not null default 0,
  synced integer not null default 0,
  received_at timestamptz not null default now(),
  primary key (pharmacy_id, id)
);
create index if not exists license_received_idx on license (pharmacy_id, received_at);
