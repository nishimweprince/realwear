import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Check,
  CircleAlert,
  Clock3,
  HardDrive,
  MessageSquare,
  RadioTower,
  ShieldCheck,
  Users,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { PageHeader } from "../../components/layout/page-header";
import { ErrorState, LoadingState } from "../../components/state/state-panel";
import { controlClass } from "../../components/ui/control";
import { cn, formatDate } from "../../lib/utils";
import type { DashboardSummary } from "./dashboard-types";

const ActivityChart = lazy(() =>
  import("../../components/charts/activity-chart").then((module) => ({
    default: module.ActivityChart,
  })),
);
const HorizontalBarChart = lazy(() =>
  import("../../components/charts/horizontal-bar-chart").then((module) => ({
    default: module.HorizontalBarChart,
  })),
);

export function DashboardPage() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const summary = useQuery({
    queryKey: ["dashboard", "summary", range],
    queryFn: async () =>
      (
        await api.get<DashboardSummary>("/dashboard/summary", {
          params: {
            range,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
        })
      ).data,
  });
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Organization operations"
        title="Operational overview"
        description="A current signal of consultation flow, field availability, and work that needs attention."
        actions={
          <label className="flex items-center gap-2 text-[11px] text-[#667987]">
            Range
            <select
              value={range}
              onChange={(event) =>
                setRange(event.target.value as "7d" | "30d" | "90d")
              }
              className={cn(controlClass, "h-9 w-36 bg-white")}
              aria-label="Dashboard date range"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
          </label>
        }
      />
      {summary.isPending ? (
        <section className="panel min-h-96">
          <LoadingState label="Reading organization signals" />
        </section>
      ) : summary.isError || !summary.data ? (
        <section className="panel">
          <ErrorState onRetry={() => void summary.refetch()} />
        </section>
      ) : (
        <DashboardContent summary={summary.data} />
      )}
    </div>
  );
}

