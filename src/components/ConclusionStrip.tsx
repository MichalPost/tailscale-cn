import { useId, useOptimistic, useTransition } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  backendStateLabel,
  resolveExitNodeDisplay,
  type StatusView,
} from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export type DeviceDrillFilter =
  | "all"
  | "online"
  | "direct"
  | "derp"
  | "peer-relay"
  | "offline"
  | "tagged";

export function ConclusionStrip({
  status,
  refreshing,
  toggling,
  onRefresh,
  onToggle,
  onDrillDevices,
  onNavigateExit,
}: {
  status: StatusView | null;
  refreshing: boolean;
  toggling: boolean;
  onRefresh: () => void | Promise<unknown>;
  onToggle: (want: boolean) => void | Promise<unknown>;
  onDrillDevices?: (filter: DeviceDrillFilter) => void;
  onNavigateExit?: () => void;
}) {
  const switchId = useId();
  const backend = status?.backendState;
  const daemonDown = !status;
  const needLogin = backend === "NeedsLogin" || !!status?.prefs.loggedOut;
  const running = backend === "Running";

  const [optimisticRunning, setOptimisticRunning] = useOptimistic(
    running,
    (_current, next: boolean) => next,
  );
  const [pending, startTransition] = useTransition();

  const online = status?.pathSummary.online ?? 0;
  const derp = status?.pathSummary.derp ?? 0;
  const peerRelay = status?.pathSummary.peerRelay ?? 0;
  const exitDisplay = resolveExitNodeDisplay(status);

  const stateBadgeVariant = daemonDown
    ? "destructive"
    : optimisticRunning
      ? "success"
      : needLogin || backend === "NoState"
        ? "warning"
        : "neutral";

  return (
    <div className="@container/strip rounded-lg border border-border bg-card px-4 py-3.5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {onDrillDevices ? (
              <button
                type="button"
                onClick={() => onDrillDevices("online")}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 font-semibold text-foreground tabular-nums transition-colors hover:bg-muted"
                title="点击查看在线设备"
              >
                {online} 台在线
              </button>
            ) : (
              <span className="font-semibold tabular-nums">{online} 台在线</span>
            )}

            <span className="text-muted-foreground/60">·</span>

            {onDrillDevices ? (
              <button
                type="button"
                onClick={() => onDrillDevices("derp")}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 tabular-nums transition-colors",
                  derp > 0
                    ? "bg-warning-subtle font-semibold text-warning hover:opacity-90"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
                title="点击筛选走 DERP 中继的设备"
              >
                {derp} 条走 DERP
                {derp > 0 ? <ArrowUpRight className="size-3" /> : null}
              </button>
            ) : (
              <span
                className={cn(
                  "tabular-nums",
                  derp > 0 ? "font-semibold text-warning" : "text-muted-foreground",
                )}
              >
                {derp} 条走 DERP
              </span>
            )}

            {peerRelay > 0 ? (
              <>
                <span className="text-muted-foreground/60">·</span>
                <button
                  type="button"
                  onClick={() => onDrillDevices?.("peer-relay")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-info-subtle px-1.5 py-0.5 text-xs font-medium text-info tabular-nums"
                >
                  {peerRelay} 条节点中继
                </button>
              </>
            ) : null}

            <span className="text-muted-foreground/60">·</span>

            {onNavigateExit ? (
              <button
                type="button"
                onClick={onNavigateExit}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title="点击管理出口节点"
              >
                出口{" "}
                <span className="font-medium text-foreground">{exitDisplay}</span>
              </button>
            ) : (
              <span className="text-muted-foreground">
                出口{" "}
                <span className="font-medium text-foreground">{exitDisplay}</span>
              </span>
            )}

            <span className="text-muted-foreground/60">·</span>

            <Badge variant={stateBadgeVariant}>
              本机 {backendStateLabel(backend)}
            </Badge>
          </div>

          <p className="text-xs text-muted-foreground">
            {daemonDown
              ? "组网服务未运行。请先点击上方横幅「启动服务」拉起后台进程，随后即可连接组网。"
              : needLogin
                ? "组网服务已就绪，请点击「浏览器登录」完成账号授权上线。"
                : backend === "NoState"
                  ? "组网服务已就绪（未连接）。打开右侧「连接」开关即可上线。"
                  : status
                    ? `${status.selfHost || "本机"} · ${status.selfDns || "未启用 MagicDNS"}${status.selfIps[0] ? ` · ${status.selfIps[0]}` : ""}`
                    : "正在读取本机组网状态…"}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5">
            <Label
              htmlFor={switchId}
              className="cursor-pointer text-xs font-medium text-foreground"
            >
              连接
            </Label>
            <Switch
              id={switchId}
              checked={optimisticRunning}
              disabled={daemonDown || needLogin || toggling || pending}
              onCheckedChange={(want) => {
                startTransition(async () => {
                  setOptimisticRunning(want);
                  try {
                    await onToggle(want);
                  } catch {
                    /* App 层统一展示错误 Toast，此处捕获避免 Unhandled Rejection */
                  }
                });
              }}
            />
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={refreshing}
            onClick={() => void onRefresh()}
          >
            {!refreshing ? <RefreshCw /> : null}
            刷新
          </Button>
        </div>
      </div>
    </div>
  );
}
