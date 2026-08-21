import { Check, Circle, ShieldCheck } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";

export function AuthFlowShell({
  eyebrow,
  title,
  description,
  steps,
  activeStep,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  steps: string[];
  activeStep: number;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#f6f9fb] px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-[880px]">
        <Link className="inline-flex items-center gap-2.5" to="/login">
          <span className="grid size-8 place-items-center rounded-md border border-[#9eb8c8] bg-white text-base font-medium text-[#173b57]">
            VC
          </span>
          <span>
            <span className="block text-lg font-medium text-[#173b57]">
              FIELDLINE
            </span>
            <span className="equipment-label mt-1 block text-[#667987]">
              Consultation control plane
            </span>
          </span>
        </Link>
        <div className="mt-6 grid overflow-hidden rounded-lg border border-[#d7e1e8] bg-white shadow-[0_14px_42px_rgba(23,59,87,.08)] md:grid-cols-[240px_1fr]">
          <aside className="border-b border-[#d7e1e8] bg-[#173b57] p-6 text-white md:border-b-0 md:border-r">
            <ShieldCheck size={24} className="text-[#83b6c3]" aria-hidden />
            <p className="equipment-label mt-5 text-[#a9c1cf]">
              Security sequence
            </p>
            <ol className="mt-5 space-y-5">
              {steps.map((step, index) => (
                <li
                  key={step}
                  className="rail-node flex gap-3"
                  style={{ "--rail-index": index } as CSSProperties}
                >
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-[#6f91a6] text-[#a9c1cf]">
                    {index < activeStep ? (
                      <Check size={12} />
                    ) : (
                      <Circle
                        size={8}
                        fill={index === activeStep ? "currentColor" : "none"}
                      />
                    )}
                  </span>
                  <span
                    className={
                      index <= activeStep
                        ? "text-[13px] text-white"
                        : "text-[13px] text-[#a9c1cf]"
                    }
                  >
                    {step}
                  </span>
                </li>
              ))}
            </ol>
          </aside>
          <section className="p-6 sm:p-8">
            <p className="equipment-label text-[#667987]">{eyebrow}</p>
            <h1 className="mt-3 text-[1.65rem] font-medium text-[#173b57]">
              {title}
            </h1>
            <p className="mt-2 max-w-xl text-[13px] leading-5 text-[#667987]">
              {description}
            </p>
            <div className="mt-7">{children}</div>
          </section>
        </div>
      </div>
    </main>
  );
}
