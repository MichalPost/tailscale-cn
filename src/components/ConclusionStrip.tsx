import { useOptimistic, useTransition } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { backendStateLabel, type StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function ConclusionStrip({
  status,
  busy,
  onRefresh,
  onToggle,
}: {
  status: StatusView | null;
  busy: boolean;
  onRefresh: () => void | Promise<unknown>;
  onToggle: (want: boolean) => void | Promise<unknown>;
}) {
  const backend = status?.backendState;
  // NoState = LocalAPI 已通、IPN 尚未 Running（不是服务挂了）
  const daemonDown = !status;
  const ipnIdle = backend === "NoState" || backend === "NeedsLogin";
  const running = backend === "Running";
  const [optimisticRunning, setOptimisticRunning] = useOptimistic(
    !!running,
    (_current, next: boolean) => next,
  );
  const [pending, startTransition] = useTransition();
  const derp = status?.pathSummary.derp ?? 0;
  const online = status?.pathSummary.online ?? 0;
  const exit =
    status?.prefs.exitNodeIp || status?.prefs.exitNodeId || "未设置";

  return (
    <div className="@container/strip rounded-xl border border-border bg-card/90 p-4 shadow-sm backdrop-blur supports-backdrop-filter:bg-card/80">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold tabular-nums">{online} 台在线</span>
            <span className="text-muted-foreground">·</span>
            <span
              className={cn(
                "tabular-nums",
                derp > 0
                  ? "font-medium text-destructive motion-safe:animate-pulse-soft"
                  : "text-muted-foreground",
              )}
            >
              {derp} 条走中继
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">
              出口 <span className="font-medium text-foreground">{exit}</span>
            </span>
            <span className="text-muted-foreground">·</span>
            <Badge
              variant={optimisticRunning ? "default" : "outline"}
              className={cn(
                (daemonDown || ipnIdle) &&
                  "border-amber-500/50 text-amber-700 dark:text-amber-300",
              )}
            >
              本机 {backendStateLabel(backend)}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {daemonDown
              ? "组网服务未就绪。上方可「启动 / 停止」服务；「连接」开关只做 up/down，服务停了会连不上。"
              : backend === "NoState"
                ? "组网服务已在跑。打开右侧「连接」，或使用「浏览器登录」完成上线。"
                : status
                  ? `${status.selfHost || "本机"} · ${status.selfDns || "—"}`
                  : "尚未读取本机状态"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">连接</span>
            <Switch
              checked={optimisticRunning}
              disabled={busy || pending || (!status && !daemonDown)}
              onCheckedChange={(want) => {
                startTransition(async () => {
                  setOptimisticRunning(want);
                  await onToggle(want);
                });
              }}
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || pending}
            onClick={() => {
              startTransition(async () => {
                await onRefresh();
              });
            }}
          >
            {busy || pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            刷新
          </Button>
        </div>
      </div>
    </div>
  );
}
