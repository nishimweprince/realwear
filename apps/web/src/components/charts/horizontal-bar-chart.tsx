import { barX, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { useMemo } from "react";
import { ChartEmpty } from "./activity-chart";

export interface HorizontalBarRow {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function HorizontalBarChart({
  rows,
  ariaLabel,
  unit = "count",
}: {
  rows: HorizontalBarRow[];
  ariaLabel: string;
  unit?: string;
}) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          barX(rows, {
            x: "value",
            y: "label",
            fill: (row) => row.color,
            key: "key",
            inset: 4,
            radius: 3,
            maxThickness: 34,
          }),
        ],
        x: {
          scale: scaleLinear,
          nice: true,
          grid: true,
          axis: { label: unit },
        },
        y: { scale: () => scaleBand<string>().padding(0.18) },
        tooltip,
        svgAnimation: true,
      }),
    [rows, unit],
  );
  if (!rows.some((row) => row.value > 0)) {
    return <ChartEmpty label="No values are available for this comparison" />;
  }
  return (
    <div>
      <Chart
        definition={definition}
        height={Math.max(210, rows.length * 52)}
        initialWidth={520}
        ariaLabel={ariaLabel}
        ariaDescription="Exact values are listed below the chart."
      />
      <dl className="mt-3 grid gap-2 border-t border-[#e1e8ed] pt-3 sm:grid-cols-3">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-center justify-between gap-3 text-[11px]"
          >
            <dt className="flex items-center gap-1.5 text-[#667987]">
              <span
                className="size-2 rounded-sm"
                style={{ background: row.color }}
              />
              {row.label}
            </dt>
            <dd className="font-medium text-[#173b57]">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
