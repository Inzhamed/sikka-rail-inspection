import { ReactNode, useState } from "react";
import { FlaskConical, Menu } from "lucide-react";
import { AlertsPanel } from "@/components/alerts-panel";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useMeta } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";

interface DashboardLayoutProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function DashboardLayout({ title, description, actions, children }: DashboardLayoutProps) {
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user } = useAuth();
  const { data: meta } = useMeta();

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      {!isMobile && (
        <aside className="h-full border-r">
          <DashboardSidebar />
        </aside>
      )}
      <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4">
          {isMobile && (
            <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </Button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold leading-tight">{title}</h1>
            {description && !isMobile && <p className="truncate text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions}
          <AlertsPanel />
        </header>
        {user?.role === "demo" && (
          <div className="flex shrink-0 items-center gap-2 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <FlaskConical className="h-4 w-4 shrink-0" />
            <span>
              Demo mode: the map shows sample inspection data. You can run the AI on your own photos; defects you save
              are visible to other visitors and removed after {meta?.demoTtlHours ?? 24} hours.
            </span>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </main>

      {isMobile && (
        <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <SheetContent className="w-64 p-0" side="left">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <DashboardSidebar isMobile onClose={() => setSidebarOpen(false)} />
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
