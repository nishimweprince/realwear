import type { ReactNode } from "react";
import { useSessionStore } from "../../stores/session-store";

const NO_PERMISSIONS: string[] = [];

export function Can({
  permission,
  children,
  fallback = null,
}: {
  permission: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const permissions = useSessionStore(
    (state) => state.user?.permissions ?? NO_PERMISSIONS,
  );
  return permissions.includes(permission) ? children : fallback;
}
