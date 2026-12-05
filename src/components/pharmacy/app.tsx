import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { usePharmacy } from "@/lib/pharmacy/store";
import { LockScreen } from "./lock-screen";
import { Shell } from "./shell";

export function PharmacyApp() {
  const pinHash = usePharmacy((state) => state.pinHash);
  const [locked, setLocked] = useState(Boolean(pinHash));

  useEffect(() => {
    if (!pinHash) setLocked(false);
  }, [pinHash]);

  useEffect(() => {
    const kick = () => {
      void import("@/lib/pharmacy/sync-client").then((mod) => mod.scheduleSync());
    };
    const onClock = () => {
      if (document.visibilityState === "hidden") return;
      void import("@/lib/pharmacy/clock-persist").then((mod) => mod.refreshClock());
    };
    window.addEventListener("online", kick);
    document.addEventListener("visibilitychange", onClock);
    return () => {
      window.removeEventListener("online", kick);
      document.removeEventListener("visibilitychange", onClock);
    };
  }, []);

  return (
    <>
      {pinHash && locked ? <LockScreen onUnlock={() => setLocked(false)} /> : <Shell onLock={() => setLocked(true)} />}
      <Toaster
        position="top-center"
        dir="rtl"
        toastOptions={{
          style: {
            background: "var(--color-surface)",
            color: "var(--color-ink)",
            border: "1px solid var(--color-line)",
            fontFamily: "inherit",
          },
        }}
      />
    </>
  );
}
