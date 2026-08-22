import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AppShell } from "../components/layout/app-shell";
import { PermissionDeniedState } from "../components/state/state-panel";
import { useAuth } from "../features/auth/auth-context";
import { ActiveConsultationProvider } from "../features/calls/active-consultation-provider";
import { useSessionStore } from "../stores/session-store";

export function ProtectedLayout() {
  const { initializing, user } = useAuth();
  const location = useLocation();
  if (initializing) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f6f9fb]">
        <div className="text-center">
          <div className="mx-auto size-8 animate-spin rounded-full border-2 border-[#c7d5de] border-t-[#3f7ca6]" />
          <p className="equipment-label mt-4 text-[#667987]">
            Restoring workspace
          </p>
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return (
    <ActiveConsultationProvider>
      <AppShell />
    </ActiveConsultationProvider>
  );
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
