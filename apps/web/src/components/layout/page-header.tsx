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
    <header className="flex flex-col justify-between gap-4 border-b border-[#d9e0e8] pb-5 sm:flex-row sm:items-end">
      <div>
        <p className="equipment-label text-[#66748c]">{eyebrow}</p>
        <h1 className="mt-2 font-display text-[2rem] font-semibold leading-none tracking-[.01em] text-[#14213d] sm:text-[2.35rem]">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66748c]">
          {description}
        </p>
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </header>
  );
}
