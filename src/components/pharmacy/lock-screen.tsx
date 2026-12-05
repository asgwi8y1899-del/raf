import { useState } from "react";
import { Delete } from "lucide-react";
import { hashPin } from "@/lib/pharmacy/license";
import { usePharmacy } from "@/lib/pharmacy/store";
import { Mark } from "./ui";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"] as const;

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const deviceId = usePharmacy((state) => state.license.deviceId);
  const pinHash = usePharmacy((state) => state.pinHash);
  const pharmacyName = usePharmacy((state) => state.pharmacyName);
  const [digits, setDigits] = useState("");
  const [error, setError] = useState(false);

  const push = (key: string) => {
    if (key === "del") {
      setDigits((value) => value.slice(0, -1));
      setError(false);
      return;
    }
    if (!key || digits.length >= 4) return;
    const next = digits + key;
    setDigits(next);
    setError(false);
    if (next.length === 4) {
      if (pinHash && hashPin(next, deviceId) === pinHash) onUnlock();
      else {
        setError(true);
        window.setTimeout(() => setDigits(""), 220);
      }
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className={`panel w-full max-w-sm p-6 text-center ${error ? "shake" : ""}`}>
        <div className="mx-auto w-fit">
          <Mark className="size-12 rounded-xl" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold">رف</h1>
        <p className="mt-1 text-sm text-muted">{pharmacyName}</p>
        <p className="mt-6 text-sm">أدخل الرقم السري</p>
        <div className="mt-4 flex justify-center gap-3">
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`size-3 rounded-full ${index < digits.length ? "bg-primary" : "bg-line"}`}
            />
          ))}
        </div>
        <div className="mt-6 grid grid-cols-3 gap-2" dir="ltr">
          {KEYS.map((key) =>
            key === "" ? (
              <span key="gap" />
            ) : (
              <button
                key={key}
                type="button"
                className="press grid h-14 place-items-center rounded-lg bg-nav text-lg font-medium"
                onClick={() => push(key)}
              >
                {key === "del" ? <Delete className="size-5" /> : key}
              </button>
            ),
          )}
        </div>
      </div>
    </main>
  );
}
