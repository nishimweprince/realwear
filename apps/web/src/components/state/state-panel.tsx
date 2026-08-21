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
      <div className="h-10 animate-pulse rounded bg-[#eaf2f7]" />
      <div className="h-10 animate-pulse rounded bg-[#eaf2f7]" />
      <div className="h-10 animate-pulse rounded bg-[#eaf2f7]" />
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
        <Inbox className="mx-auto text-[#667987]" aria-hidden />
        <h3 className="mt-3 text-lg font-medium">{title}</h3>
        <p className="mt-1 text-[13px] text-[#667987]">{description}</p>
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
        <AlertTriangle className="mx-auto text-[#a54b4b]" aria-hidden />
        <h3 className="mt-3 text-lg font-medium">{title}</h3>
        <p className="mt-1 text-[13px] text-[#667987]">{description}</p>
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
        <LockKeyhole className="mx-auto text-[#667987]" aria-hidden />
        <h3 className="mt-3 text-lg font-medium">
          This area needs another permission
        </h3>
        <p className="mt-1 text-[13px] text-[#667987]">
          Ask an organization administrator to update your role if you need
          access.
        </p>
      </div>
    </div>
  );
}

export function StatePanel({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-md border border-[#d7e1e8] bg-[#f9fbfc] p-5 text-center">
      <h2 className="text-base font-medium text-[#173b57]">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-[13px] text-[#667987]">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
