import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PharmacyApp } from "@/components/pharmacy/app";
import { hydratePharmacy } from "@/lib/pharmacy/store";
import { Mark } from "@/components/pharmacy/ui";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void hydratePharmacy().finally(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <main className="grid min-h-dvh place-items-center bg-paper text-ink">
        <div className="text-center">
          <div className="mx-auto w-fit">
            <Mark />
          </div>
          <p className="mt-4 text-2xl font-semibold">رف</p>
          <p className="mt-1 text-sm text-muted">فتح دفتر الصيدلية</p>
        </div>
      </main>
    );
  }

  return <PharmacyApp />;
}
