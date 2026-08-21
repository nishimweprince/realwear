import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col justify-between gap-4 border-b border-[#d7e1e8] pb-4 sm:flex-row sm:items-end">
      <div>
        <p className="equipment-label text-[#667987]">{eyebrow}</p>
        <h1 className="mt-2 font-display text-[1.65rem] font-medium leading-none text-[#173b57] sm:text-[1.9rem]">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-5 text-[#667987]">
          {description}
        </p>
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}
