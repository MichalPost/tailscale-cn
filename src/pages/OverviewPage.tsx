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
  Zap,
} from "lucide-react";
import {
  ConclusionStrip,
  type DeviceDrillFilter,
} from "@/components/ConclusionStrip";
import { MetricTile } from "@/components/console/ActionPrimitives";
import { HealthAlertBanner } from "@/components/console/HealthAlertBanner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { ThroughputSparkline } from "@/components/console/ThroughputSparkline";
import { OverviewDirectBentoCard } from "@/components/direct/OverviewDirectBentoCard";
import { needsKernelHelp } from "@/components/KernelBanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { PageId } from "@/lib/pages";
import { safeOpenUrl } from "@/lib/desktop";
import { type KernelInfo, type StatusView } from "@/lib/tailscale";
import type { TelemetrySnapshot } from "@/lib/telemetry";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { toast } from "sonner";

export function OverviewPage({
  status,
  kernel,
  telemetry,
  derpNames = {},
  refreshing,
  pendingAction,
  initializing = false,
  authUrl = "",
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
  initializing?: boolean;
  authUrl?: string;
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
  const backend = status?.backendState;
  const effectiveAuthUrl = authUrl || status?.authUrl || "";
  const kernelDown = !initializing && needsKernelHelp(status, kernel) && !status;
  const isNoState = !kernelDown && backend === "NoState";
  const needAuth =
    !kernelDown &&
    (backend === "NeedsLogin" ||
      !!status?.prefs.loggedOut ||
      !!effectiveAuthUrl);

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
        description="实时掌握本机组网连接状态、WireGuard 上下行吞吐曲线、直连 / DERP 中继路径健康分布与内核告警。"
      />

      <HealthAlertBanner
        warnings={status?.health}
        onNavigate={onNavigate}
      />

      <ConclusionStrip
        status={status}
        refreshing={refreshing}
        toggling={pendingAction === "toggle-running"}
        initializing={initializing}
        onRefresh={onRefresh}
        onToggle={onToggle}
        onDrillDevices={onDrillDevices}
        onNavigateExit={() => onNavigate("exit")}
        onNavigateDirect={() => onNavigate("direct")}
      />

      {needAuth ? (
        <Card accent="primary" className="border-primary/35 bg-accent/35">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <p className="font-semibold text-foreground">等待登录授权</p>
              <p className="text-muted-foreground">
                将唤起系统默认浏览器完成身份验证，验证通过后本机自动上线加入组网。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {effectiveAuthUrl ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void safeOpenUrl(effectiveAuthUrl).catch((e) =>
                        toast.error(e instanceof Error ? e.message : String(e)),
                      )
                    }
                  >
                    <ExternalLink />
                    在浏览器中打开
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void copyWithFeedback(
                        effectiveAuthUrl,
                        "auth",
                        "已复制浏览器登录验证链接",
                      )
                    }
                  >
                    {copiedKey === "auth" ? <Check /> : <Copy />}
                    复制验证链接
                  </Button>
                </>
              ) : null}
              <Button
                size="sm"
                loading={pendingAction === "auth-login"}
                onClick={onLogin}
              >
                {pendingAction !== "auth-login" ? <LogIn /> : null}
                {pendingAction === "auth-login" ? "正在获取登录链接…" : "浏览器登录"}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : isNoState ? (
        <Card accent="info" className="border-info/35 bg-info-subtle/50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <p className="font-semibold text-foreground">
                组网服务已就绪 · 尚未连接上线
              </p>
              <p className="text-muted-foreground">
                {!status?.prefs.loggedOut && status?.account.loginName
                  ? `已登录账号 ${status.account.loginName}，点击右侧「立即连接」恢复组网。`
                  : "组网服务已正常运行，点击右侧「立即连接」恢复组网；若是首次使用请点击「浏览器登录」。"}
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
          label="内嵌内核与加密"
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

      <OverviewDirectBentoCard
        status={status}
        pqPeersCount={pqPeersCount}
        onDrillDevices={onDrillDevices}
        onNavigate={onNavigate}
      />

      <Card size="sm" elevated>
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
          <Button size="sm" variant="default" onClick={() => onNavigate("direct")}>
            <Zap />
            直连攻坚
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("topology")}>
            <Network />
            拓扑雷达
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("files")}>
            <Send />
            文件快传
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("drive")}>
            <HardDrive />
            共享网盘
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("tools")}>
            <Stethoscope />
            网络体检医生
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("cloud")}>
            <CloudCog />
            云端访问控制策略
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
