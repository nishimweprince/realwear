import { Check, Clock3, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { Badge } from "../components/ui/badge";
import type { PlatformTenant } from "./types";

export function TenantStatus({ tenant }: { tenant: PlatformTenant }) {
  const label = tenant.deletedAt
    ? tenant.purgeStatus === "failed"
      ? "Purge failed"
      : tenant.purgeStatus === "processing"
        ? "Purge processing"
        : "Deletion pending"
    : tenant.status;
  return <Badge>{label}</Badge>;
}

export function OrganizationLifecycleLine({
  tenant,
}: {
  tenant: PlatformTenant;
}) {
  const stages = [
    { label: "Provisioned", state: "done" },
    {
      label:
        tenant.status === "active" && !tenant.deletedAt
          ? "Active"
          : "Suspended",
      state: tenant.deletedAt ? "done" : "current",
    },
    {
      label: "Grace period",
      state: tenant.deletedAt
        ? tenant.purgeStatus === "scheduled"
          ? "current"
          : "done"
        : "future",
    },
    {
      label: "Purged",
      state:
        tenant.purgeStatus === "processing"
          ? "current"
          : tenant.purgeStatus === "failed"
            ? "failed"
            : "future",
    },
  ] as const;
  return (
    <ol
      className="grid gap-2 sm:grid-cols-4"
      aria-label="Organization lifecycle"
    >
      {stages.map((stage, index) => {
        const Icon =
          stage.state === "done"
            ? Check
            : stage.state === "current"
              ? Clock3
              : stage.state === "failed"
                ? TriangleAlert
                : X;
        return (
          <li
            key={stage.label}
            className="relative flex items-center gap-2 sm:block"
          >
            {index > 0 && (
              <span
                className="absolute right-1/2 top-3 hidden h-px w-full bg-[#d7e1e8] sm:block"
                aria-hidden
              />
            )}
            <span
              className={`relative z-10 grid size-7 place-items-center rounded-full border ${stage.state === "failed" ? "border-[#dababa] bg-[#fbf1f1] text-[#874343]" : stage.state === "future" ? "border-[#d7e1e8] bg-white text-[#8fa1ac]" : "border-[#a9cbd2] bg-[#edf6f7] text-[#356f7a]"}`}
            >
              <Icon
                size={14}
                className={
                  stage.state === "current" ? "motion-safe:animate-pulse" : ""
                }
              />
            </span>
            <span className="text-[12px] text-[#667987] sm:mt-2 sm:block">
              {stage.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function MetricCell({
  label,
  value,
  note,
}: {
  label: string;
  value: string | number;
  note?: string;
}) {
  return (
    <div className="bg-white p-4">
      <p className="equipment-label text-[#667987]">{label}</p>
      <p className="mt-2 text-2xl font-medium text-[#173b57]">{value}</p>
      {note && <p className="mt-1 text-[11px] text-[#667987]">{note}</p>}
    </div>
  );
}

export function MetricGrid({
  columns = 4,
  children,
}: {
  columns?: 4 | 5;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`grid gap-px overflow-hidden rounded-lg border border-[#d7e1e8] bg-[#d7e1e8] sm:grid-cols-2 ${columns === 5 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}
    >
      {children}
    </div>
  );
}

export function InlineBusy({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-[#667987]">
      <LoaderCircle size={15} className="animate-spin" />
      {label}
    </span>
  );
}
