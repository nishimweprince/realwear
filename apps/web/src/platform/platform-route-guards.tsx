import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { PermissionDeniedState } from "../components/state/state-panel";
import { PlatformShell } from "./platform-shell";
import { usePlatformAuth } from "./auth/platform-auth-context";
import { usePlatformSessionStore } from "../stores/platform-session-store";

export function PlatformProtectedLayout() {
  const { initializing, user } = usePlatformAuth();
  const location = useLocation();
  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f7f5f2]">
        <div className="text-center">
          <div className="mx-auto size-8 animate-spin rounded-full border-2 border-[#dccfc3] border-t-[#9a6738]" />
          <p className="equipment-label mt-4 text-[#73675d]">
            Restoring operator session
          </p>
        </div>
      </div>
    );
  }
  if (!user) {
    return (
      <Navigate
        to="/platform/login"
        replace
        state={{ from: location.pathname }}
      />
    );
  }
  return <PlatformShell />;
}

export function PlatformPermissionRoute({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const permissions = usePlatformSessionStore(
    (state) => state.user?.permissions ?? [],
  );
  return permissions.includes(permission) ? (
    children
  ) : (
    <PermissionDeniedState />
  );
}
