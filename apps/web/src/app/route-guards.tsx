import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AppShell } from "../components/layout/app-shell";
import { PermissionDeniedState } from "../components/state/state-panel";
import { useAuth } from "../features/auth/auth-context";
import { useSessionStore } from "../stores/session-store";

export function ProtectedLayout() {
  const { initializing, user } = useAuth();
  const location = useLocation();
  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4f7fa]">
        <div className="text-center">
          <div className="mx-auto size-8 animate-spin rounded-full border-2 border-[#c9d4df] border-t-[#2764d7]" />
          <p className="equipment-label mt-4 text-[#66748c]">
            Restoring workspace
          </p>
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <AppShell />;
}

export function PermissionRoute({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const permissions = useSessionStore((state) => state.user?.permissions ?? []);
  return permissions.includes(permission) ? (
    children
  ) : (
    <PermissionDeniedState />
  );
}
