import * as Popover from "@radix-ui/react-popover";
import { format, isValid, parseISO } from "date-fns";
import { CalendarDays, X } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import {
  DayFlag,
  DayPicker,
  SelectionState,
  UI,
  type DropdownProps,
} from "react-day-picker";
import { Select } from "./select";

function parseDate(value: string) {
  if (!value) return undefined;
  const date = parseISO(value);
  return isValid(date) ? date : undefined;
}

function CalendarDropdown({
  options = [],
  value,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: DropdownProps) {
  return (
    <Select
      value={String(value)}
      onValueChange={(next) => {
        onChange?.({
          target: { value: next },
        } as ChangeEvent<HTMLSelectElement>);
      }}
      options={options.map((option) => ({
        value: String(option.value),
        label: option.label,
        disabled: option.disabled,
      }))}
      ariaLabel={ariaLabel}
      disabled={disabled}
      className={className}
    />
  );
}

export function DatePicker({
  value,
  onValueChange,
  placeholder = "Choose a date",
  ariaLabel,
  min,
  max,
}: {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  min?: string;
  max?: string;
}) {
  const selected = parseDate(value);
  const minDate = parseDate(min ?? "");
  const maxDate = parseDate(max ?? "");
  const [open, setOpen] = useState(false);
  const disabled =
    minDate && maxDate
      ? [{ before: minDate }, { after: maxDate }]
      : minDate
        ? { before: minDate }
        : maxDate
          ? { after: maxDate }
          : undefined;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="relative">
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={ariaLabel}
            className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-md border border-[#b8c8d3] bg-white px-3 pr-9 text-left text-[13px] text-[#173b57]"
          >
            <CalendarDays size={15} className="shrink-0 text-[#667987]" />
            <span className={selected ? "flex-1" : "flex-1 text-[#7d8e9a]"}>
              {selected ? format(selected, "MMM d, yyyy") : placeholder}
            </span>
          </button>
        </Popover.Trigger>
        {selected && (
          <button
            type="button"
            aria-label={"Clear " + (ariaLabel ?? "date")}
            onClick={() => onValueChange("")}
            className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded text-[#667987] hover:bg-[#eaf2f7] hover:text-[#173b57]"
          >
            <X size={13} />
          </button>
        )}
      </div>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={5}
          className="z-[80] rounded-md border border-[#c7d5de] bg-white p-3 shadow-[0_12px_32px_rgba(23,59,87,.14)]"
          onInteractOutside={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest('[data-ui="select-content"]')
            ) {
              event.preventDefault();
            }
          }}
        >
          <DayPicker
            mode="single"
            selected={selected}
            defaultMonth={selected}
            captionLayout="dropdown"
            navLayout="around"
            startMonth={minDate}
            endMonth={maxDate}
            disabled={disabled}
            formatters={{
              formatMonthDropdown: (month) => format(month, "MMM"),
            }}
            components={{ Dropdown: CalendarDropdown }}
            onSelect={(date) => {
              onValueChange(date ? format(date, "yyyy-MM-dd") : "");
              setOpen(false);
            }}
            classNames={{
              [UI.Root]: "text-[13px] text-[#173b57]",
              [UI.Months]: "relative",
              [UI.Month]: "relative space-y-2",
              [UI.MonthCaption]: "flex h-8 items-center justify-center px-9",
              [UI.Dropdowns]: "flex items-center justify-center gap-1.5",
              [UI.MonthsDropdown]: "h-8 w-[4.5rem] px-2",
              [UI.YearsDropdown]: "h-8 w-[4.75rem] px-2",
              [UI.Nav]: "absolute inset-x-0 top-0 flex justify-between",
              [UI.PreviousMonthButton]:
                "absolute left-0 top-0 grid size-8 cursor-pointer place-items-center rounded-md border border-[#d7e1e8] hover:bg-[#eaf2f7] aria-disabled:pointer-events-none aria-disabled:opacity-35",
              [UI.NextMonthButton]:
                "absolute right-0 top-0 grid size-8 cursor-pointer place-items-center rounded-md border border-[#d7e1e8] hover:bg-[#eaf2f7] aria-disabled:pointer-events-none aria-disabled:opacity-35",
              [UI.Chevron]: "size-3.5 fill-[#667987]",
              [UI.MonthGrid]: "border-collapse",
              [UI.Weekdays]: "text-[#667987]",
              [UI.Weekday]:
                "size-9 text-center text-[11px] font-normal uppercase",
              [UI.Week]: "mt-1",
              [UI.Day]: "size-9 p-0 text-center",
              [UI.DayButton]:
                "grid size-9 cursor-pointer place-items-center rounded-md hover:bg-[#eaf2f7]",
              [DayFlag.today]: "text-[#2f6f99]",
              [DayFlag.outside]: "text-[#9aabb6]",
              [DayFlag.disabled]: "pointer-events-none opacity-35",
              [SelectionState.selected]:
                "rounded-md bg-[#3f7ca6] text-white hover:bg-[#346b92]",
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
