import type { HTMLAttributes } from "react";
import { cn } from "../../lib/utils";

const tones: Record<string, string> = {
  active: "border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]",
  online: "border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]",
  ready: "border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]",
  ended: "border-[#c9d4df] bg-[#f4f7fa] text-[#44526b]",
  invited: "border-[#e5c897] bg-[#fff5e5] text-[#825513]",
  unprovisioned: "border-[#e5c897] bg-[#fff5e5] text-[#825513]",
  pending: "border-[#e5c897] bg-[#fff5e5] text-[#825513]",
  disabled: "border-[#d7b1b1] bg-[#fbeeee] text-[#8d3434]",
  failed: "border-[#d7b1b1] bg-[#fbeeee] text-[#8d3434]",
  offline: "border-[#c9d4df] bg-[#f4f7fa] text-[#44526b]",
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
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold capitalize",
        tones[value] ?? "border-[#c9d4df] bg-white text-[#44526b]",
        className,
      )}
      {...props}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}
