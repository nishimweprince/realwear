import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** Secondary text shown after the label, e.g. a country calling code. */
  hint?: string;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = "Select an option",
  id,
  ariaLabel,
  invalid,
  disabled,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        className={cn(
          "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-[#b8c8d3] bg-white px-3 text-[13px] text-[#173b57] transition-colors hover:bg-[#eaf2f7] data-[placeholder]:text-[#7d8e9a] data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
          invalid && "border-[#a54b4b]",
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={15} className="shrink-0 text-[#667987]" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          data-ui="select-content"
          position="popper"
          sideOffset={5}
          className="z-[80] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-[#c7d5de] bg-white p-1 shadow-[0_12px_32px_rgba(23,59,87,.14)]"
        >
          <SelectPrimitive.Viewport className="max-h-72 overflow-y-auto">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className="relative flex cursor-pointer select-none items-center rounded px-8 py-2 text-[13px] text-[#173b57] outline-none data-[highlighted]:bg-[#eaf2f7] data-[state=checked]:text-[#2f6f99] data-[disabled]:pointer-events-none data-[disabled]:opacity-45"
              >
                <SelectPrimitive.ItemIndicator className="absolute left-2.5">
                  <Check size={14} />
                </SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>
                  {option.label}
                </SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
