import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  LogIn,
  Maximize2,
  Moon,
  Power,
  RefreshCw,
  Sun,
  Zap,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InlineCode } from "@/components/ui/code";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { safeOpenUrl } from "@/lib/desktop";
import type { PageId } from "@/lib/pages";
import type { StatusView } from "@/lib/tailscaleTypes";
import { formatRateBps, type TelemetrySnapshot } from "@/lib/telemetry";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { cn } from "@/lib/utils";

interface TrayHeroHeaderProps {
  status: StatusView | null;
  telemetry: TelemetrySnapshot;
  busyKey: string | null;
  punchFeedback: string | null;
  authUrl?: string;
  onToggleRunning: (want: boolean) => void;
  onWakeService: () => void;
  onLogin: () => void;
  onRefresh: () => void;
  onBatchDirect: () => void;
  onOpenPage: (page?: PageId | null) => void;
}

export function TrayHeroHeader({
  status,
  telemetry,
  busyKey,
  punchFeedback,
  authUrl = "",
  onToggleRunning,
  onWakeService,
  onLogin,
  onRefresh,
  onBatchDirect,
  onOpenPage,
}: TrayHeroHeaderProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"self-ip" | "auth-url">();

  const running = status?.backendState === "Running";
  const needsLogin =
    status !== null &&
    (status.backendState === "NeedsLogin" ||
      status.prefs.loggedOut ||
      Boolean(status.authUrl));
  const selfIp = status?.selfIps[0] ?? "";
  const selfHost = status?.selfHost || "本机节点";

  const directCount = status?.pathSummary.direct ?? 0;
  const peerRelayCount = status?.pathSummary.peerRelay ?? 0;
  const derpCount = status?.pathSummary.derp ?? 0;
  const activeTunnels = directCount + peerRelayCount + derpCount;
  const directPct =
    activeTunnels > 0
      ? Math.round(((directCount + peerRelayCount) / activeTunnels) * 100)
      : running
        ? 100
        : 0;

  const tone = !status
    ? "offline"
    : running
      ? derpCount > 0
        ? "relay"
        : "direct"
      : needsLogin
        ? "login"
        : "stopped";

  return (
    <header className="shrink-0 border-b border-border/80 bg-card/65 px-3.5 pt-3 pb-3">
      {/* 顶部品牌栏与窗口快捷工具 */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/12 text-primary">
            <span className="text-[12px] leading-snug font-bold tracking-tight">
              TC
            </span>
            <span
              className={cn(
                "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background",
                tone === "direct" && "bg-emerald-500",
                tone === "relay" && "bg-amber-500",
                tone === "login" && "bg-sky-500",
                (tone === "offline" || tone === "stopped") && "bg-slate-400",
              )}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13.5px] leading-snug font-semibold text-foreground">
                TailCN 控制中心
              </span>
              <Badge
                variant="outline"
                className={cn(
                  "h-5 px-1.5 text-[10.5px]",
                  tone === "direct" &&
                    "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
                  tone === "relay" &&
                    "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-400",
                  tone === "login" &&
                    "border-sky-500/35 bg-sky-500/12 text-sky-600 dark:text-sky-400",
                  (tone === "offline" || tone === "stopped") &&
                    "border-border bg-muted text-muted-foreground",
                )}
              >
                {!status
                  ? "服务未运行"
                  : running
                    ? derpCount > 0
                      ? "含中继链路"
                      : "直连畅通"
                    : needsLogin
                      ? "待登录授权"
                      : "组网已断开"}
              </Badge>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={onRefresh}
                disabled={busyKey === "refresh"}
                aria-label="立即刷新状态"
              >
                <RefreshCw
                  className={cn(
                    "size-3.5",
                    busyKey === "refresh" && "animate-spin",
                  )}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>刷新组网状态</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() =>
                  setTheme(resolvedTheme === "dark" ? "light" : "dark")
                }
                aria-label="切换明暗主题"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="size-3.5" />
                ) : (
                  <Moon className="size-3.5" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>切换明暗外观</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => onOpenPage("overview")}
                aria-label="展开主控制台"
              >
                <Maximize2 className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>打开主控制台</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* 本机身份、实时吞吐与主电源开关卡片 */}
      <div
        className={cn(
          "rounded-xl border p-2.5 transition-colors",
          tone === "direct" && "border-emerald-500/30 bg-emerald-500/[0.06]",
          tone === "relay" && "border-amber-500/30 bg-amber-500/[0.06]",
          tone === "login" && "border-sky-500/30 bg-sky-500/[0.06]",
          (tone === "offline" || tone === "stopped") &&
            "border-border bg-muted/45",
        )}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] leading-snug font-semibold text-foreground">
              {status ? selfHost : "组网服务未就绪"}
            </div>
            {selfIp ? (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <InlineCode className="px-1.5 py-0 text-[11.5px]">{selfIp}</InlineCode>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="size-5"
                      onClick={() =>
                        void copyWithFeedback(selfIp, "self-ip", "已复制本机虚拟 IP")
                      }
                      aria-label="复制本机虚拟 IP"
                    >
                      {copiedKey === "self-ip" ? (
                        <Check className="size-3 text-emerald-500" />
                      ) : (
                        <Copy className="size-3 text-muted-foreground" />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>复制本机虚拟 IP</TooltipContent>
                </Tooltip>
              </div>
            ) : (
              <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                {!status
                  ? "点击右侧一键唤醒后台内嵌内核服务"
                  : needsLogin
                    ? "完成浏览器身份验证后自动分配组网地址"
                    : "开启开关即可接入零信任私有组网"}
              </p>
            )}
          </div>

          <div className="shrink-0">
            {!status ? (
              <Button
                size="sm"
                onClick={onWakeService}
                disabled={busyKey === "wake"}
                className="gap-1.5"
              >
                {busyKey === "wake" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Power className="size-3.5" />
                )}
                唤醒服务
              </Button>
            ) : needsLogin ? (
              <Button
                size="sm"
                onClick={onLogin}
                disabled={busyKey === "login"}
                className="gap-1.5"
              >
                {busyKey === "login" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <LogIn className="size-3.5" />
                )}
                立即登录
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                {busyKey === "toggle" && (
                  <Loader2 className="size-3.5 animate-spin text-primary" />
                )}
                <Switch
                  checked={running}
                  disabled={busyKey === "toggle"}
                  onCheckedChange={(checked) => onToggleRunning(checked)}
                  aria-label="切换组网连接开关"
                />
              </div>
            )}
          </div>
        </div>

        {/* 实时上下行速率与直连健康度条 */}
        {running && status && (
          <div className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2">
            <div className="flex items-center justify-between gap-2 text-[11px] leading-snug">
              <div className="flex items-center gap-2.5 font-mono text-muted-foreground">
                <span className="inline-flex items-center gap-0.5">
                  <ArrowDown className="size-3 text-emerald-500" />
                  {formatRateBps(telemetry.rxBps)}
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <ArrowUp className="size-3 text-sky-500" />
                  {formatRateBps(telemetry.txBps)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">
                  直连 <strong className="text-foreground">{directCount}</strong>
                  {peerRelayCount > 0 && ` · 节点中继 ${peerRelayCount}`}
                  {derpCount > 0 && (
                    <span className="text-amber-600 dark:text-amber-400">
                      {` · 中继 ${derpCount}`}
                    </span>
                  )}
                </span>
                {derpCount > 0 ? (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={onBatchDirect}
                    disabled={busyKey === "batch-direct"}
                    className="h-5 gap-1 border-amber-500/40 bg-amber-500/12 px-1.5 text-[10.5px] text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                  >
                    {busyKey === "batch-direct" ? (
                      <Loader2 className="size-2.5 animate-spin" />
                    ) : (
                      <Zap className="size-2.5" />
                    )}
                    切直连
                  </Button>
                ) : (
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {directPct}%
                  </span>
                )}
              </div>
            </div>

            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
              {activeTunnels > 0 ? (
                <>
                  <div
                    className="bg-emerald-500 transition-all duration-300"
                    style={{
                      width: `${(directCount / activeTunnels) * 100}%`,
                    }}
                  />
                  <div
                    className="bg-indigo-500 transition-all duration-300"
                    style={{
                      width: `${(peerRelayCount / activeTunnels) * 100}%`,
                    }}
                  />
                  <div
                    className="bg-amber-500 transition-all duration-300"
                    style={{
                      width: `${(derpCount / activeTunnels) * 100}%`,
                    }}
                  />
                </>
              ) : (
                <div className="w-full bg-emerald-500/45" />
              )}
            </div>
          </div>
        )}

        {(punchFeedback || (authUrl && !running)) && (
          <div className="mt-2 space-y-1.5 border-t border-border/60 pt-2">
            {punchFeedback && (
              <div className="text-[11px] leading-snug font-medium text-primary break-words">
                {punchFeedback}
              </div>
            )}
            {authUrl && !running && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="xs"
                  className="h-6 gap-1 px-2 text-[11px]"
                  onClick={() => void safeOpenUrl(authUrl)}
                >
                  <ExternalLink className="size-3" />
                  打开授权页
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  className="h-6 gap-1 px-2 text-[11px]"
                  onClick={() =>
                    void copyWithFeedback(authUrl, "auth-url", "已复制登录链接")
                  }
                >
                  {copiedKey === "auth-url" ? (
                    <Check className="size-3 text-emerald-500" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  {copiedKey === "auth-url" ? "已复制" : "复制链接"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
