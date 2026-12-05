const amountFmt = new Intl.NumberFormat("ar-SD", {
  numberingSystem: "arab",
  maximumFractionDigits: 0,
});

const dayFmt = new Intl.DateTimeFormat("ar-SD", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

const shortFmt = new Intl.DateTimeFormat("ar-SD", {
  day: "numeric",
  month: "short",
});

const timeFmt = new Intl.DateTimeFormat("ar-SD", {
  hour: "numeric",
  minute: "2-digit",
});

const WEEKDAYS = ["أحد", "إثن", "ثلا", "أرب", "خمي", "جمع", "سبت"];

export function num(value: number) {
  return amountFmt.format(Math.round(value));
}

export function money(value: number) {
  return `${num(value)} ج.س`;
}

export function pct(value: number) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${num(value)}٪`;
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function isoDate(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function dayKey(iso: string) {
  return isoDate(new Date(iso));
}

export function daysUntil(value: string, now = new Date()) {
  const target = startOfDay(parseIsoDate(value)).getTime();
  const today = startOfDay(now).getTime();
  return Math.round((target - today) / 86_400_000);
}

export function longDate(date: Date) {
  return dayFmt.format(date);
}

export function shortDate(value: string | Date) {
  const date = typeof value === "string" ? (value.length === 10 ? parseIsoDate(value) : new Date(value)) : value;
  return shortFmt.format(date);
}

export function clock(iso: string) {
  return timeFmt.format(new Date(iso));
}

export function chartLabel(date: Date) {
  return `${num(date.getDate())} ${WEEKDAYS[date.getDay()]}`;
}

export function daysPhrase(days: number) {
  if (days < 0) return "انتهت المدة";
  if (days === 0) return "آخر يوم";
  if (days === 1) return "يوم واحد متبقٍ";
  if (days === 2) return "يومان متبقيان";
  if (days <= 10) return `${num(days)} أيام متبقية`;
  return `${num(days)} يوماً متبقية`;
}

export function expiryLabel(days: number) {
  if (days < 0) {
    const n = Math.abs(days);
    if (n === 1) return "منتهٍ منذ يوم";
    return `منتهٍ منذ ${num(n)} يوم`;
  }
  if (days === 0) return "ينتهي اليوم";
  if (days === 1) return "ينتهي غداً";
  return `بعد ${num(days)} يوم`;
}

export function norm(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ً-ْ]/g, "");
}

export function parseAmount(raw: string) {
  const digits = raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d.]/g, "");
  if (!digits) return null;
  const value = Number(digits);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] ?? "ر"}${parts[1]?.[0] ?? ""}`;
}
