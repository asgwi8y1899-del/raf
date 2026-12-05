import { useState } from "react";
import { toast } from "sonner";
import { money, shortDate, clock } from "@/lib/pharmacy/format";
import { GRACE_DAYS, hashPin, licenseHeadline, phase, PHASE_LABEL, REFERENCE_FEE, verifyActivation } from "@/lib/pharmacy/license";
import { usePharmacy } from "@/lib/pharmacy/store";
import { Button, TextField } from "./ui";

export function LicenseView({ onLock, hasPin }: { onLock: () => void; hasPin: boolean }) {
  const license = usePharmacy((state) => state.license);
  const pharmacyName = usePharmacy((state) => state.pharmacyName);
  const pharmacistName = usePharmacy((state) => state.pharmacistName);
  const supportWhatsapp = usePharmacy((state) => state.supportWhatsapp);
  const updateProfile = usePharmacy((state) => state.updateProfile);
  const setPin = usePharmacy((state) => state.setPin);
  const markPending = usePharmacy((state) => state.markPending);
  const activateUntil = usePharmacy((state) => state.activateUntil);
  const resetDemo = usePharmacy((state) => state.resetDemo);
  const serverUrl = usePharmacy((state) => state.serverUrl);
  const setServerUrl = usePharmacy((state) => state.setServerUrl);
  const syncKey = usePharmacy((state) => state.syncKey);
  const setSyncKey = usePharmacy((state) => state.setSyncKey);
  const lastSyncAt = usePharmacy((state) => state.lastSyncAt);
  const lastSyncMessage = usePharmacy((state) => state.lastSyncMessage);
  const syncing = usePharmacy((state) => state.syncing);
  const syncNow = usePharmacy((state) => state.syncNow);
  const trustedAt = usePharmacy((state) => state.trustedAt);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [pin, setPinValue] = useState("");
  const [pinAgain, setPinAgain] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const now = new Date(trustedAt || Date.now());
  const headline = licenseHeadline(license, now);
  const current = phase(license, now);

  const message = `معرف الجهاز: ${license.deviceId}\nالصيدلية: ${pharmacyName}\nالمبلغ المرجعي: ${REFERENCE_FEE} جنيه\nبانتظار تأكيد التحويل.`;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("تم النسخ");
    } catch {
      toast.error("تعذر النسخ. انسخ النص يدوياً.");
    }
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <section className="panel p-5">
        <p className="text-sm text-muted">{PHASE_LABEL[current]}</p>
        <h2 className="mt-1 text-3xl font-semibold">{headline.title}</h2>
        <p className="mt-2 text-sm text-muted">
          {license.activeUntil
            ? `مفعّل حتى ${shortDate(license.activeUntil)}`
            : `التجربة حتى ${shortDate(license.trialEnds)}`}
          . بعد الانتهاء تبقى فترة سماح {GRACE_DAYS} أيام، ثم يتوقف البيع الجديد فقط. لا تُحذف البيانات.
        </p>
      </section>

      <section className="panel space-y-4 p-5">
        <h2 className="text-lg font-semibold">طلب الاشتراك</h2>
        <ol className="space-y-3 text-sm leading-6">
          <li>
            <span className="font-medium">١. المعرّف</span>
            <span className="mt-1 flex items-center justify-between gap-3 rounded-lg bg-paper px-3 py-3">
              <span className="font-semibold tracking-wide" dir="ltr">
                {license.deviceId}
              </span>
              <Button variant="secondary" className="h-10" onClick={() => copy(license.deviceId)}>
                نسخ
              </Button>
            </span>
          </li>
          <li>
            <span className="font-medium">٢. التحويل</span>
            <p className="mt-1 text-muted">
              المبلغ المرجعي {money(REFERENCE_FEE)}. يُؤكَّد قبل التحويل وليس سعراً مثبتاً داخل التطبيق. أرسل المعرّف وصورة الإيصال على واتساب.
              {supportWhatsapp ? (
                <span dir="ltr"> {supportWhatsapp}</span>
              ) : (
                " رقم واتساب الدعم يُضاف من الأسفل."
              )}
            </p>
          </li>
          <li>
            <span className="font-medium">٣. الكود</span>
            <p className="mt-1 text-muted">بعد التأكد من وصول المبلغ يصلك كود تفعيل. الضغط على «أرسلت التحويل» لا يفعّل الحساب.</p>
          </li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => copy(message)}>
            نسخ رسالة واتساب
          </Button>
          <Button
            variant="soft"
            onClick={() => {
              markPending();
              toast.success("الحالة: بانتظار التأكيد");
            }}
          >
            أرسلت التحويل
          </Button>
        </div>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            const result = await verifyActivation(code, license.deviceId);
            setBusy(false);
            if (!result.ok) {
              toast.error(result.message);
              return;
            }
            activateUntil(result.until);
            setCode("");
            toast.success(`تم التفعيل حتى ${shortDate(result.until)}`);
          }}
        >
          <input
            dir="ltr"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="كود التفعيل"
            className="h-12 min-w-0 flex-1 rounded-sm border border-line bg-surface px-3 text-base"
          />
          <Button type="submit" disabled={busy || !code.trim()}>
            تفعيل
          </Button>
        </form>
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">الصيدلية</h2>
        <TextField label="اسم الصيدلية" value={pharmacyName} onChange={(event) => updateProfile({ pharmacyName: event.target.value })} />
        <TextField label="اسم الصيدلي" value={pharmacistName} onChange={(event) => updateProfile({ pharmacistName: event.target.value })} />
        <TextField
          label="واتساب الدعم"
          dir="ltr"
          inputMode="tel"
          value={supportWhatsapp}
          placeholder="249..."
          onChange={(event) => updateProfile({ supportWhatsapp: event.target.value })}
        />
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">مزامنة الأجهزة</h2>
        <p className="text-sm text-muted">
          البيع والمخزون يعملان بدون إنترنت. المزامنة اختيارية، ولا تتوقف الشاشة بانتظارها. الطلب يُرفض إن لم يحمل مفتاح الصيدلية.
        </p>
        <TextField
          label="عنوان السيرفر"
          dir="ltr"
          inputMode="url"
          value={serverUrl}
          placeholder="https://pharmacy.example.com"
          onChange={(event) => setServerUrl(event.target.value)}
        />
        <TextField
          label="مفتاح الصيدلية"
          dir="ltr"
          type="password"
          autoComplete="off"
          value={syncKey}
          placeholder="فارغ = مفتاح ملف الإعداد"
          onChange={(event) => setSyncKey(event.target.value)}
        />
        <p className="text-sm text-muted">
          آخر مزامنة: {lastSyncAt ? `${shortDate(lastSyncAt)} ${clock(lastSyncAt)}` : "لم تتم بعد"}. {lastSyncMessage}
        </p>
        <Button
          disabled={syncing}
          onClick={async () => {
            await syncNow();
            const message = usePharmacy.getState().lastSyncMessage;
            if (message.startsWith("تم")) toast.success(message);
            else toast.message(message);
          }}
        >
          {syncing ? "جارٍ المزامنة…" : "مزامنة الآن"}
        </Button>
      </section>

      <section className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">قفل التطبيق</h2>
        {hasPin ? (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              if (hashPin(currentPin, license.deviceId) !== usePharmacy.getState().pinHash) {
                toast.error("الرقم السري غير صحيح");
                return;
              }
              if (!pin && !pinAgain) {
                setPin(null);
                toast.success("أُزيل القفل");
                return;
              }
              if (pin.length !== 4 || pin !== pinAgain) {
                toast.error("أدخل ٤ أرقام متطابقة");
                return;
              }
              setPin(hashPin(pin, license.deviceId));
              setPinValue("");
              setPinAgain("");
              setCurrentPin("");
              toast.success("تغيّر الرقم السري");
            }}
          >
            <TextField label="الحالي" dir="ltr" inputMode="numeric" maxLength={4} value={currentPin} onChange={(event) => setCurrentPin(event.target.value)} />
            <TextField label="جديد" dir="ltr" inputMode="numeric" maxLength={4} value={pin} onChange={(event) => setPinValue(event.target.value)} />
            <TextField label="تأكيد" dir="ltr" inputMode="numeric" maxLength={4} value={pinAgain} onChange={(event) => setPinAgain(event.target.value)} />
            <Button type="submit" variant="secondary">
              حفظ
            </Button>
            <Button type="button" onClick={onLock}>
              قفل الآن
            </Button>
          </form>
        ) : (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              if (pin.length !== 4 || pin !== pinAgain) {
                toast.error("أدخل ٤ أرقام متطابقة");
                return;
              }
              setPin(hashPin(pin, license.deviceId));
              setPinValue("");
              setPinAgain("");
              toast.success("تم تعيين الرقم السري");
            }}
          >
            <TextField label="٤ أرقام" dir="ltr" inputMode="numeric" maxLength={4} value={pin} onChange={(event) => setPinValue(event.target.value)} />
            <TextField label="تأكيد" dir="ltr" inputMode="numeric" maxLength={4} value={pinAgain} onChange={(event) => setPinAgain(event.target.value)} />
            <Button type="submit">حفظ القفل</Button>
          </form>
        )}
        <p className="text-xs text-faint">القفل محلي على هذا الجهاز. نسيانه يعني إعادة بيانات المتصفح، فاحتفظ به.</p>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-xs text-faint">البيانات تبقى على الجهاز. لا تُرفع إلا عند المزامنة، وبمفتاح الصيدلية فقط.</p>
        <button
          type="button"
          className="text-sm text-muted"
          onClick={() => {
            resetDemo();
            toast.success("عادت بيانات المثال");
          }}
        >
          استعادة بيانات المثال
        </button>
      </section>
    </div>
  );
}
