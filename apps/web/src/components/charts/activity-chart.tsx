import { defineChart, dot, lineY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { tooltip } from "@tanstack/charts/tooltip";
import { useMemo } from "react";

export interface ActivityChartRow {
  date: string;
  started: number;
  completed: number;
  failed: number;
}

const series = [
  { key: "started" as const, label: "Started", color: "#3f7ca6" },
  { key: "completed" as const, label: "Completed", color: "#4f8795" },
  { key: "failed" as const, label: "Failed", color: "#a54b4b" },
];

export function ActivityChart({
  rows,
  ariaLabel = "Consultations started, completed, and failed over time",
}: {
  rows: ActivityChartRow[];
  ariaLabel?: string;
}) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: series.flatMap((item) => [
          lineY(rows, {
            id: `${item.key}-line`,
            x: "date",
            y: item.key,
            stroke: item.color,
            strokeWidth: item.key === "started" ? 2.5 : 1.8,
          }),
          dot(rows, {
            id: `${item.key}-points`,
            x: "date",
            y: item.key,
            fill: item.color,
            r: item.key === "started" ? 3 : 2.4,
          }),
        ]),
        x: {
          scale: () => scalePoint<string>().padding(0.35),
          axis: {
            ticks: {
              format: (value) =>
                new Intl.DateTimeFormat(undefined, {
                  month: "short",
                  day: "numeric",
                }).format(new Date(`${String(value)}T12:00:00`)),
            },
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid: true,
          axis: { label: "Consultations" },
        },
        tooltip,
        svgAnimation: true,
      }),
    [rows],
  );
  if (!rows.length)
    return <ChartEmpty label="No consultation activity in this range" />;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4" aria-hidden>
        {series.map((item) => (
          <span
            key={item.key}
            className="flex items-center gap-1.5 text-[11px] text-[#667987]"
          >
            <span
              className="size-2 rounded-full"
              style={{ background: item.color }}
            />
            {item.label}
          </span>
        ))}
      </div>
      <Chart
        definition={definition}
        height={270}
        initialWidth={720}
        ariaLabel={ariaLabel}
        ariaDescription="Exact daily values are available in the table below the chart."
      />
      <ActivityTable rows={rows} />
    </div>
  );
}

function ActivityTable({ rows }: { rows: ActivityChartRow[] }) {
  return (
    <details className="mt-3 border-t border-[#e1e8ed] pt-3">
      <summary className="text-[11px] font-medium text-[#3f7ca6]">
        View exact daily values
      </summary>
      <div className="mt-2 max-h-56 overflow-auto">
        <table className="w-full border-collapse text-left text-[11px]">
          <caption className="sr-only">Daily consultation activity</caption>
          <thead className="text-[#667987]">
            <tr>
              <th scope="col" className="py-1.5">
                Date
              </th>
              <th scope="col" className="py-1.5 text-right">
                Started
              </th>
              <th scope="col" className="py-1.5 text-right">
                Completed
              </th>
              <th scope="col" className="py-1.5 text-right">
                Failed
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.date} className="border-t border-[#edf1f4]">
                <th scope="row" className="py-1.5 font-normal">
                  {row.date}
                </th>
                <td className="py-1.5 text-right">{row.started}</td>
                <td className="py-1.5 text-right">{row.completed}</td>
                <td className="py-1.5 text-right">{row.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function ChartEmpty({ label }: { label: string }) {
  return (
    <div className="grid min-h-64 place-items-center rounded-md border border-dashed border-[#c7d5de] bg-[#f9fbfc] p-6 text-center text-[12px] text-[#667987]">
      {label}
    </div>
  );
}
