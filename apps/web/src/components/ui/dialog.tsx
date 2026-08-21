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
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[#173b57]/35 data-[state=open]:animate-in" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-[#c7d5de] bg-white shadow-[0_24px_80px_rgba(23,59,87,.14)]",
          className,
        )}
      >
        <header className="border-b border-[#d7e1e8] px-5 py-4 pr-14">
          <DialogPrimitive.Title className="font-display text-xl font-medium text-[#173b57]">
            {title}
          </DialogPrimitive.Title>
          {description && (
            <DialogPrimitive.Description className="mt-1 text-[13px] text-[#667987]">
              {description}
            </DialogPrimitive.Description>
          )}
        </header>
        <DialogPrimitive.Close
          className="absolute right-4 top-4 grid size-8 cursor-pointer place-items-center rounded-md text-[#667987] hover:bg-[#eaf2f7] hover:text-[#173b57]"
          aria-label="Close dialog"
        >
          <X size={18} />
        </DialogPrimitive.Close>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
