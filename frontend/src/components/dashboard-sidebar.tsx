import { FileText, History, Info, LayoutDashboard, LogOut, ScanSearch, Settings, Shield, User, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BrandMark, BrandName } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/use-auth";
import { capitalize, isStaff } from "@/lib/defects";
import { cn } from "@/lib/utils";

interface DashboardSidebarProps {
  isMobile?: boolean;
  onClose?: () => void;
}

export function DashboardSidebar({ isMobile, onClose }: DashboardSidebarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const items = [
    { label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
    { label: "Detect defects", icon: ScanSearch, path: "/detect" },
    { label: "Defect history", icon: History, path: "/history" },
    { label: "Reports", icon: FileText, path: "/reports" },
    ...(user?.role === "admin" ? [{ label: "Admin panel", icon: Shield, path: "/admin" }] : []),
    ...(isStaff(user?.role) ? [{ label: "Settings", icon: Settings, path: "/settings" }] : []),
  ];

  const handleLogout = () => {
    logout();
    navigate(user?.role === "demo" ? "/" : "/login");
  };

  return (
    <div className="flex h-full w-64 flex-col bg-sidebar">
      <div className="flex items-center justify-between p-4">
        <Link to="/dashboard" className="flex items-center gap-2" onClick={onClose}>
          <BrandMark />
          <BrandName />
        </Link>
        {isMobile && (
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label="Close menu">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-auto px-2 pt-2">
        {items.map(({ label, icon: Icon, path }) => (
          <Button
            key={path}
            variant="ghost"
            className={cn(
              "w-full justify-start font-normal",
              pathname === path && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
            )}
            asChild
          >
            <Link to={path} onClick={onClose}>
              <Icon className="mr-3 h-4 w-4" />
              {label}
            </Link>
          </Button>
        ))}
        <Separator className="my-3" />
        <Button variant="ghost" className="w-full justify-start font-normal text-muted-foreground" asChild>
          <Link to="/" onClick={onClose}>
            <Info className="mr-3 h-4 w-4" />
            About the project
          </Link>
        </Button>
      </nav>

      <div className="space-y-3 p-3">
        <div className="flex items-center gap-2 rounded-md bg-card p-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
            <User className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{user?.name}</div>
            <div className="text-xs text-muted-foreground">{user ? capitalize(user.role) : ""}</div>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <ThemeToggle />
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={handleLogout}
          >
            <LogOut className="mr-2 h-4 w-4" />
            {user?.role === "demo" ? "Leave demo" : "Log out"}
          </Button>
        </div>
      </div>
    </div>
  );
}
