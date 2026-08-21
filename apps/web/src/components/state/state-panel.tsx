import { AlertTriangle, Inbox, LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../ui/button";

export function LoadingState({
  label = "Loading records",
}: {
  label?: string;
}) {
  return (
    <div className="space-y-2 p-4" aria-label={label} aria-busy="true">
      <div className="h-10 animate-pulse rounded bg-[#eaf0f5]" />
      <div className="h-10 animate-pulse rounded bg-[#eaf0f5]" />
      <div className="h-10 animate-pulse rounded bg-[#eaf0f5]" />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-h-56 place-items-center px-5 py-10 text-center">
      <div className="max-w-sm">
        <Inbox className="mx-auto text-[#66748c]" aria-hidden />
        <h3 className="mt-3 font-display text-xl font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-[#66748c]">{description}</p>
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

export function ErrorState({
  title = "This information did not load",
  description = "Check your connection, then try loading it again.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="grid min-h-56 place-items-center px-5 py-10 text-center">
      <div className="max-w-sm">
        <AlertTriangle className="mx-auto text-[#b23b3b]" aria-hidden />
        <h3 className="mt-3 font-display text-xl font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-[#66748c]">{description}</p>
        {onRetry && (
          <Button className="mt-4" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}

export function PermissionDeniedState() {
  return (
    <div className="grid min-h-56 place-items-center px-5 py-10 text-center">
      <div className="max-w-sm">
        <LockKeyhole className="mx-auto text-[#66748c]" aria-hidden />
        <h3 className="mt-3 font-display text-xl font-semibold">
          This area needs another permission
        </h3>
        <p className="mt-1 text-sm leading-6 text-[#66748c]">
          Ask an organization administrator to update your role if you need
          access.
        </p>
      </div>
    </div>
  );
}
