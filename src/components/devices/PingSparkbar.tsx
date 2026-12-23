import type { PingResultView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function PingSparkbar({
  samples,
}: {
  samples: ReadonlyArray<PingResultView>;
}) {
  if (samples.length === 0) return null;

  const numeric = samples
    .map((s) => s.latencyMs)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const minMs = numeric.length > 0 ? Math.min(...numeric) : null;
  const avgMs =
    numeric.length > 0
      ? numeric.reduce((a, b) => a + b, 0) / numeric.length
      : null;
  const maxVal = Math.max(20, ...numeric);

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/35 p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-foreground">
          连续探测曲线 ({samples.length} 次)
        </span>
        {minMs != null && avgMs != null ? (
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            最低 {minMs.toFixed(1)} ms · 均值 {avgMs.toFixed(1)} ms
          </span>
        ) : null}
      </div>

      <div className="flex h-12 items-end gap-1.5 pt-1">
        {samples.map((s, idx) => {
          const ms = s.latencyMs ?? maxVal;
          const pct = Math.max(16, Math.min(100, Math.round((ms / maxVal) * 100)));
          return (
            <div
              key={`${idx}-${s.raw}`}
              className="flex flex-1 flex-col items-center gap-1"
            >
              <div
                className={cn(
                  "w-full rounded-t transition-all",
                  s.direct ? "bg-success" : "bg-warning",
                )}
                style={{ height: `${pct}%` }}
              />
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {s.latencyMs != null ? `${Math.round(s.latencyMs)}` : "—"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