function DashboardContent({ summary }: { summary: DashboardSummary }) {
  const { sections } = summary;
  const pulse = [
    sections.consultations && {
      label: "Live consultations",
      value: sections.consultations.activeNow,
      note: `${sections.consultations.current} started in range`,
      icon: Activity,
      href: "/calls",
    },
    sections.devices && {
      label: "Field devices online",
      value: sections.devices.online,
      note:
        sections.devices.availabilityPercent === null
          ? "No provisioned devices"
          : `${sections.devices.availabilityPercent}% available`,
      icon: RadioTower,
      href: "/devices",
    },
    sections.messaging && {
      label: "Unread messages",
      value: sections.messaging.unread,
      note: `${sections.messaging.activeConversations} active conversations`,
      icon: MessageSquare,
      href: "/messages",
    },
    sections.readiness && {
      label: "Readiness",
      value: sections.readiness.ready ? "Ready" : "Action",
      note: sections.readiness.ready
        ? "Setup checks complete"
        : (sections.readiness.nextAction?.label ?? "Setup incomplete"),
      icon: ShieldCheck,
      href: sections.readiness.nextAction?.href ?? "/settings",
    },
  ].filter(Boolean) as Array<{
    label: string;
    value: string | number;
    note: string;
    icon: typeof Activity;
    href: string;
  }>;
  return (
    <>
      <section className="panel overflow-hidden" aria-labelledby="pulse-title">
        <div className="panel-label flex justify-between">
          <span id="pulse-title">Operational pulse</span>
          <span>
            Updated{" "}
            {new Date(summary.generatedAt).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })}
          </span>
        </div>
        <div className="relative grid divide-y divide-[#d7e1e8] sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
          <span className="absolute left-0 top-0 h-0.5 w-full bg-[linear-gradient(90deg,#4f8795_0_32%,#3f7ca6_32%_68%,#a8742a_68%)]" />
          {pulse.map((item) => (
            <Link
              key={item.label}
              to={item.href}
              className="group flex items-start gap-3 p-4 hover:bg-[#f9fbfc] sm:p-5"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md border border-[#c7d5de] bg-white text-[#3f7ca6]">
                <item.icon size={17} />
              </span>
              <span className="min-w-0">
                <span className="equipment-label block text-[#667987]">
                  {item.label}
                </span>
                <span className="mt-1 block text-2xl font-medium tracking-[-.03em] text-[#173b57]">
                  {item.value}
                </span>
                <span className="mt-1 block truncate text-[11px] text-[#667987]">
                  {item.note}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,.65fr)]">
        {sections.consultations && (
          <section className="panel overflow-hidden">
            <div className="panel-label">Consultation flow</div>
            <div className="p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-medium">
                    How field work is moving
                  </h2>
                  <p className="mt-1 text-[12px] text-[#667987]">
                    Started, completed, and failed consultations ·{" "}
                    {summary.range.timezone}
                  </p>
                </div>
                <Comparison value={sections.consultations.changePercent} />
              </div>
              <ChartSuspense>
                <ActivityChart rows={sections.consultations.activity} />
              </ChartSuspense>
            </div>
          </section>
        )}
        <section className="panel overflow-hidden">
          <div className="panel-label">Attention queue</div>
          <div className="p-4">
            <h2 className="text-lg font-medium">What needs a response</h2>
            {summary.attention.length ? (
              <ul className="mt-3 divide-y divide-[#e1e8ed]">
                {summary.attention.map((item, index) => (
                  <li key={`${item.label}-${index}`}>
                    <Link
                      to={item.href}
                      className="group grid grid-cols-[8px_minmax(0,1fr)_16px] gap-3 py-3"
                    >
                      <span
                        className={cn(
                          "mt-1.5 size-2 rounded-full",
                          item.severity === "critical"
                            ? "bg-[#a54b4b]"
                            : item.severity === "warning"
                              ? "bg-[#a8742a]"
                              : "bg-[#3f7ca6]",
                        )}
                      />
                      <span>
                        <span className="block text-[13px] font-medium">
                          {item.label}
                        </span>
                        <span className="mt-1 block text-[11px] leading-4 text-[#667987]">
                          {item.detail}
                        </span>
                      </span>
                      <ArrowRight
                        size={14}
                        className="mt-1 text-[#8ba0ae] transition-transform group-hover:translate-x-0.5"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4 rounded-md border border-[#a9cbd2] bg-[#edf6f7] p-4 text-[12px] text-[#356f7a]">
                No current operational signals require attention.
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {sections.devices && (
          <ChartPanel
            label="Field availability"
            title="Can the team be reached?"
            description="Current endpoint state; unprovisioned devices are shown separately."
          >
            <ChartSuspense>
              <HorizontalBarChart
                ariaLabel="Current device availability by state"
                rows={[
                  {
                    key: "online",
                    label: "Online",
                    value: sections.devices.online,
                    color: "#4f8795",
                  },
                  {
                    key: "offline",
                    label: "Offline",
                    value: sections.devices.offline,
                    color: "#a8742a",
                  },
                  {
                    key: "unprovisioned",
                    label: "Unprovisioned",
                    value: sections.devices.unprovisioned,
                    color: "#9aabb6",
                  },
                ]}
              />
            </ChartSuspense>
          </ChartPanel>
        )}
        {sections.consultations && (
          <ChartPanel
            label="Consultation outcomes"
            title="Where did consultations land?"
            description="Outcomes for consultations created in this date range."
          >
            <ChartSuspense>
              <HorizontalBarChart
                ariaLabel="Consultation outcomes in the selected range"
                rows={[
                  {
                    key: "completed",
                    label: "Completed",
                    value: sections.consultations.outcomes.completed,
                    color: "#4f8795",
                  },
                  {
                    key: "inProgress",
                    label: "In progress",
                    value: sections.consultations.outcomes.inProgress,
                    color: "#3f7ca6",
                  },
                  {
                    key: "failed",
                    label: "Failed",
                    value: sections.consultations.outcomes.failed,
                    color: "#a54b4b",
                  },
                ]}
              />
            </ChartSuspense>
          </ChartPanel>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
        <section className="panel overflow-hidden">
          <div className="panel-label">Organization instruments</div>
          <div className="grid divide-y divide-[#d7e1e8] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            {sections.people && (
              <Instrument
                icon={Users}
                title="People"
                values={[
                  ["Active", sections.people.active],
                  ["Invited", sections.people.invited],
                  ["Disabled", sections.people.disabled],
                ]}
              />
            )}
            {sections.directory && (
              <Instrument
                icon={Users}
                title="Directory"
                values={[
                  ["Contacts", sections.directory.contacts],
                  ["Linked", sections.directory.linkedContacts],
                  ["Groups", sections.directory.groups],
                ]}
              />
            )}
            {sections.consultations && (
              <Instrument
                icon={Clock3}
                title="Response"
                values={[
                  [
                    "Median response",
                    duration(sections.consultations.medianResponseSeconds),
                  ],
                  [
                    "Median duration",
                    duration(sections.consultations.medianDurationSeconds),
                  ],
                ]}
              />
            )}
            {sections.assets && (
              <Instrument
                icon={HardDrive}
                title="Evidence"
                values={[
                  ["Ready", sections.assets.ready],
                  ["Failed", sections.assets.failed],
                  ["Stored", formatBytes(sections.assets.readyBytes)],
                ]}
              />
            )}
          </div>
        </section>
        {sections.readiness && (
          <section className="panel overflow-hidden">
            <div className="panel-label">Readiness route</div>
            <ol className="divide-y divide-[#e1e8ed] p-4">
              {sections.readiness.stages.map((stage) => (
                <li
                  key={stage.key}
                  className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border",
                      stage.complete
                        ? "border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]"
                        : "border-[#e5c897] bg-[#fff5e5] text-[#825513]",
                    )}
                  >
                    {stage.complete ? (
                      <Check size={13} />
                    ) : (
                      <CircleAlert size={12} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-medium">
                      {stage.label}
                    </span>
                    <span className="block truncate text-[10px] text-[#667987]">
                      {stage.evidence}
                    </span>
                  </span>
                  <Link
                    to={stage.href}
                    className="text-[11px] text-[#3f7ca6] hover:underline"
                  >
                    {stage.action}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      {sections.audit?.length ? (
        <section className="panel overflow-hidden">
          <div className="panel-label">Recent organization activity</div>
          <div className="grid divide-y divide-[#e1e8ed] md:grid-cols-2 md:divide-x md:divide-y-0 xl:grid-cols-3">
            {sections.audit.map((entry) => (
              <Link
                key={entry.id}
                to={`/audit/${entry.id}`}
                className="flex items-center gap-3 p-4 hover:bg-[#f9fbfc]"
              >
                <span className="size-2 rounded-full bg-[#4f8795]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium">
                    {entry.action.replaceAll(".", " ")}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-[#667987]">
                    {entry.targetType} · {formatDate(entry.createdAt)}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      <details className="text-[11px] text-[#667987]">
        <summary className="font-medium text-[#435d70]">
          How these signals are defined
        </summary>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {summary.definitions.map((definition) => (
            <div
              key={definition.key}
              className="rounded-md border border-[#d7e1e8] bg-white p-3"
            >
              <dt className="font-medium text-[#173b57]">{definition.key}</dt>
              <dd className="mt-1 leading-4">{definition.description}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

function Comparison({ value }: { value: number | null }) {
  return (
    <span
      className={cn(
        "rounded-full border px-2.5 py-1 text-[10px] font-medium",
        value === null
          ? "border-[#c7d5de] text-[#667987]"
          : value >= 0
            ? "border-[#9bc8d2] bg-[#edf6f7] text-[#356f7a]"
            : "border-[#e5c897] bg-[#fff5e5] text-[#825513]",
      )}
    >
      {value === null
        ? "No prior baseline"
        : `${value >= 0 ? "+" : ""}${value}% vs prior period`}
    </span>
  );
}

function ChartPanel({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel overflow-hidden">
      <div className="panel-label">{label}</div>
      <div className="p-5 sm:p-6">
        <h2 className="text-lg font-medium">{title}</h2>
        <p className="mt-1 text-[11px] text-[#667987]">{description}</p>
        <div className="mt-4">{children}</div>
      </div>
    </section>
  );
}

function ChartSuspense({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-64 place-items-center text-[11px] text-[#667987]">
          Preparing chart
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

function Instrument({
  icon: Icon,
  title,
  values,
}: {
  icon: typeof Users;
  title: string;
  values: Array<[string, string | number | undefined]>;
}) {
  return (
    <div className="p-4">
      <div className="flex items-center gap-2">
        <Icon size={15} className="text-[#3f7ca6]" />
        <h3 className="equipment-label text-[#667987]">{title}</h3>
      </div>
      <dl className="mt-3 space-y-2">
        {values
          .filter(([, value]) => value !== undefined)
          .map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-3"
            >
              <dt className="text-[11px] text-[#667987]">{label}</dt>
              <dd className="text-[13px] font-medium">{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

function duration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60
    ? `${minutes}m`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function formatBytes(value: string) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}
