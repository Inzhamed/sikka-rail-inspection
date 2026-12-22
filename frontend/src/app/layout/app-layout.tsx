import { Menu } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { toast } from "sonner";
import { ErrorBoundary } from "@/app/error-boundary";
import { AlertsPanel } from "@/app/layout/alerts-panel";
import { Sidebar } from "@/app/layout/sidebar";
import { useSession } from "@/app/services";
import { useMeta } from "@/app/use-meta";
import { ServerNotice } from "@/components/server-notice";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { ui } from "@/content/ui";

/**
 * The frame around every page behind the sign-in. It stays mounted while pages change, so the menu, the alerts and
 * the scroll position of the sidebar survive. The page itself scrolls, not a box inside it.
 */
export default function AppLayout() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-dvh w-[4.25rem] shrink-0 border-r bg-card md:block xl:w-56">
        <Sidebar />
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-2 md:px-4 print:hidden">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMenuOpen(true)}
            aria-label={ui.nav.openMenu}
          >
            <Menu aria-hidden="true" />
          </Button>
          <div className="min-w-0 flex-1">
            <DemoNote />
          </div>
          <AlertsPanel />
        </header>

        <ServerNotice className="border-b border-b-border" />

        <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col">
          <ErrorBoundary resetKey={pathname}>
            <Suspense
              fallback={
                <p role="status" className="p-4 text-muted-foreground md:p-6">
                  {ui.common.loading}
                </p>
              }
            >
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-64 p-0 md:hidden" aria-describedby={undefined}>
          <SheetTitle className="sr-only">{ui.nav.label}</SheetTitle>
          <Sidebar onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
      <Toaster />
      {/* After the Toaster: a toast sent before it listens is lost. */}
      <RenewalToast />
    </div>
  );
}

/** One line on every screen size: what is real here and what happens to the visitor's own data. */
function DemoNote() {
  const { isDemo } = useSession();
  const { demoTtlHours } = useMeta();
  if (!isDemo) return null;
  return (
    <p className="truncate text-sm text-muted-foreground">
      <span className="lg:hidden">{ui.demo.noticeShort}</span>
      <span className="hidden lg:inline">{ui.demo.notice(demoTtlHours)}</span>
    </p>
  );
}

/** Can happen while this layout is still loading, so the session remembers it until it has been said. */
function RenewalToast() {
  const { demoRenewed, acknowledgeRenewal } = useSession();
  useEffect(() => {
    if (!demoRenewed) return;
    toast(ui.demo.renewed);
    acknowledgeRenewal();
  }, [demoRenewed, acknowledgeRenewal]);
  return null;
}
