import { MessageSquareText } from "lucide-react";

export function AgendaField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const blank = value.length > 0 && !value.trim();
  return (
    <fieldset>
      <legend className="flex items-center gap-2 text-[13px] font-medium text-[#28475e]">
        <MessageSquareText size={15} /> What needs attention?
      </legend>
      <p
        id="agenda-guidance"
        className="mt-1 text-[11px] leading-5 text-[#667987]"
      >
        Lead with the issue or decision. This agenda is shown first in the
        recipient's queue and cannot be changed after the call starts.
      </p>
      <textarea
        aria-label="Consultation agenda"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={500}
        rows={3}
        required
        aria-invalid={blank}
        aria-describedby="agenda-guidance agenda-validation agenda-count"
        placeholder="Example: Diagnose hydraulic pressure loss on press 4"
        className="mt-2 w-full resize-y rounded-md border border-[#c7d5de] bg-white px-3 py-2 text-[13px] leading-5 text-[#173b57] outline-none placeholder:text-[#8797a3] focus:border-[#3f7ca6] focus:ring-1 focus:ring-[#3f7ca6]"
      />
      <div className="mt-1 flex items-center justify-between gap-3 text-[10px]">
        <span
          id="agenda-validation"
          className={blank ? "text-[#874343]" : "text-[#667987]"}
        >
          {blank
            ? "Enter a meaningful agenda, not spaces."
            : "Required · plain text"}
        </span>
        <span id="agenda-count" className="tabular-nums text-[#667987]">
          {value.length}/500
        </span>
      </div>
    </fieldset>
  );
}
