/**
 * إعداد المزامنة — الملف الوحيد الذي تغيّره قبل بناء التطبيق.
 *
 * SYNC_SERVER_URL: اتركه فارغاً في المتصفح فيُستخدم نفس موقع التطبيق.
 * في نسخة الأندرويد ضع العنوان الكامل بدون شرطة في الآخر، مثل:
 * https://pharmacy.example.com
 * يمكن أيضاً كتابة عنوان مختلف من شاشة الاشتراك على الجهاز نفسه.
 *
 * SYNC_API_KEY: مفتاح هذه الصيدلية. يُرسل في الترويسة X-Pharmacy-Key.
 * أي طلب بلا هذا المفتاح يرفضه السيرفر.
 * على السيرفر ضع نفس القيمة في المتغير PHARMACY_SYNC_KEY
 * (عدة صيدليات: مفاتيح مفصولة بفواصل). إن وُجد المتغير يُعتمد هو ويُهمل هذا السطر.
 * هذا ليس مفتاح الترخيص الخاص. المفتاح الخاص لا يوضع في التطبيق ولا في السيرفر.
 */
export const SYNC_SERVER_URL = "";

export const SYNC_API_KEY = "9kjT0SrYeTBI1V_WCPK7XqzyU5-XBLGSCI21xz1J6Hc";

export const PHARMACY_KEY_HEADER = "x-pharmacy-key";

export function resolveServerUrl(override: string) {
  return (override.trim() || SYNC_SERVER_URL.trim()).replace(/\/$/, "");
}

export function resolveSyncKey(override: string) {
  return (override.trim() || SYNC_API_KEY.trim());
}
