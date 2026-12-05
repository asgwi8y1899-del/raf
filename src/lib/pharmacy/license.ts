import { trustedNowDate } from "./clock-guard.ts";
import { addDays, daysPhrase, daysUntil, isoDate, parseIsoDate, startOfDay } from "./format.ts";
import type { License } from "./types.ts";

export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 5;
export const REFERENCE_FEE = 10_000;

/** Ed25519 public key only. The private key never ships with the app. */
export const LICENSE_PUBLIC_KEY = "ImmeeHIEYTlz9GdWVgpHoLRaMll-K5lQPol07hWi3fU";

export type Phase = "trial" | "pending" | "active" | "grace" | "locked";

export const PHASE_LABEL: Record<Phase, string> = {
  trial: "تجربة مجانية",
  pending: "بانتظار تأكيد التحويل",
  active: "اشتراك مفعّل",
  grace: "فترة سماح",
  locked: "البيع متوقف",
};

export function phase(license: License, now = trustedNowDate()): Phase {
  const today = startOfDay(now).getTime();
  if (license.activeUntil) {
    const end = startOfDay(parseIsoDate(license.activeUntil)).getTime();
    if (today <= end) return "active";
    if (today <= addDays(new Date(end), GRACE_DAYS).getTime()) return "grace";
    return "locked";
  }
  const trialEnd = startOfDay(parseIsoDate(license.trialEnds)).getTime();
  if (today <= trialEnd) return license.status === "pending" ? "pending" : "trial";
  if (today <= addDays(new Date(trialEnd), GRACE_DAYS).getTime()) return "grace";
  return "locked";
}

export function canSell(current: Phase) {
  return current !== "locked";
}

export function daysLeft(license: License, now = trustedNowDate()) {
  const current = phase(license, now);
  const endValue = license.activeUntil ?? license.trialEnds;
  const end = startOfDay(parseIsoDate(endValue));
  if (current === "grace") return daysUntil(isoDate(addDays(end, GRACE_DAYS)), now);
  if (current === "locked") return 0;
  return daysUntil(endValue, now);
}

export function licenseHeadline(license: License, now = trustedNowDate()) {
  const current = phase(license, now);
  if (current === "locked") {
    return { title: "البيع متوقف", subtitle: "البيانات محفوظة", progress: 0 };
  }
  const left = Math.max(0, daysLeft(license, now));
  const span = license.activeUntil ? 30 : TRIAL_DAYS;
  return {
    title: daysPhrase(left),
    subtitle: PHASE_LABEL[current],
    progress: Math.max(0, Math.min(1, left / span)),
  };
}

export function hashPin(pin: string, deviceId: string) {
  let hash = 2166136261;
  const value = `raff:${deviceId}:${pin}`;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function bytesFromBase64Url(value: string) {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function verifyActivation(code: string, deviceId: string) {
  const clean = code.trim().replace(/\s+/g, "");
  const parts = clean.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false as const, message: "صيغة الكود غير مكتملة" };
  }
  try {
    const payload = bytesFromBase64Url(parts[0]);
    const signature = bytesFromBase64Url(parts[1]);
    const key = await crypto.subtle.importKey("raw", bytesFromBase64Url(LICENSE_PUBLIC_KEY), "Ed25519", false, [
      "verify",
    ]);
    const valid = await crypto.subtle.verify("Ed25519", key, signature, payload);
    if (!valid) return { ok: false as const, message: "الكود غير صحيح" };
    const text = new TextDecoder().decode(payload);
    const [id, until] = text.split("|");
    if (!id || !until || !/^\d{4}-\d{2}-\d{2}$/.test(until)) {
      return { ok: false as const, message: "الكود غير صحيح" };
    }
    if (id !== deviceId) return { ok: false as const, message: "هذا الكود لجهاز آخر" };
    return { ok: true as const, until };
  } catch {
    return { ok: false as const, message: "تعذر التحقق من الكود في هذا المتصفح" };
  }
}
