import {
  Check,
  Copy,
  ExternalLink,
  LogIn,
  Play,
  Power,
  Radar,
  Send,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  ConclusionStrip,
  type DeviceDrillFilter,
} from "@/components/ConclusionStrip";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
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
import { copyText } from "@/lib/errorReport";
import type { PageId } from "@/lib/pages";
import type { KernelInfo, StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function OverviewPage({
  status,
  kernel,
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
  const [copiedIp, setCopiedIp] = useState(false);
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

  return (
    <PageContainer>
      <PageHeader
        title="总览"
        description="实时掌握本机组网连接状态、直连 / DERP 中继健康分布与当前出口节点"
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
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void copyText(status.authUrl).then((ok) =>
                      ok
                        ? toast.success("已复制浏览器登录验证链接")
                        : toast.error("复制失败"),
                    )
                  }
                >
                  <Copy />
                  复制验证链接
                </Button>
              ) : null}
              <Button
                type="button"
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
                type="button"
                size="sm"
                loading={pendingAction === "toggle-running"}
                onClick={() => void onToggle(true)}
              >
                {pendingAction !== "toggle-running" ? <Power /> : null}
                立即连接
              </Button>
              <Button
                type="button"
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
        <Card size="sm">
          <CardContent className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>本机组网 IP</span>
              {primaryIp ? (
                <button
                  type="button"
                  onClick={() =>
                    void copyText(primaryIp).then((ok) => {
                      if (ok) {
                        setCopiedIp(true);
                        toast.success(`已复制 ${primaryIp}`);
                        window.setTimeout(() => setCopiedIp(false), 1500);
                      }
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-[11px] text-primary hover:bg-accent"
                >
                  {copiedIp ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copiedIp ? "已复制" : "复制"}
                </button>
              ) : null}
            </div>
            <div className="font-mono text-xs font-semibold text-foreground tabular-nums whitespace-pre-wrap break-all">
              {(status?.selfIps || []).join("\n") || "—"}
            </div>
          </CardContent>
        </Card>

        <KpiCard
          label="首选 DERP 区"
          value={status?.selfRelay ? status.selfRelay.toUpperCase() : "—"}
          mono
        />
        <KpiCard
          label="MagicDNS 域名后缀"
          value={status?.magicDnsSuffix ? `*.${status.magicDnsSuffix}` : "未开启"}
          mono
        />
        <KpiCard
          label="内核版本"
          value={
            (status?.version || kernel?.versionFile || "—").split("\n")[0] || "—"
          }
          mono
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>路径健康分布</CardTitle>
              <CardDescription>
                点击下方任一分类可直达「设备」页筛选排查
              </CardDescription>
            </div>
            <Badge variant="neutral" className="tabular-nums">
              对端共 {status?.peers.length ?? 0} 台
            </Badge>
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
              onClick={() => onDrillDevices("direct")}
            />
            <DrillChip
              dotClass="bg-warning"
              label="DERP 中继"
              count={sum?.derp ?? 0}
              highlight={(sum?.derp ?? 0) > 0}
              onClick={() => onDrillDevices("derp")}
            />
            <DrillChip
              dotClass="bg-info"
              label="节点中继 (Peer Relay)"
              count={sum?.peerRelay ?? 0}
              onClick={() => onDrillDevices("peer-relay")}
            />
            <DrillChip
              dotClass="bg-muted-foreground/50"
              label="在线空闲"
              count={sum?.idle ?? 0}
              onClick={() => onDrillDevices("online")}
            />
            <DrillChip
              dotClass="bg-border"
              label="离线"
              count={sum?.offline ?? 0}
              onClick={() => onDrillDevices("offline")}
            />
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            直连走 UDP 点对点加密隧道，延迟最低；若长期停留在 DERP 中继，请检查本机与对端 UDP
            41641 防火墙或前往「诊断与中继」运行网络体检。
          </p>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardHeader className="pb-1">
          <CardTitle>快捷操作</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {kernelDown ? (
            <Button
              type="button"
              size="sm"
              loading={pendingAction === "kernel-start"}
              onClick={onEnsureKernel}
            >
              <Play />
              启动组网服务
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigate("files")}
          >
            <Send />
            发送文件
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onNavigate("tools")}
          >
            <Radar />
            网络体检
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenAdmin}
          >
            <ExternalLink />
            官方网页控制台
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
              type="button"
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

function KpiCard({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1.5">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div
          className={cn(
            "text-xs font-semibold text-foreground break-all",
            mono && "font-mono tabular-nums",
          )}
        >
          {value}
        </div>
      </CardContent>
    </Card>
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
  return <div className={cn("transition-all", className)} style={{ width: `${w}%` }} />;
}

function DrillChip({
  dotClass,
  label,
  count,
  highlight,
  onClick,
}: {
  dotClass: string;
  label: string;
  count: number;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors",
        highlight
          ? "border-warning/40 bg-warning-subtle font-medium text-warning hover:opacity-90"
          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <span className={cn("size-2 rounded-full", dotClass)} aria-hidden />
      <span>{label}</span>
      <span className="font-semibold text-foreground tabular-nums">{count}</span>
    </button>
  );
}
