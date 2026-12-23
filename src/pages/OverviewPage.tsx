import {
  Check,
  CloudCog,
  Copy,
  ExternalLink,
  HardDrive,
  LogIn,
  Network,
  Play,
  Power,
  Send,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import {
  ConclusionStrip,
  type DeviceDrillFilter,
} from "@/components/ConclusionStrip";
import {
  MetricTile,
  SurfaceAction,
} from "@/components/console/ActionPrimitives";
import { HealthAlertBanner } from "@/components/console/HealthAlertBanner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { ThroughputSparkline } from "@/components/console/ThroughputSparkline";
import { needsKernelHelp } from "@/components/KernelBanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { PageId } from "@/lib/pages";
import { type KernelInfo, type StatusView } from "@/lib/tailscale";
import type { TelemetrySnapshot } from "@/lib/telemetry";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { cn } from "@/lib/utils";

export function OverviewPage({
  status,
  kernel,
  telemetry,
  derpNames = {},
  refreshing,
  pendingAction,
  onRefresh,
  onToggle,
  onEnsureKernel,
  onLogin,
  onLogout,
  onOpenAdmin,
  onDrillDevices,
  onNavigate,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
  telemetry: TelemetrySnapshot;
  derpNames?: Record<string, string>;
  refreshing: boolean;
  pendingAction: string | null;
  onRefresh: () => void | Promise<unknown>;
  onToggle: (want: boolean) => void | Promise<unknown>;
  onEnsureKernel: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  onDrillDevices: (filter: DeviceDrillFilter) => void;
  onNavigate: (page: PageId) => void;
}) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"auth">();
  const sum = status?.pathSummary;
  const backend = status?.backendState;
  const kernelDown = needsKernelHelp(status, kernel) && !status;
  const isNoState = !kernelDown && backend === "NoState";
  const needAuth =
    !kernelDown &&
    (backend === "NeedsLogin" ||
      !!status?.prefs.loggedOut ||
      !!status?.authUrl);

  const primaryIp = status?.selfIps?.[0] || "";
  const relayCode = (status?.selfRelay || "").toLowerCase();
  const relayCity = relayCode ? derpNames[relayCode] : "";
  const pqPeersCount = (status?.peers || []).filter(
    (p) => p.online && p.isPostQuantum,
  ).length;

  return (
    <PageContainer wide>
      <PageHeader
        title="总览仪表盘"
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {status?.source ? (
              <Badge variant={status.source === "localapi" ? "success" : "neutral"}>
                {status.source === "localapi"
                  ? "Named Pipe 高速直连"
                  : "CLI 异步桥接"}
              </Badge>
            ) : null}
            {pqPeersCount > 0 ? (
              <Badge variant="info">
                <ShieldCheck />
                后量子加密 {pqPeersCount} 节点
              </Badge>
            ) : null}
          </div>
        }
        description="实时掌握本机组网连接状态、WireGuard 上下行吞吐曲线、直连 / DERP 路径健康分布与内核告警。"
      />

      <HealthAlertBanner
        warnings={status?.health}
        onNavigate={onNavigate}
      />

      <ConclusionStrip
        status={status}
        refreshing={refreshing}
        toggling={pendingAction === "toggle-running"}
        onRefresh={onRefresh}
        onToggle={onToggle}
        onDrillDevices={onDrillDevices}
        onNavigateExit={() => onNavigate("exit")}
      />

      {needAuth ? (
        <Card className="border-primary/35 bg-accent/35">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <p className="font-semibold text-foreground">等待登录授权</p>
              <p className="text-muted-foreground">
                将唤起系统默认浏览器完成身份验证，验证通过后本机自动上线加入组网。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {status?.authUrl ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void copyWithFeedback(
                      status.authUrl,
                      "auth",
                      "已复制浏览器登录验证链接",
                    )
                  }
                >
                  {copiedKey === "auth" ? <Check /> : <Copy />}
                  复制验证链接
                </Button>
              ) : null}
              <Button
                size="sm"
                loading={pendingAction === "auth-login"}
                onClick={onLogin}
              >
                {pendingAction !== "auth-login" ? <LogIn /> : null}
                浏览器登录
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : isNoState ? (
        <Card className="border-info/35 bg-info-subtle/50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <p className="font-semibold text-foreground">
                组网服务已就绪 · 尚未连接上线
              </p>
              <p className="text-muted-foreground">
                后台服务已正常运行，点击右侧「立即连接」恢复组网；若是首次使用请点击「浏览器登录」。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={pendingAction === "toggle-running"}
                onClick={() => void onToggle(true)}
              >
                {pendingAction !== "toggle-running" ? <Power /> : null}
                立即连接
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={pendingAction === "auth-login"}
                onClick={onLogin}
              >
                <LogIn />
                浏览器登录
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 @sm/page:grid-cols-2 @3xl/page:grid-cols-4">
        <MetricTile
          label="本机组网 IP"
          value={(status?.selfIps || []).join("\n") || "—"}
          copyValue={primaryIp || undefined}
          accentTone={primaryIp ? "primary" : "default"}
        />
        <MetricTile
          label="首选 DERP 中继枢纽"
          value={
            relayCode
              ? `${relayCode.toUpperCase()}${relayCity ? ` · ${relayCity}` : ""}`
              : "—"
          }
          subvalue="NAT 打洞信令与灾备中转"
        />
        <MetricTile
          label="组网 DNS (MagicDNS)"
          value={status?.magicDnsSuffix ? `*.${status.magicDnsSuffix}` : "未开启"}
          copyValue={status?.selfDns || undefined}
          subvalue={status?.currentTailnet?.name || "自动域名解析"}
        />
        <MetricTile
          label="运行内核与加密"
          value={(status?.version || kernel?.versionFile || "v1.106.7").split("\n")[0]}
          subvalue={
            pqPeersCount > 0
              ? `ML-KEM-768 抗量子活跃 (${pqPeersCount})`
              : "WireGuard ChaCha20-Poly1305"
          }
        />
      </div>

      <ThroughputSparkline
        samples={telemetry.samples}
        rxBps={telemetry.rxBps}
        txBps={telemetry.txBps}
        totalRxBytes={telemetry.totalRxBytes}
        totalTxBytes={telemetry.totalTxBytes}
      />

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>全网连接路径健康分布</CardTitle>
              <CardDescription>
                点击下方路径胶囊下钻至「网络设备」，或打开「组网拓扑雷达」查看空间拓扑图
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="neutral" className="tabular-nums">
                对端共 {status?.peers.length ?? 0} 台
              </Badge>
              <Button
                size="xs"
                variant="outline"
                onClick={() => onNavigate("topology")}
              >
                <Network />
                打开拓扑雷达
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
            <SegmentBar n={sum?.direct} total={sum?.online} className="bg-success" />
            <SegmentBar n={sum?.derp} total={sum?.online} className="bg-warning" />
            <SegmentBar n={sum?.peerRelay} total={sum?.online} className="bg-info" />
            <SegmentBar
              n={sum?.idle}
              total={sum?.online}
              className="bg-muted-foreground/35"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DrillChip
              dotClass="bg-success"
              label="直连"
              count={sum?.direct ?? 0}
              hint="点击查看已建立 WireGuard UDP 点对点直连的节点"
              onClick={() => onDrillDevices("direct")}
            />
            <DrillChip
              dotClass="bg-warning"
              label="DERP 中继"
              count={sum?.derp ?? 0}
              highlight={(sum?.derp ?? 0) > 0}
              hint="点击筛选当前走公共 DERP 中继的节点"
              onClick={() => onDrillDevices("derp")}
            />
            <DrillChip
              dotClass="bg-info"
              label="节点中继"
              count={sum?.peerRelay ?? 0}
              hint="点击筛选经由组网内 Peer Relay 转发的节点"
              onClick={() => onDrillDevices("peer-relay")}
            />
            <DrillChip
              dotClass="bg-muted-foreground/50"
              label="空闲"
              count={sum?.idle ?? 0}
              hint="在线但当前无活跃流量（发起访问时自动按需建链）"
              onClick={() => onDrillDevices("online")}
            />
            <DrillChip
              dotClass="bg-border"
              label="离线"
              count={sum?.offline ?? 0}
              hint="点击查看当前离线的历史注册设备"
              onClick={() => onDrillDevices("offline")}
            />
          </div>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader className="pb-1">
          <CardTitle>高频工作流直达</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {kernelDown ? (
            <Button
              size="sm"
              loading={pendingAction === "kernel-start"}
              onClick={onEnsureKernel}
            >
              <Play />
              启动组网服务
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => onNavigate("topology")}>
            <Network />
            拓扑雷达
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("files")}>
            <Send />
            拖拽快传
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("drive")}>
            <HardDrive />
            网盘挂载
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("tools")}>
            <Stethoscope />
            网络体检医生
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("cloud")}>
            <CloudCog />
            云端 ACL 工作台
          </Button>
          <Button size="sm" variant="outline" onClick={onOpenAdmin}>
            <ExternalLink />
            官方管理后台
          </Button>
          {status && !status.prefs.loggedOut && status.account.loginName ? (
            <InlineConfirmButton
              size="sm"
              variant="ghost"
              label="登出账号"
              confirmLabel="确认登出"
              loading={pendingAction === "auth-logout"}
              onConfirm={onLogout}
            />
          ) : (
            <Button
              size="sm"
              variant="secondary"
              loading={pendingAction === "auth-login"}
              onClick={onLogin}
            >
              <LogIn />
              浏览器登录
            </Button>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}

function SegmentBar({
  n,
  total,
  className,
}: {
  n?: number;
  total?: number;
  className: string;
}) {
  if (!n) return null;
  const denom = Math.max(total || 0, n, 1);
  const w = Math.min(100, (n / denom) * 100);
  return (
    <div className={cn("transition-all", className)} style={{ width: `${w}%` }} />
  );
}

function DrillChip({
  dotClass,
  label,
  count,
  highlight,
  hint,
  onClick,
}: {
  dotClass: string;
  label: string;
  count: number;
  highlight?: boolean;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <SurfaceAction
      hint={hint}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs leading-snug transition-colors",
        highlight
          ? "border-warning/40 bg-warning-subtle font-medium text-warning hover:opacity-90"
          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <span className={cn("size-2 rounded-full", dotClass)} aria-hidden />
      <span>{label}</span>
      <span className="font-semibold text-foreground tabular-nums">{count}</span>
    </SurfaceAction>
  );
}
