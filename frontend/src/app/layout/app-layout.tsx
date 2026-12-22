import { Menu } from "lucide-react";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { toast } from "sonner";
import { ErrorBoundary } from "@/app/error-boundary";
import { AlertsPanel } from "@/app/layout/alerts-panel";
import { TitleSlot } from "@/app/layout/shell-context";
import { Sidebar } from "@/app/layout/sidebar";
import { StatusLine } from "@/app/layout/status-line";
import { PHONE, useMediaQuery } from "@/app/layout/use-media-query";
import { useSession } from "@/app/services";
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
  const isPhone = useMediaQuery(PHONE);

  // Made before the first render of a page, so its title goes straight to the bar and can take focus there.
  const [titleSlot] = useState(() => document.createElement("div"));
  const titlePlace = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    titleSlot.className = "min-w-0";
    titlePlace.current?.append(titleSlot);
  }, [titleSlot]);

  return (
    <TitleSlot.Provider value={titleSlot}>
      <div className="min-h-dvh md:flex">
        <aside className="sticky top-0 hidden h-dvh w-[4.25rem] shrink-0 border-r bg-card md:block xl:w-56 print:hidden">
          <Sidebar />
        </aside>

        <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-2 md:gap-6 md:px-6 print:hidden">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label={ui.nav.openMenu}
            >
              <Menu aria-hidden="true" />
            </Button>
            <div ref={titlePlace} className="min-w-0 max-md:flex-1" />
            {!isPhone && <StatusLine className="flex-1" />}
            <div className="ml-auto">
              <AlertsPanel />
            </div>
          </header>
          {isPhone && (
            <section aria-label={ui.server.label} className="print:hidden">
              <StatusLine className="min-h-9 border-b px-4" />
            </section>
          )}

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
          <SheetContent side="left" className="w-64 p-0 duration-200 md:hidden" aria-describedby={undefined}>
            <SheetTitle className="sr-only">{ui.nav.label}</SheetTitle>
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="print:hidden">
          {/* Away from what was just used: the filters on a wide screen, the drawer on a phone. */}
          <Toaster position={isPhone ? "top-center" : "bottom-center"} />
        </div>
        {/* After the Toaster: a toast sent before it listens is lost. */}
        <RenewalToast />
      </div>
    </TitleSlot.Provider>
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
