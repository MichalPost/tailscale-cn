import { useId, useOptimistic, useTransition } from "react";
import { ArrowUpRight, RefreshCw, Zap } from "lucide-react";
import { StatusDot, SurfaceAction } from "@/components/console/ActionPrimitives";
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
  initializing = false,
  onRefresh,
  onToggle,
  onDrillDevices,
  onNavigateExit,
  onNavigateDirect,
}: {
  status: StatusView | null;
  refreshing: boolean;
  toggling: boolean;
  initializing?: boolean;
  onRefresh: () => void | Promise<unknown>;
  onToggle: (want: boolean) => void | Promise<unknown>;
  onDrillDevices?: (filter: DeviceDrillFilter) => void;
  onNavigateExit?: () => void;
  onNavigateDirect?: () => void;
}) {
  const switchId = useId();
  const backend = status?.backendState;
  const daemonDown = !initializing && !status;
  const needLogin = backend === "NeedsLogin" || !!status?.prefs.loggedOut;
  const running = backend === "Running";

  const [optimisticRunning, setOptimisticRunning] = useOptimistic(
    running,
    (_current: boolean, next: boolean) => next,
  );
  const [pending, startTransition] = useTransition();

  const online = status?.pathSummary.online ?? 0;
  const direct = status?.pathSummary.direct ?? 0;
  const derp = status?.pathSummary.derp ?? 0;
  const peerRelay = status?.pathSummary.peerRelay ?? 0;
  const exitDisplay = resolveExitNodeDisplay(status);

  const stateBadgeVariant = daemonDown
    ? "destructive"
    : initializing && !status
      ? "neutral"
      : optimisticRunning
        ? "success"
        : needLogin || backend === "NoState"
          ? "warning"
          : "neutral";

  return (
    <div className="@container/strip rounded-lg border border-border bg-card px-4 py-3.5 bento-card">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {onDrillDevices ? (
              <SurfaceAction
                hint="点击查看全部在线设备"
                onClick={() => onDrillDevices("online")}
                className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-semibold text-foreground tabular-nums transition-colors hover:bg-muted"
              >
                <StatusDot
                  tone={optimisticRunning ? "online" : "offline"}
                  pulse={optimisticRunning}
                />
                {online} 台在线
              </SurfaceAction>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                <StatusDot
                  tone={optimisticRunning ? "online" : "offline"}
                  pulse={optimisticRunning}
                />
                {online} 台在线
              </span>
            )}

            <span className="text-muted-foreground/50">·</span>

            <SurfaceAction
              hint="点击查看当前已建立直连的节点"
              onClick={() => onDrillDevices?.("direct")}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-success tabular-nums transition-colors hover:bg-success-subtle"
            >
              {direct} 条直连
            </SurfaceAction>

            <span className="text-muted-foreground/50">·</span>

            {onDrillDevices ? (
              <SurfaceAction
                hint="点击筛选当前走 DERP 中继的节点"
                onClick={() => onDrillDevices("derp")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums transition-colors",
                  derp > 0
                    ? "bg-warning-subtle font-semibold text-warning hover:opacity-90"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {derp} 条走 DERP 中继
                {derp > 0 ? <ArrowUpRight className="size-3" /> : null}
              </SurfaceAction>
            ) : (
              <span
                className={cn(
                  "tabular-nums",
                  derp > 0 ? "font-semibold text-warning" : "text-muted-foreground",
                )}
              >
                {derp} 条走 DERP 中继
              </span>
            )}

            {derp > 0 && onNavigateDirect ? (
              <SurfaceAction
                hint="前往「直连攻坚」执行并发 Disco 打洞升级为直连"
                onClick={onNavigateDirect}
                className="inline-flex items-center gap-1 rounded-md border border-warning/45 bg-warning-subtle px-2 py-0.5 text-xs font-semibold text-warning transition-colors hover:opacity-90"
              >
                <Zap className="size-3 shrink-0" />
                一键切直连
              </SurfaceAction>
            ) : null}

            {peerRelay > 0 ? (
              <>
                <span className="text-muted-foreground/50">·</span>
                <SurfaceAction
                  hint="点击查看走节点中继的设备"
                  onClick={() => onDrillDevices?.("peer-relay")}
                  className="inline-flex items-center gap-1 rounded-md bg-info-subtle px-1.5 py-0.5 text-xs font-medium text-info tabular-nums"
                >
                  {peerRelay} 条节点中继
                </SurfaceAction>
              </>
            ) : null}

            <span className="text-muted-foreground/50">·</span>

            {onNavigateExit ? (
              <SurfaceAction
                hint="点击切换或清除互联网出口节点"
                onClick={onNavigateExit}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                出口{" "}
                <span className="font-medium text-foreground">{exitDisplay}</span>
              </SurfaceAction>
            ) : (
              <span className="text-muted-foreground">
                出口{" "}
                <span className="font-medium text-foreground">{exitDisplay}</span>
              </span>
            )}

            <span className="text-muted-foreground/50">·</span>

            <Badge variant={stateBadgeVariant}>
              {initializing && !status
                ? "检测中"
                : `本机 ${backendStateLabel(backend)}`}
            </Badge>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground break-words">
            {initializing && !status
              ? "正在读取本机组网状态…"
              : daemonDown
                ? "组网服务未运行。请先点击上方横幅「启动服务」拉起后台进程，随后即可连接组网。"
                : needLogin
                  ? "组网服务已就绪，请点击「浏览器登录」完成账号授权上线。"
                  : backend === "NoState"
                    ? "组网服务已就绪（未连接）。打开右侧「连接」开关即可上线。"
                    : status
                      ? `${status.selfHost || "本机"} · ${status.selfDns || "未启用组网 DNS"}${status.selfIps[0] ? ` · ${status.selfIps[0]}` : ""}`
                      : "正在读取本机组网状态…"}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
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
              disabled={(initializing && !status) || daemonDown || needLogin || toggling || pending}
              onCheckedChange={(want: boolean) => {
                startTransition(async () => {
                  setOptimisticRunning(want);
                  try {
                    await onToggle(want);
                  } catch {
                    /* App 层统一展示错误提示 */
                  }
                });
              }}
            />
          </div>

          <Button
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
