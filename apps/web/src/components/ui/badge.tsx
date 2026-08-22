import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

const tones: Record<string, string> = {
  active: "border-[#a9cbd2] bg-[#edf6f7] text-[#356f7a]",
  online: "border-[#a9cbd2] bg-[#edf6f7] text-[#356f7a]",
  ready: "border-[#a9cbd2] bg-[#edf6f7] text-[#356f7a]",
  ended: "border-[#c7d5de] bg-[#f6f9fb] text-[#435d70]",
  invited: "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  unprovisioned: "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  pending: "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  scheduled: "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  processing: "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  "deletion pending": "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  "purge processing": "border-[#dac49f] bg-[#fbf6ed] text-[#765a2b]",
  suspended: "border-[#dababa] bg-[#fbf1f1] text-[#874343]",
  disabled: "border-[#dababa] bg-[#fbf1f1] text-[#874343]",
  failed: "border-[#dababa] bg-[#fbf1f1] text-[#874343]",
  offline: "border-[#dababa] bg-[#fbf1f1] text-[#874343]",
  "purge failed": "border-[#dababa] bg-[#fbf1f1] text-[#874343]",
};

export function Badge({
  children,
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  const value = String(children).toLowerCase();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-normal capitalize",
        tones[value] ?? "border-[#c7d5de] bg-white text-[#435d70]",
        className,
      )}
      {...props}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}
