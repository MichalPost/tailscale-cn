import { ArrowDown, ArrowUp } from "lucide-react";
import { formatBytes, formatRateBps, type TelemetrySample } from "@/lib/telemetry";
import { cn } from "@/lib/utils";

function buildPath(values: number[], width: number, height: number, maxVal: number): {
  line: string;
  area: string;
} {
  if (values.length === 0) return { line: "", area: "" };
  const pts =
    values.length === 1 ? [values[0], values[0]] : values;
  const stepX = width / Math.max(1, pts.length - 1);
  const coords = pts.map((v, idx) => {
    const x = Number((idx * stepX).toFixed(1));
    const ratio = Math.min(1, Math.max(0, v / maxVal));
    const y = Number((height - 3 - ratio * (height - 8)).toFixed(1));
    return { x, y };
  });

  const line = coords
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`)
    .join(" ");
  const last = coords[coords.length - 1];
  const first = coords[0];
  const area = `${line} L${last.x},${height} L${first.x},${height} Z`;
  return { line, area };
}

export function ThroughputSparkline({
  samples,
  rxBps,
  txBps,
  totalRxBytes,
  totalTxBytes,
  compact = false,
  className,
}: {
  samples: ReadonlyArray<TelemetrySample>;
  rxBps: number;
  txBps: number;
  totalRxBytes: number;
  totalTxBytes: number;
  compact?: boolean;
  className?: string;
}) {
  const width = 280;
  const height = compact ? 42 : 64;
  const rxVals = samples.map((s) => s.rxBps);
  const txVals = samples.map((s) => s.txBps);
  const peak = Math.max(1024, ...rxVals, ...txVals);

  const rxCurve = buildPath(rxVals, width, height, peak);
  const txCurve = buildPath(txVals, width, height, peak);

  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-card p-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-medium text-success tabular-nums">
            <ArrowDown className="size-3.5" />
            下行 {formatRateBps(rxBps)}
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-info tabular-nums">
            <ArrowUp className="size-3.5" />
            上行 {formatRateBps(txBps)}
          </span>
        </div>

        {!compact ? (
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground tabular-nums">
            <span>累计收 {formatBytes(totalRxBytes)}</span>
            <span>累计发 {formatBytes(totalTxBytes)}</span>
          </div>
        ) : null}
      </div>

      <div className="mt-2 overflow-hidden rounded-md bg-muted/40 px-1 pt-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className={cn("w-full block", compact ? "h-10" : "h-15")}
          role="img"
          aria-label="实时组网吞吐速率曲线"
        >
          {rxCurve.area ? (
            <path
              d={rxCurve.area}
              fill="var(--success)"
              fillOpacity="0.16"
            />
          ) : null}
          {txCurve.area ? (
            <path
              d={txCurve.area}
              fill="var(--info)"
              fillOpacity="0.14"
            />
          ) : null}
          {rxCurve.line ? (
            <path
              d={rxCurve.line}
              fill="none"
              stroke="var(--success)"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {txCurve.line ? (
            <path
              d={txCurve.line}
              fill="none"
              stroke="var(--info)"
              strokeWidth="1.5"
              strokeDasharray="3 2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
        </svg>
      </div>
    </div>
  );
}
