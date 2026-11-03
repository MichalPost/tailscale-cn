import { Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  backendStateLabel,
  type StatusView,
} from "@/lib/tailscale";

export function ConclusionStrip({
  status,
  busy,
  onRefresh,
  onToggle,
}: {
  status: StatusView | null;
  busy: boolean;
  onRefresh: () => void;
  onToggle: (want: boolean) => void;
}) {
  const running = status?.backendState === "Running";
  const derp = status?.pathSummary.derp ?? 0;
  const online = status?.pathSummary.online ?? 0;
  const exit =
    status?.prefs.exitNodeIp ||
    status?.prefs.exitNodeId ||
    "未设置";

  return (
    <div className="rounded-xl border border-border bg-card/90 p-4 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold tabular-nums">
              {online} 台在线
            </span>
            <span className="text-muted-foreground">·</span>
            <span
              className={
                derp > 0
                  ? "font-medium text-destructive tabular-nums"
                  : "tabular-nums text-muted-foreground"
              }
            >
              {derp} 条走 DERP
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">
              出口{" "}
              <span className="font-medium text-foreground">{exit}</span>
            </span>
            <span className="text-muted-foreground">·</span>
            <Badge variant={running ? "default" : "outline"}>
              本机 {backendStateLabel(status?.backendState)}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {status
              ? `${status.selfHost || "本机"} · ${status.selfDns || "—"} · 数据源 ${status.source}`
              : "尚未读取本机状态"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">连接</span>
            <Switch
              checked={!!running}
              disabled={busy || !status}
              onCheckedChange={onToggle}
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onRefresh}
          >
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            刷新
          </Button>
        </div>
      </div>
    </div>
  );
}
