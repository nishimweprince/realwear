import type { ReactNode } from "react";
import { useSessionStore } from "../../stores/session-store";

export function Can({
  permission,
  children,
  fallback = null,
}: {
  permission: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const permissions = useSessionStore((state) => state.user?.permissions ?? []);
  return permissions.includes(permission) ? children : fallback;
}
