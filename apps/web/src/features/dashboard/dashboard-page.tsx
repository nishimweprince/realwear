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
import { useSessionStore } from "../../stores/session-store";

export function DashboardPage() {
  const readiness = useQuery({
    queryKey: ["readiness"],
    queryFn: async () =>
      (await api.get<Readiness>("/organizations/current/readiness")).data,
  });
  const canReadAudit = useSessionStore((state) =>
    (state.user?.permissions ?? []).includes("audit.read"),
  );
  const audit = useQuery({
    queryKey: ["audit", "dashboard"],
    enabled: canReadAudit,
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
                className="text-xl font-medium text-[#173b57]"
              >
                Route to ready
              </h2>
              <p className="mt-1 text-[13px] text-[#667987]">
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

      <div
        className={cn(
          "grid items-start gap-6",
          canReadAudit && "xl:grid-cols-[minmax(0,1fr)_minmax(340px,.62fr)]",
        )}
      >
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
                    <h2 className="mt-2 text-xl font-medium">
                      {readiness.data.nextAction.action}
                    </h2>
                    <p className="mt-1 text-[13px] text-[#667987]">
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
                    <h2 className="mt-2 text-xl font-medium">
                      Setup checks are complete
                    </h2>
                    <p className="mt-1 text-[13px] text-[#667987]">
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

        {canReadAudit && (
          <section className="panel overflow-hidden">
            <div className="panel-label">Audit feed</div>
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-medium">Recent operations</h2>
                <Link
                  to="/audit"
                  className="text-[13px] font-normal text-[#3f7ca6] hover:underline"
                >
                  View all
                </Link>
              </div>
              {audit.isPending ? (
                <LoadingState label="Loading recent operations" />
              ) : audit.isError ? (
                <ErrorState onRetry={() => void audit.refetch()} />
              ) : (
                <ol className="mt-4 divide-y divide-[#e1e8ed]">
                  {audit.data.data.map((entry) => (
                    <li
                      key={entry.id}
                      className="grid grid-cols-[8px_1fr] gap-3 py-3"
                    >
                      <span className="mt-2 size-2 rounded-full bg-[#4f8795]" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-normal">
                          {entry.action.replaceAll(".", " ")}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-[#667987]">
                          {entry.targetType} · {formatDate(entry.createdAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        )}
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
          className="rail-node group relative grid grid-cols-[34px_1fr] gap-3 pb-5 before:absolute before:bottom-0 before:left-[16px] before:top-[34px] before:w-px before:bg-[#c7d5de] last:pb-0 last:before:hidden md:block md:pb-0 md:before:bottom-auto md:before:left-[34px] md:before:right-0 md:before:top-[16px] md:before:h-px md:before:w-auto"
          style={{ "--rail-index": index } as CSSProperties}
        >
          <span
            className={cn(
              "relative z-10 grid size-[34px] place-items-center rounded-full border bg-white text-[11px] font-medium",
              stage.complete
                ? "border-[#4f8795] bg-[#e5f4f6] text-[#246d7e]"
                : "border-[#a8742a] bg-[#fff5e5] text-[#825513]",
              stage.key === "ready" &&
                stage.complete &&
                "bg-[#4f8795] text-white",
            )}
          >
            {stage.complete ? (
              <Check size={15} />
            ) : (
              String(index + 1).padStart(2, "0")
            )}
          </span>
          <div className="pr-3 md:mt-3">
            <h3 className="text-base font-medium">{stage.label}</h3>
            <p className="mt-1 min-h-10 text-[11px] text-[#667987]">
              {stage.evidence}
            </p>
            <Link
              to={stage.href}
              className="mt-2 inline-flex items-center gap-1 text-[12px] font-normal text-[#3f7ca6] hover:underline"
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
