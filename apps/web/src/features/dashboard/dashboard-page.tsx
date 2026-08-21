import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  CircleDashed,
  RadioTower,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { api } from "../../api/client";
import type { AuditLog, PageResponse, Readiness } from "../../api/types";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { cn, formatDate } from "../../lib/utils";

export function DashboardPage() {
  const readiness = useQuery({
    queryKey: ["readiness"],
    queryFn: async () =>
      (await api.get<Readiness>("/organizations/current/readiness")).data,
  });
  const audit = useQuery({
    queryKey: ["audit", "dashboard"],
    queryFn: async () =>
      (
        await api.get<PageResponse<AuditLog>>("/audit", {
          params: { page: 1, pageSize: 6, sort: "createdAt:desc" },
        })
      ).data,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Readiness overview"
        title="Consultation setup"
        description="Follow the operational sequence from organization settings through registered field devices."
      />

      <section
        className="panel overflow-hidden"
        aria-labelledby="readiness-title"
      >
        <div className="panel-label">Organization readiness</div>
        <div className="px-4 pb-5 pt-4 sm:px-6 sm:pb-6">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2
                id="readiness-title"
                className="font-display text-2xl font-semibold"
              >
                Route to ready
              </h2>
              <p className="mt-1 text-sm text-[#66748c]">
                Every stage uses current organization data.
              </p>
            </div>
            {readiness.data && (
              <div
                className={cn(
                  "equipment-label flex items-center gap-2 rounded-full border px-3 py-2",
                  readiness.data.ready
                    ? "border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]"
                    : "border-[#e5c897] bg-[#fff5e5] text-[#825513]",
                )}
              >
                {readiness.data.ready ? (
                  <Check size={14} />
                ) : (
                  <CircleDashed size={14} />
                )}
                {readiness.data.ready ? "Ready" : "Setup active"}
              </div>
            )}
          </div>

          {readiness.isPending ? (
            <LoadingState label="Loading readiness stages" />
          ) : readiness.isError ? (
            <ErrorState onRetry={() => void readiness.refetch()} />
          ) : (
            <ReadinessRail readiness={readiness.data} />
          )}
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,.62fr)]">
        <section className="panel">
          <div className="panel-label">Next action</div>
          <div className="p-5 sm:p-6">
            {readiness.data?.nextAction ? (
              <>
                <div className="flex items-start gap-4">
                  <div className="grid size-11 shrink-0 place-items-center rounded-md border border-[#e5c897] bg-[#fff5e5] text-[#825513]">
                    <RadioTower size={20} />
                  </div>
                  <div>
                    <p className="equipment-label text-[#825513]">
                      {readiness.data.nextAction.label} needs attention
                    </p>
                    <h2 className="mt-2 font-display text-2xl font-semibold">
                      {readiness.data.nextAction.action}
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-[#66748c]">
                      {readiness.data.nextAction.evidence}
                    </p>
                  </div>
                </div>
                <Button asChild className="mt-5">
                  <Link to={readiness.data.nextAction.href}>
                    {readiness.data.nextAction.action}
                    <ArrowRight size={16} />
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <div className="flex items-start gap-4">
                  <div className="grid size-11 shrink-0 place-items-center rounded-md border border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]">
                    <ShieldCheck size={20} />
                  </div>
                  <div>
                    <p className="equipment-label text-[#246d7e]">
                      Control plane ready
                    </p>
                    <h2 className="mt-2 font-display text-2xl font-semibold">
                      Setup checks are complete
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-[#66748c]">
                      People, permissions, contacts, and devices are
                      represented. Communication features arrive in Phase 2.
                    </p>
                  </div>
                </div>
                <Button asChild variant="secondary" className="mt-5">
                  <Link to="/calls">Review call history</Link>
                </Button>
              </>
            )}
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-label">Audit feed</div>
          <div className="p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-semibold">
                Recent operations
              </h2>
              <Link
                to="/audit"
                className="text-sm font-semibold text-[#2764d7] hover:underline"
              >
                View all
              </Link>
            </div>
            {audit.isPending ? (
              <LoadingState label="Loading recent operations" />
            ) : audit.isError ? (
              <ErrorState onRetry={() => void audit.refetch()} />
            ) : (
              <ol className="mt-4 divide-y divide-[#e2e8ee]">
                {audit.data.data.map((entry) => (
                  <li
                    key={entry.id}
                    className="grid grid-cols-[8px_1fr] gap-3 py-3"
                  >
                    <span className="mt-2 size-2 rounded-full bg-[#3b9fb8]" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {entry.action.replaceAll(".", " ")}
                      </p>
                      <p className="mono mt-1 truncate text-[11px] text-[#66748c]">
                        {entry.targetType} · {formatDate(entry.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function ReadinessRail({ readiness }: { readiness: Readiness }) {
  return (
    <ol className="mt-6 grid gap-0 md:grid-cols-6" aria-label="Setup sequence">
      {readiness.stages.map((stage, index) => (
        <li
          key={stage.key}
          className="rail-node group relative grid grid-cols-[34px_1fr] gap-3 border-l border-[#cbd5df] pb-5 last:pb-0 md:block md:border-l-0 md:border-t md:pb-0 md:pt-5"
          style={{ "--rail-index": index } as CSSProperties}
        >
          <span
            className={cn(
              "relative z-10 -ml-[17px] grid size-[34px] place-items-center rounded-full border bg-white font-mono text-xs font-semibold md:absolute md:-top-[17px] md:left-0 md:ml-0",
              stage.complete
                ? "border-[#3b9fb8] bg-[#e5f4f6] text-[#246d7e]"
                : "border-[#d9932e] bg-[#fff5e5] text-[#825513]",
              stage.key === "ready" &&
                stage.complete &&
                "bg-[#3b9fb8] text-white",
            )}
          >
            {stage.complete ? (
              <Check size={15} />
            ) : (
              String(index + 1).padStart(2, "0")
            )}
          </span>
          <div className="pr-3 md:mt-2">
            <h3 className="font-display text-lg font-semibold">
              {stage.label}
            </h3>
            <p className="mt-1 min-h-10 text-xs leading-5 text-[#66748c]">
              {stage.evidence}
            </p>
            <Link
              to={stage.href}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#2764d7] hover:underline"
            >
              {stage.action}
              <ArrowRight size={13} />
            </Link>
          </div>
        </li>
      ))}
    </ol>
  );
}
