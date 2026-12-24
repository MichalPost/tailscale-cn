import { Play, ShieldAlert, Square } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { KernelInfo, StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function needsKernelHelp(
  status: StatusView | null,
  kernel: KernelInfo | null,
): boolean {
  if (kernel != null && !kernel.ready) return true;
  if (
    kernel != null &&
    kernel.bundled &&
    kernel.daemonPath &&
    kernel.serviceImage &&
    !kernel.serviceOurs
  ) {
    return true;
  }
  if (
    kernel != null &&
    kernel.bundled &&
    kernel.serviceOurs &&
    kernel.firewallReady === false
  ) {
    return true;
  }
  return !status;
}

export function KernelBanner({
  status,
  kernel,
  pendingAction,
  initializing = false,
  onStartKernel,
  onStopKernel,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
  pendingAction: string | null;
  initializing?: boolean;
  onStartKernel: () => void;
  onStopKernel: () => void;
}) {
  if (initializing && !status && !kernel) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-xs text-muted-foreground">
        <span className="size-2 animate-pulse rounded-full bg-info" aria-hidden />
        <span>正在检测本地组网服务状态…</span>
      </div>
    );
  }

  const needsAction = needsKernelHelp(status, kernel);
  const externalService = !!(
    kernel?.ready &&
    kernel.bundled &&
    kernel.daemonPath &&
    kernel.serviceImage &&
    !kernel.serviceOurs
  );
  const firewallMissing = !!(
    kernel?.ready &&
    kernel.serviceOurs &&
    kernel.firewallReady === false
  );
  const starting = pendingAction === "kernel-start";
  const stopping = pendingAction === "kernel-stop";
  const busy = starting || stopping;

  // 当内核完全正常、归属本包且防火墙已就绪时，收纳为低干扰紧凑状态条，把视觉重心留给业务页面
  if (!needsAction && status) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="size-2 rounded-full bg-success" aria-hidden />
          <span className="font-medium text-foreground">组网服务运行中</span>
          {kernel?.bundled && kernel.versionFile ? (
            <Badge variant="neutral" className="font-mono">
              内核 v{kernel.versionFile}
            </Badge>
          ) : !kernel?.bundled ? (
            <Badge variant="neutral">系统服务模式</Badge>
          ) : null}
          {kernel?.localApiFast ? (
            <Badge variant="info">LocalAPI 直连</Badge>
          ) : null}
          {kernel?.firewallReady ? (
            <Badge variant="neutral">UDP 41641 直连已放行</Badge>
          ) : null}
        </div>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          loading={stopping}
          disabled={busy}
          onClick={onStopKernel}
        >
          {!stopping ? <Square className="size-3" /> : null}
          停止服务
        </Button>
      </div>
    );
  }

  const headline = externalService
    ? "检测到系统服务仍指向外部客户端"
    : firewallMissing
      ? "直连防火墙规则待补齐（UDP 41641）"
      : "组网服务尚未启动";

  const subtext = externalService
    ? `当前 Windows 服务映像为 ${kernel?.serviceImage}。点击「切换至内嵌服务」可一键重绑至 TailCN 内置内核，关闭官方客户端后也不会断连。`
    : firewallMissing
      ? "组网服务已运行，但尚未检测到 TailCN 的 UDP 41641 入站放行规则，可能导致连接退化为 DERP 中继。点击右侧按钮可一键自动补齐。"
      : kernel?.detail ||
        "点击「启动服务」将自动注册并拉起内嵌开源组网服务（首次或重绑时会请求一次管理员 UAC 授权）。";

  return (
    <div
      className={cn(
        "mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3",
        "border-warning/40 bg-warning-subtle/60",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5 text-xs">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">{headline}</span>
            {kernel?.bundled && kernel.wintunPresent === false ? (
              <Badge variant="destructive">缺少 wintun.dll</Badge>
            ) : null}
          </div>
          <p className="leading-relaxed text-muted-foreground text-pretty">
            {subtext}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          size="sm"
          loading={starting}
          disabled={busy}
          onClick={onStartKernel}
        >
          {!starting ? <Play className="size-3.5" /> : null}
          {externalService
            ? "切换至内嵌服务"
            : firewallMissing
              ? "一键修复防火墙"
              : "启动服务"}
        </Button>
        {kernel?.ready ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={stopping}
            disabled={busy}
            onClick={onStopKernel}
          >
            停止服务
          </Button>
        ) : null}
      </div>
    </div>
  );
}
