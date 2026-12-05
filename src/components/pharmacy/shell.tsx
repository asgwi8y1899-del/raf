import * as Popover from "@radix-ui/react-popover";
import {
  Bell,
  CalendarClock,
  ChartColumn,
  Check,
  ChevronLeft,
  Package,
  ScanBarcode,
  Settings,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import { initials } from "@/lib/pharmacy/format";
import { licenseHeadline } from "@/lib/pharmacy/license";
import { shelfAlerts } from "@/lib/pharmacy/stats";
import { usePharmacy } from "@/lib/pharmacy/store";
import type { ViewId } from "@/lib/pharmacy/types";
import { cn } from "@/lib/utils";
import { DebtView } from "./debt-view";
import { ExpiryView } from "./expiry-view";
import { LicenseView } from "./license-view";
import { ReportView } from "./report-view";
import { SaleView } from "./sale-view";
import { StockView } from "./stock-view";
import { Mark } from "./ui";

const NAV: { id: ViewId; label: string; icon: typeof ScanBarcode }[] = [
  { id: "sale", label: "البيع", icon: ScanBarcode },
  { id: "stock", label: "المخزن", icon: Package },
  { id: "expiry", label: "الصلاحية", icon: CalendarClock },
  { id: "debt", label: "الدين", icon: Wallet },
  { id: "report", label: "التقرير", icon: ChartColumn },
];

const TITLES: Record<ViewId, string> = {
  sale: "البيع",
  stock: "المخزن",
  expiry: "الصلاحية",
  debt: "الدين",
  report: "التقرير",
  license: "الاشتراك",
};

export function Shell({ onLock }: { onLock: () => void }) {
  const view = usePharmacy((state) => state.view);
  const setView = usePharmacy((state) => state.setView);
  const license = usePharmacy((state) => state.license);
  const pharmacyName = usePharmacy((state) => state.pharmacyName);
  const pharmacistName = usePharmacy((state) => state.pharmacistName);
  const medicines = usePharmacy((state) => state.medicines);
  const pinHash = usePharmacy((state) => state.pinHash);
  const cartCount = usePharmacy((state) => state.cart.reduce((sum, line) => sum + line.qty, 0));
  const trustedAt = usePharmacy((state) => state.trustedAt);
  const headline = licenseHeadline(license, new Date(trustedAt || Date.now()));
  const alerts = shelfAlerts(medicines);
  const danger = alerts.some((alert) => alert.tone === "danger");

  return (
    <div className="min-h-dvh bg-paper text-ink md:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-e border-line bg-surface md:flex">
        <button type="button" className="flex items-center gap-3 px-4 py-5 text-start" onClick={() => setView("sale")}>
          <Mark />
          <span>
            <span className="block text-base font-semibold leading-tight">رف</span>
            <span className="block text-xs text-muted">دفتر الصيدلية</span>
          </span>
        </button>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {NAV.map((item) => (
            <NavButton key={item.id} item={item} active={view === item.id} alert={item.id === "expiry" && danger} onClick={() => setView(item.id)} />
          ))}
        </nav>
        <TrialCard title={headline.title} subtitle={headline.subtitle} progress={headline.progress} onClick={() => setView("license")} />
        <button type="button" className="flex items-center gap-3 border-t border-line px-4 py-4 text-start" onClick={() => setView("license")}>
          <span className="grid size-10 place-items-center rounded-full bg-nav text-sm font-medium">{initials(pharmacistName)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{pharmacistName}</span>
            <span className="block truncate text-xs text-muted">{pharmacyName}</span>
          </span>
          <ChevronLeft className="size-4 text-faint" />
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3 md:px-8">
          <h1 className="text-xl font-semibold">{TITLES[view]}</h1>
          <div className="flex items-center gap-1">
            <p className="hidden items-center gap-1 text-sm text-muted sm:flex">
              <Check className="size-4 text-primary" />
              محفوظ على الجهاز
            </p>
            <AlertBell alerts={alerts} onOpen={(next) => setView(next)} />
            <button type="button" className="press grid size-11 place-items-center rounded-sm text-muted hover:bg-nav md:hidden" aria-label="الاشتراك" onClick={() => setView("license")}>
              <Settings className="size-5" />
            </button>
          </div>
        </header>
        <div className={cn("flex-1 px-4 py-4 md:px-8 md:py-6", view === "sale" && cartCount > 0 ? "pb-40 md:pb-8" : "pb-24 md:pb-8")}>
          {view === "sale" && <SaleView />}
          {view === "stock" && <StockView />}
          {view === "expiry" && <ExpiryView />}
          {view === "debt" && <DebtView />}
          {view === "report" && <ReportView />}
          {view === "license" && <LicenseView onLock={onLock} hasPin={Boolean(pinHash)} />}
        </div>
      </div>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface md:hidden">
        <div className="grid grid-cols-5">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cn("flex flex-col items-center gap-1 py-2 text-xs", active ? "text-primary" : "text-muted")}
                onClick={() => setView(item.id)}
              >
                <Icon className="size-5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function NavButton({
  item,
  active,
  alert,
  onClick,
}: {
  item: (typeof NAV)[number];
  active: boolean;
  alert?: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium",
        active ? "bg-nav text-ink" : "text-muted hover:bg-paper",
      )}
    >
      <Icon className="size-5" />
      <span className="flex-1 text-start">{item.label}</span>
      {alert ? <span className="size-2 rounded-full bg-danger" /> : null}
    </button>
  );
}

function TrialCard({
  title,
  subtitle,
  progress,
  onClick,
}: {
  title: string;
  subtitle: string;
  progress: number;
  onClick: () => void;
}) {
  return (
    <div className="m-3 rounded-xl bg-primary-soft p-4">
      <p className="text-sm font-semibold text-primary">{title}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">{subtitle}</p>
      <button type="button" className="press mt-3 h-10 w-full rounded-sm bg-surface text-sm font-medium" onClick={onClick}>
        الاشتراك
      </button>
    </div>
  );
}

function AlertBell({
  alerts,
  onOpen,
}: {
  alerts: { id: string; tone: "danger" | "warn"; title: string; detail: string; view: "stock" | "expiry" }[];
  onOpen: (view: "stock" | "expiry") => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className="press relative grid size-11 place-items-center rounded-sm text-muted hover:bg-nav" aria-label="التنبيهات">
        <Bell className="size-5" />
        {alerts.length > 0 ? (
          <span className="absolute top-2 left-2 size-2 rounded-full bg-danger" />
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={8} className="panel z-40 w-72 p-2">
          <p className="px-2 py-2 text-sm font-medium">تنبيهات المخزن</p>
          {alerts.length === 0 ? (
            <p className="px-2 py-4 text-sm text-muted">لا تنبيهات الآن.</p>
          ) : (
            <ul className="max-h-80 overflow-auto">
              {alerts.slice(0, 8).map((alert) => (
                <li key={alert.id}>
                  <Popover.Close asChild>
                    <button type="button" className="flex w-full flex-col rounded-lg px-2 py-2 text-start hover:bg-paper" onClick={() => onOpen(alert.view)}>
                      <span className="text-sm font-medium">{alert.title}</span>
                      <span className={cn("text-xs", alert.tone === "danger" ? "text-danger" : "text-warn")}>{alert.detail}</span>
                    </button>
                  </Popover.Close>
                </li>
              ))}
            </ul>
          )}
          {alerts.length > 8 ? <p className="px-2 py-2 text-xs text-muted">و{alerts.length - 8} تنبيهات أخرى</p> : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function PageIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
      </div>
      {children}
    </div>
  );
}
