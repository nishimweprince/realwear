/**
 * Shared styles for form controls. Kept in a component-free module so the
 * phone field can match the fields it sits beside without importing the form
 * layer, which imports the controls back.
 */
export const controlClass =
  "min-h-9 w-full rounded-md border border-[#b8c8d3] bg-white px-3 text-[13px] text-[#173b57] shadow-none placeholder:text-[#7d8e9a] focus:border-[#3f7ca6] focus:outline-none disabled:bg-[#eaf2f7]";

export const labelClass = "text-[13px] font-normal text-[#28475e]";

export const helpClass = "mt-1 text-[11px] text-[#667987]";
