import { ArrowRight, CheckCircle2, ShieldAlert, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { pathKindLabel, type DirectUpgradeResultView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function DirectTransitionChip({
  result,
  compact = false,
  className,
}: {
  result: DirectUpgradeResultView;
  compact?: boolean;
  className?: string;
}) {
  const beforeMs =
    result.beforeLatencyMs != null ? `${result.beforeLatencyMs.toFixed(1)}ms` : null;
  const bestMs =
    result.bestLatencyMs != null ? `${result.bestLatencyMs.toFixed(1)}ms` : null;

  if (result.upgradedToDirect) {
    const wasAlreadyDirect = result.beforePath === "direct";
    const beforeTag = result.beforeRelay
      ? `DERP(${result.beforeRelay.toUpperCase()})`
      : pathKindLabel(result.beforePath);
    return (
      <Badge
        variant="success"
        className={cn("max-w-full gap-1 font-mono tabular-nums", className)}
      >
        <CheckCircle2 className="size-3 shrink-0" />
        {wasAlreadyDirect ? (
          <span className="truncate">
            直连稳定{bestMs ? ` · ${bestMs}` : ""}
            {!compact && result.endpoint ? ` (${result.endpoint})` : ""}
          </span>
        ) : (
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <span>
              {beforeTag}
              {beforeMs ? ` ${beforeMs}` : ""}
            </span>
            <ArrowRight className="size-2.5 shrink-0" />
            <span>
              直连{bestMs ? ` ${bestMs}` : ""}
              {result.speedupRatio ? ` · 提速 ${result.speedupRatio}x` : ""}
            </span>
          </span>
        )}
      </Badge>
    );
  }

  if (result.afterPath === "peer-relay") {
    return (
      <Badge
        variant="info"
        className={cn("max-w-full gap-1 font-mono tabular-nums", className)}
      >
        <Zap className="size-3 shrink-0" />
        <span className="truncate">
          节点中继{bestMs ? ` · ${bestMs}` : ""}
        </span>
      </Badge>
    );
  }

  return (
    <Badge
      variant="warning"
      className={cn("max-w-full gap-1 font-mono tabular-nums", className)}
    >
      <ShieldAlert className="size-3 shrink-0" />
      <span className="truncate">
        仍走 DERP{result.relay ? `(${result.relay.toUpperCase()})` : ""}
        {bestMs ? ` · ${bestMs}` : ""}
        {!compact ? " · 建议检查对称 NAT/防火墙" : ""}
      </span>
    </Badge>
  );
}
