import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;

export function DialogContent({
  children,
  title,
  description,
  className,
}: {
  children: ReactNode;
  title: string;
  description?: string;
  className?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[#14213d]/45 data-[state=open]:animate-in" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-[#c9d4df] bg-white shadow-[0_24px_80px_rgba(20,33,61,.22)]",
          className,
        )}
      >
        <header className="border-b border-[#d9e0e8] px-5 py-4 pr-14">
          <DialogPrimitive.Title className="font-display text-2xl font-semibold tracking-[.01em] text-[#14213d]">
            {title}
          </DialogPrimitive.Title>
          {description && (
            <DialogPrimitive.Description className="mt-1 text-sm text-[#66748c]">
              {description}
            </DialogPrimitive.Description>
          )}
        </header>
        <DialogPrimitive.Close
          className="absolute right-4 top-4 grid size-9 place-items-center rounded-md text-[#66748c] hover:bg-[#eaf0f5] hover:text-[#14213d]"
          aria-label="Close dialog"
        >
          <X size={18} />
        </DialogPrimitive.Close>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
