import { useQuery } from "@tanstack/react-query";
import { Activity, Cloud, Database, Mail, RefreshCw } from "lucide-react";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { platformApi } from "../client";
import type { PlatformMetrics, PlatformOperations } from "../types";
import { formatBytes, formatPlatformDate } from "../platform-formatters";
import { MetricCell } from "../platform-ui";

export function PlatformOperationsPage() {
  const query = useQuery({
    queryKey: ["platform", "operations", "combined"],
    queryFn: async () => {
      const [metrics, operations] = await Promise.all([
        platformApi.get<PlatformMetrics>("/platform/metrics"),
        platformApi.get<PlatformOperations>("/platform/operations"),
      ]);
      return { metrics: metrics.data, operations: operations.data };
    },
  });
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Non-content telemetry"
        title="Operations and health"
        description="Bounded aggregate signals for platform readiness. No organization contacts, call participants, assets, recordings, screenshots, or tenant audit records are exposed."
        actions={
          <Button
            variant="secondary"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw
              size={16}
              className={query.isFetching ? "animate-spin" : ""}
            />
            Refresh
          </Button>
        }
      />
      {query.isLoading ? (
        <section className="panel">
          <LoadingState />
        </section>
      ) : query.isError || !query.data ? (
        <section className="panel">
          <ErrorState onRetry={() => void query.refetch()} />
        </section>
      ) : (
        <>
          <section className="panel p-5">
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCell
                label="Consultations ever"
                value={query.data.metrics.consultations.total}
                note="Count only"
              />
              <MetricCell
                label="Ready asset bytes"
                value={formatBytes(query.data.metrics.assets.readyBytes)}
                note="Aggregate only"
              />
              <MetricCell
                label="Recording failures"
                value={query.data.operations.recordingIngestion.failed}
              />
              <MetricCell
                label="Purge failures"
                value={query.data.operations.organizationPurge.failed}
              />
            </div>
          </section>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="panel overflow-hidden">
              <div className="panel-label">Provider posture</div>
              <ProviderRow
                icon={Activity}
                label="Media"
                value={query.data.operations.providers.media}
              />
              <ProviderRow
                icon={Cloud}
                label="Asset storage"
                value={query.data.operations.providers.assets}
              />
              <ProviderRow
                icon={Mail}
                label="Email"
                value={query.data.operations.providers.email}
              />
            </section>
            <section className="panel overflow-hidden">
              <div className="panel-label">Worker backlogs</div>
              <QueueRow
                label="Recording ingestion"
                pending={query.data.operations.recordingIngestion.pending}
                failed={query.data.operations.recordingIngestion.failed}
              />
              <QueueRow
                label="Organization purge"
                pending={query.data.operations.organizationPurge.scheduled}
                failed={query.data.operations.organizationPurge.failed}
              />
              <div className="border-t border-[#e7e0da] p-4 text-[11px] text-[#73675d]">
                Checked {formatPlatformDate(query.data.operations.checkedAt)}
              </div>
            </section>
          </div>
          <section className="rounded-lg border border-[#dfd7d0] bg-[#faf9f7] p-5">
            <div className="flex gap-3">
              <Database size={19} className="mt-0.5 text-[#9a6738]" />
              <div>
                <h2 className="text-base font-medium text-[#2f2924]">
                  Recovery posture
                </h2>
                <p className="mt-2 text-[12px] leading-5 text-[#73675d]">
                  Purge work is idempotent and resumable. Failed attempts remain
                  visible on the organization record and retry with bounded
                  backoff. Provider deletion must be verified by immutable asset
                  ID during production smoke checks.
                </p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function ProviderRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-[#e7e0da] p-4 last:border-0">
      <Icon size={17} className="text-[#9a6738]" />
      <span className="text-[13px] text-[#5f544b]">{label}</span>
      <span className="ml-auto rounded border border-[#d7cec6] bg-[#faf9f7] px-2 py-1 text-[11px] uppercase text-[#73675d]">
        {value}
      </span>
    </div>
  );
}
function QueueRow({
  label,
  pending,
  failed,
}: {
  label: string;
  pending: number;
  failed: number;
}) {
  return (
    <div className="grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-[#e7e0da] p-4">
      <span className="text-[13px] font-medium text-[#2f2924]">{label}</span>
      <span className="text-[11px] text-[#73675d]">{pending} pending</span>
      <span
        className={
          failed ? "text-[11px] text-[#8e433b]" : "text-[11px] text-[#356e66]"
        }
      >
        {failed} failed
      </span>
    </div>
  );
}
