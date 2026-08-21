import * as Popover from "@radix-ui/react-popover";
import { format, isValid, parseISO } from "date-fns";
import { CalendarDays, X } from "lucide-react";
import { useState } from "react";
import { DayFlag, DayPicker, SelectionState, UI } from "react-day-picker";

function parseDate(value: string) {
  if (!value) return undefined;
  const date = parseISO(value);
  return isValid(date) ? date : undefined;
}

export function DatePicker({
  value,
  onValueChange,
  placeholder = "Choose a date",
  ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const selected = parseDate(value);
  const [open, setOpen] = useState(false);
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
          className="z-[70] rounded-md border border-[#c7d5de] bg-white p-3 shadow-[0_12px_32px_rgba(23,59,87,.14)]"
        >
          <DayPicker
            mode="single"
            selected={selected}
            defaultMonth={selected}
            onSelect={(date) => {
              onValueChange(date ? format(date, "yyyy-MM-dd") : "");
              setOpen(false);
            }}
            classNames={{
              [UI.Root]: "text-[13px] text-[#173b57]",
              [UI.Months]: "relative",
              [UI.Month]: "space-y-2",
              [UI.MonthCaption]: "flex h-8 items-center justify-center",
              [UI.CaptionLabel]: "font-medium",
              [UI.Nav]: "absolute inset-x-0 top-0 flex justify-between",
              [UI.PreviousMonthButton]:
                "grid size-8 cursor-pointer place-items-center rounded-md border border-[#d7e1e8] hover:bg-[#eaf2f7]",
              [UI.NextMonthButton]:
                "grid size-8 cursor-pointer place-items-center rounded-md border border-[#d7e1e8] hover:bg-[#eaf2f7]",
              [UI.Chevron]: "size-4 fill-[#667987]",
              [UI.MonthGrid]: "border-collapse",
              [UI.Weekdays]: "text-[#667987]",
              [UI.Weekday]:
                "size-9 text-center text-[10px] font-normal uppercase",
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
