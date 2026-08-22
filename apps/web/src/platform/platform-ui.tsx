import { Check, Clock3, LoaderCircle, TriangleAlert, X } from "lucide-react";
import type { PlatformTenant } from "./types";

export function TenantStatus({ tenant }: { tenant: PlatformTenant }) {
  const label = tenant.deletedAt
    ? tenant.purgeStatus === "failed"
      ? "Purge failed"
      : tenant.purgeStatus === "processing"
        ? "Purge processing"
        : "Deletion pending"
    : tenant.status;
  const danger = tenant.purgeStatus === "failed";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] capitalize ${
        danger
          ? "border-[#d9b2aa] bg-[#fbf0ee] text-[#8e433b]"
          : tenant.deletedAt || tenant.status === "suspended"
            ? "border-[#d9c4a7] bg-[#fcf5eb] text-[#795b31]"
            : "border-[#afd0ca] bg-[#eef7f5] text-[#356e66]"
      }`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </span>
  );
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
                className="absolute right-1/2 top-3 hidden h-px w-full bg-[#dfd7d0] sm:block"
                aria-hidden
              />
            )}
            <span
              className={`relative z-10 grid size-7 place-items-center rounded-full border ${stage.state === "failed" ? "border-[#a54b4b] bg-[#fbf0ee] text-[#a54b4b]" : stage.state === "future" ? "border-[#d7cec6] bg-white text-[#9a8e84]" : "border-[#b98457] bg-[#fff8f2] text-[#8b5b32]"}`}
            >
              <Icon
                size={14}
                className={
                  stage.state === "current" ? "motion-safe:animate-pulse" : ""
                }
              />
            </span>
            <span className="text-[12px] text-[#5f544b] sm:mt-2 sm:block">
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
    <div className="border-l-2 border-[#c1844c] pl-3">
      <p className="equipment-label text-[#73675d]">{label}</p>
      <p className="mt-2 text-2xl font-medium text-[#2f2924]">{value}</p>
      {note && <p className="mt-1 text-[11px] text-[#85786e]">{note}</p>}
    </div>
  );
}

export function InlineBusy({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-[#73675d]">
      <LoaderCircle size={15} className="animate-spin" />
      {label}
    </span>
  );
}
