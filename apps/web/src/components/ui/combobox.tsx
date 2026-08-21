import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "../../lib/utils";
import type { SelectOption } from "./select";

export function Combobox({
  value,
  onValueChange,
  options,
  placeholder = "Select an option",
  searchPlaceholder = "Search options",
  emptyText = "No matching options",
  id,
  invalid,
  disabled,
  ariaLabel,
  triggerLabel,
  triggerClassName,
  contentClassName,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  id?: string;
  invalid?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  /** Replaces the selected option label in the trigger, for compact controls. */
  triggerLabel?: ReactNode;
  triggerClassName?: string;
  contentClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-[#b8c8d3] bg-white px-3 text-left text-[13px] text-[#173b57] disabled:bg-[#eaf2f7]",
            !selected && "text-[#7d8e9a]",
            invalid && "border-[#a54b4b]",
            triggerClassName,
          )}
        >
          <span className="truncate">
            {triggerLabel ?? selected?.label ?? placeholder}
          </span>
          <ChevronsUpDown size={15} className="shrink-0 text-[#667987]" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={5}
          className={cn(
            "z-[70] w-[var(--radix-popover-trigger-width)] rounded-md border border-[#c7d5de] bg-white p-1 shadow-[0_12px_32px_rgba(23,59,87,.14)]",
            contentClassName,
          )}
        >
          <Command>
            <div className="flex h-9 items-center gap-2 border-b border-[#d7e1e8] px-2">
              <Search size={14} className="text-[#667987]" />
              <Command.Input
                autoFocus
                placeholder={searchPlaceholder}
                className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#7d8e9a]"
              />
            </div>
            <Command.List className="max-h-60 overflow-y-auto py-1">
              <Command.Empty className="px-3 py-5 text-center text-[13px] text-[#667987]">
                {emptyText}
              </Command.Empty>
              {options.map((option) => (
                <Command.Item
                  key={option.value}
                  value={
                    option.label +
                    " " +
                    option.value +
                    (option.hint ? " " + option.hint : "")
                  }
                  onSelect={() => {
                    onValueChange(option.value);
                    setOpen(false);
                  }}
                  className="flex cursor-pointer select-none items-center gap-2 rounded px-2 py-2 text-[13px] text-[#173b57] outline-none data-[selected=true]:bg-[#eaf2f7]"
                >
                  <Check
                    size={14}
                    className={cn(
                      "shrink-0 text-[#3f7ca6]",
                      value === option.value ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="truncate">{option.label}</span>
                  {option.hint && (
                    <span className="ml-auto shrink-0 text-[#667987]">
                      {option.hint}
                    </span>
                  )}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
