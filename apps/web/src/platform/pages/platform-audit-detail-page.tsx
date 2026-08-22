import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { Button } from "../../components/ui/button";
import { platformApi } from "../client";
import type { PlatformAuditRecord } from "../types";
import { formatPlatformDate } from "../platform-formatters";

export function PlatformAuditDetailPage() {
  const { id = "" } = useParams();
  const query = useQuery({
    queryKey: ["platform", "audit", id],
    queryFn: () =>
      platformApi
        .get<PlatformAuditRecord>(`/platform/audit/${id}`)
        .then((response) => response.data),
    enabled: Boolean(id),
  });
  if (query.isLoading)
    return (
      <section className="panel">
        <LoadingState />
      </section>
    );
  if (query.isError || !query.data)
    return (
      <section className="panel">
        <ErrorState onRetry={() => void query.refetch()} />
      </section>
    );
  const record = query.data;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform audit event"
        title={record.action}
        description={`Recorded ${formatPlatformDate(record.createdAt)}`}
        actions={
          <Button asChild variant="secondary">
            <Link to="/platform/audit">
              <ArrowLeft size={16} />
              Audit stream
            </Link>
          </Button>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <section className="panel overflow-hidden">
          <div className="panel-label">Safe event context</div>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words p-5 text-[12px] leading-5 text-[#28475e]">
            {JSON.stringify(record.context, null, 2)}
          </pre>
        </section>
        <aside className="panel overflow-hidden">
          <div className="panel-label">Envelope</div>
          <Definition
            label="Actor"
            value={
              record.actor
                ? `${record.actor.firstName} ${record.actor.lastName} · ${record.actor.email}`
                : (record.platformUserId ?? "system")
            }
          />
          <Definition
            label="Organization ID"
            value={record.organizationId ?? "none"}
          />
          <Definition
            label="Target"
            value={`${record.targetType} · ${record.targetId ?? "system"}`}
          />
          <Definition label="Source IP" value={record.ip ?? "not recorded"} />
          <Definition
            label="User agent"
            value={record.userAgent ?? "not recorded"}
          />
        </aside>
      </div>
    </div>
  );
}
function Definition({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-[#e7edf1] p-4 last:border-0">
      <dt className="equipment-label text-[#667987]">{label}</dt>
      <dd className="mt-1 break-words text-[12px] text-[#173b57]">{value}</dd>
    </div>
  );
}
