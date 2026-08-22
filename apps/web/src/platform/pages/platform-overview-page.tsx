import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { platformApi } from "../client";
import type { PlatformMetrics, PlatformOperations } from "../types";
import { formatBytes } from "../platform-formatters";
import { MetricCell, MetricGrid } from "../platform-ui";

export function PlatformOverviewPage() {
  const metrics = useQuery({
    queryKey: ["platform", "metrics"],
    queryFn: () =>
      platformApi
        .get<PlatformMetrics>("/platform/metrics")
        .then((response) => response.data),
  });
  const operations = useQuery({
    queryKey: ["platform", "operations"],
    queryFn: () =>
      platformApi
        .get<PlatformOperations>("/platform/operations")
        .then((response) => response.data),
  });
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform administration"
        title="Operator overview"
        description="Organization lifecycle and bounded operational signals. Tenant contacts, consultations, media, and audit content remain outside this trust boundary."
        actions={
          <Button asChild>
            <Link to="/platform/organizations/new">
              <Building2 size={16} />
              Provision organization
            </Link>
          </Button>
        }
      />
      {metrics.isLoading ? (
        <section className="panel">
          <LoadingState />
        </section>
      ) : metrics.isError || !metrics.data ? (
        <section className="panel">
          <ErrorState onRetry={() => void metrics.refetch()} />
        </section>
      ) : (
        <MetricGrid columns={5}>
          <MetricCell
            label="Active organizations"
            value={metrics.data.organizations.active}
          />
          <MetricCell
            label="Suspended"
            value={metrics.data.organizations.suspended}
          />
          <MetricCell
            label="Deletion pending"
            value={metrics.data.organizations.deletionScheduled}
          />
          <MetricCell
            label="Platform people"
            value={metrics.data.platformUsers.active}
          />
          <MetricCell
            label="Stored assets"
            value={formatBytes(metrics.data.assets.readyBytes)}
            note="Aggregate bytes only"
          />
        </MetricGrid>
      )}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <section className="panel overflow-hidden">
          <div className="panel-label">Lifecycle watch</div>
          {operations.isLoading ? (
            <LoadingState />
          ) : operations.data ? (
            <div className="divide-y divide-[#e7edf1]">
              <SignalRow
                label="Recording ingestion"
                value={operations.data.recordingIngestion.failed}
                detail={`${operations.data.recordingIngestion.pending} pending · ${operations.data.recordingIngestion.failed} failed`}
              />
              <SignalRow
                label="Organization purge"
                value={operations.data.organizationPurge.failed}
                detail={`${operations.data.organizationPurge.scheduled} scheduled · ${operations.data.organizationPurge.failed} failed`}
              />
              <div className="flex justify-end p-4">
                <Button asChild variant="secondary" size="sm">
                  <Link to="/platform/operations">
                    Open operations
                    <ArrowRight size={15} />
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <ErrorState onRetry={() => void operations.refetch()} />
          )}
        </section>
        <aside className="rounded-lg border border-[#dac49f] bg-[#fbf6ed] p-5">
          <TriangleAlert size={20} className="text-[#a8742a]" />
          <h2 className="mt-3 text-lg font-medium text-[#173b57]">
            Boundary reminder
          </h2>
          <p className="mt-2 text-[13px] leading-5 text-[#765a2b]">
            Platform operators manage organization identity and lifecycle. They
            cannot enter workspaces or inspect tenant-owned operational content.
          </p>
        </aside>
      </div>
    </div>
  );
}

function SignalRow({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4">
      <div>
        <p className="text-[13px] font-medium text-[#173b57]">{label}</p>
        <p className="mt-1 text-[11px] text-[#667987]">{detail}</p>
      </div>
      <span
        className={`grid size-9 place-items-center rounded-full border text-sm font-medium ${value ? "border-[#dababa] bg-[#fbf1f1] text-[#874343]" : "border-[#a9cbd2] bg-[#edf6f7] text-[#356f7a]"}`}
      >
        {value}
      </span>
    </div>
  );
}
