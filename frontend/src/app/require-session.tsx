import { useEffect, useRef, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { FullPageSpinner } from "@/app/full-page-spinner";
import { useSession } from "@/app/services";
import type { Role } from "@/lib/api/types";

/**
 * Pages for people who are signed in, and for demo visitors. A demo that is still starting counts, so its pages open at
 * once with the stored records.
 */
export function RequireSession({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { status, user, ended } = useSession();
  const location = useLocation();
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (user) wasSignedIn.current = true;
  }, [user]);

  if (!user) {
    if (status === "restoring") return <FullPageSpinner />;
    // Signing out on purpose is not a reason to ask people to sign in again.
    if (ended === "signed-out" && wasSignedIn.current) return <Navigate to="/" replace />;
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (roles && !roles.includes(user.role)) return <Navigate to="/map" replace />;
  return <>{children}</>;
}
