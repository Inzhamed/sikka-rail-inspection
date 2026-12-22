import { ClipboardList, Info, List, LogOut, Map, ScanSearch, Settings, Users, type LucideIcon } from "lucide-react";
import { Link, NavLink } from "react-router";
import { preloadPage } from "@/app/pages";
import { useSession } from "@/app/services";
import { Nameplate } from "@/components/nameplate";
import { ThemeToggle } from "@/components/theme-toggle";
import { ui } from "@/content/ui";
import { isStaff } from "@/lib/defects";
import { cn } from "@/lib/utils";

/** Between a phone and a wide screen the sidebar is a column of icons. The words stay for screen readers. */
const LABEL = "md:max-xl:sr-only";
const ROW =
  "flex h-11 items-center gap-3 rounded px-3 hover:bg-accent md:max-xl:w-11 md:max-xl:justify-center md:max-xl:px-0 [&_svg]:size-5 [&_svg]:shrink-0";

type PagePath = Parameters<typeof preloadPage>[0];

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, isDemo, signOut } = useSession();

  const pages: { path: PagePath; label: string; icon: LucideIcon }[] = [
    { path: "/map", label: ui.nav.map, icon: Map },
    { path: "/inspect", label: ui.nav.inspect, icon: ScanSearch },
    { path: "/defects", label: ui.nav.defects, icon: List },
    { path: "/reports", label: ui.nav.reports, icon: ClipboardList },
  ];
  if (user?.role === "admin") pages.push({ path: "/users", label: ui.nav.users, icon: Users });
  if (isStaff(user?.role)) pages.push({ path: "/settings", label: ui.nav.settings, icon: Settings });

  return (
    <div className="flex h-full flex-col gap-4 p-3 md:max-xl:items-center">
      <Link to="/map" onClick={onNavigate} className="self-start md:max-xl:self-center">
        <Nameplate className="h-12 md:max-xl:h-8" />
      </Link>

      <nav aria-label={ui.nav.label} className="flex-1 space-y-1 overflow-y-auto">
        {pages.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            title={label}
            onClick={onNavigate}
            onPointerEnter={() => preloadPage(path)}
            onFocus={() => preloadPage(path)}
            className={({ isActive }) => cn(ROW, isActive && "bg-accent font-semibold")}
          >
            <Icon aria-hidden="true" />
            <span className={LABEL}>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="space-y-1 border-t pt-3">
        <Link to="/" title={ui.nav.about} onClick={onNavigate} className={ROW}>
          <Info aria-hidden="true" />
          <span className={LABEL}>{ui.nav.about}</span>
        </Link>
        <button
          type="button"
          title={isDemo ? ui.nav.leaveDemo : ui.nav.signOut}
          onClick={signOut}
          className={cn(ROW, "w-full")}
        >
          <LogOut aria-hidden="true" />
          <span className={LABEL}>{isDemo ? ui.nav.leaveDemo : ui.nav.signOut}</span>
        </button>
        <div className="flex items-center justify-between gap-2 pl-3 md:max-xl:pl-0">
          <div className={cn("min-w-0 text-sm", LABEL)}>
            <div className="truncate font-semibold">{user?.name}</div>
            {!isDemo && user && <div className="text-muted-foreground">{ui.users.roles[user.role]}</div>}
          </div>
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}
