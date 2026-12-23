import {
  Check,
  Compass,
  FolderSync,
  Globe,
  HardDrive,
  Loader2,
  Network,
  Power,
  Radar,
  Route,
  Send,
  Share2,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Stethoscope,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { PageId } from "@/lib/pages";
import type { BoolPrefFlag, PeerView, StatusView } from "@/lib/tailscaleTypes";
import { cn } from "@/lib/utils";

interface TrayExitTabProps {
  status: StatusView | null;
  busyKey: string | null;
  onSelectExitNode: (target: string | null) => void;
  onAutoExitNode: () => void;
  onTogglePref: (flag: BoolPrefFlag, next: boolean) => void;
  onOpenPage: (page: PageId) => void;
}

export function TrayExitTab({
  status,
  busyKey,
  onSelectExitNode,
  onAutoExitNode,
  onTogglePref,
  onOpenPage,
}: TrayExitTabProps) {
  const exitPeers = (status?.peers ?? []).filter((p) => p.exitNodeOption);
  const activePeer = exitPeers.find((p) => p.exitNode);
  const hasExit = Boolean(
    activePeer || status?.prefs.exitNodeId || status?.prefs.exitNodeIp,
  );

  return (
    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-2">
      <div className="space-y-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={!status || busyKey === "exit"}
          onClick={() => onSelectExitNode(null)}
          className={cn(
            "h-auto w-full justify-between px-3 py-2 text-left",
            !hasExit && "border-primary/45 bg-primary/[0.08]",
          )}
        >
          <span className="flex items-center gap-2">
            <Compass className="size-3.5 text-primary" />
            <span className="text-[12.5px] leading-snug font-medium">
              不使用出口节点（本机直出）
            </span>
          </span>
          {!hasExit && <Check className="size-3.5 text-primary" />}
        </Button>

        <Button
          variant="outline"
          size="sm"
          disabled={!status || busyKey === "exit-auto"}
          onClick={onAutoExitNode}
          className="h-auto w-full justify-between px-3 py-2 text-left"
        >
          <span className="flex items-center gap-2">
            {busyKey === "exit-auto" ? (
              <Loader2 className="size-3.5 animate-spin text-primary" />
            ) : (
              <Sparkles className="size-3.5 text-amber-500" />
            )}
            <span className="text-[12.5px] leading-snug font-medium">
              自动推荐并切换至最低延迟出口节点
            </span>
          </span>
        </Button>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between px-0.5 text-[11px] leading-snug text-muted-foreground">
          <span>可用出口节点 ({exitPeers.length})</span>
          <Button
            variant="ghost"
            size="xs"
            className="h-5 px-1.5 text-[11px]"
            onClick={() => onOpenPage("exit")}
          >
            高级分流设置
          </Button>
        </div>

        {exitPeers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11.5px] leading-relaxed text-muted-foreground">
            当前组网内尚无宣告出口能力的设备
          </div>
        ) : (
          exitPeers.map((peer: PeerView) => {
            const ip = peer.ips[0] ?? "";
            const label = peer.hostname || ip;
            return (
              <Button
                key={peer.id}
                variant="outline"
                size="sm"
                disabled={!peer.online || !ip || busyKey === "exit"}
                onClick={() => onSelectExitNode(ip)}
                className={cn(
                  "h-auto w-full justify-between px-2.5 py-1.5 text-left",
                  peer.exitNode && "border-emerald-500/45 bg-emerald-500/[0.08]",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate text-[12.5px] leading-snug font-medium">
                      {label}
                    </span>
                  </div>
                  <div className="mt-0.5 pl-5 font-mono text-[10.5px] text-muted-foreground">
                    {ip} · {peer.online ? "在线" : "离线"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                    {peer.pathKind === "direct" ? "直连" : "中继"}
                  </Badge>
                  {peer.exitNode && (
                    <Check className="size-3.5 text-emerald-500" />
                  )}
                </div>
              </Button>
            );
          })
        )}
      </div>

      {status && (
        <div className="space-y-1.5 rounded-xl border border-border/80 bg-card p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] leading-snug text-foreground">
              允许访问本机局域网
            </span>
            <Switch
              size="sm"
              checked={status.prefs.exitNodeAllowLanAccess}
              disabled={busyKey !== null}
              onCheckedChange={(v) =>
                onTogglePref("exit-node-allow-lan-access", v)
              }
            />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-1.5">
            <span className="text-[12px] leading-snug text-foreground">
              将本机设为出口节点
            </span>
            <Switch
              size="sm"
              checked={status.prefs.advertiseExitNode}
              disabled={busyKey !== null}
              onCheckedChange={(v) => onTogglePref("advertise-exit-node", v)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface TrayQuickControlTabProps {
  status: StatusView | null;
  busyKey: string | null;
  onTogglePref: (flag: BoolPrefFlag, next: boolean) => void;
  onWakeService: () => void;
  onStopService: () => void;
  onOpenPage: (page: PageId) => void;
}

export function TrayQuickControlTab({
  status,
  busyKey,
  onTogglePref,
  onWakeService,
  onStopService,
  onOpenPage,
}: TrayQuickControlTabProps) {
  const prefs = status?.prefs;
  const tiles: Array<{
    flag: BoolPrefFlag;
    title: string;
    sub: string;
    active: boolean;
    icon: typeof Network;
    warn?: boolean;
  }> = [
    {
      flag: "accept-dns",
      title: "组网 DNS (MagicDNS)",
      sub: prefs?.corpDns ? "域名解析已开启" : "已关闭主机名解析",
      active: Boolean(prefs?.corpDns),
      icon: Network,
    },
    {
      flag: "accept-routes",
      title: "接受子网路由",
      sub: prefs?.routeAll ? "已挂载内网路由段" : "仅访问单节点 IP",
      active: Boolean(prefs?.routeAll),
      icon: Route,
    },
    {
      flag: "shields-up",
      title: "阻止传入连接 (Shields Up)",
      sub: prefs?.shieldsUp ? "严格阻断外部主动入站" : "允许组网节点互访",
      active: Boolean(prefs?.shieldsUp),
      icon: ShieldAlert,
      warn: true,
    },
    {
      flag: "unattended",
      title: "无人值守运行",
      sub: prefs?.unattended ? "注销后保持后台常驻" : "随当前桌面会话启停",
      active: Boolean(prefs?.unattended),
      icon: Shield,
    },
  ];

  const launchers: Array<{
    page: PageId;
    label: string;
    icon: typeof Zap;
  }> = [
    { page: "direct", label: "直连攻坚", icon: Zap },
    { page: "topology", label: "拓扑雷达", icon: Radar },
    { page: "files", label: "文件快传", icon: Send },
    { page: "drive", label: "共享网盘", icon: HardDrive },
    { page: "serve", label: "组网服务分享 (Serve)", icon: Share2 },
    { page: "tools", label: "网络体检", icon: Stethoscope },
  ];

  return (
    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-2">
      {/* Windows 11 快捷控制中心风格 2x2 磁贴 */}
      <div className="grid grid-cols-2 gap-1.5">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <Button
              key={t.flag}
              variant="outline"
              disabled={!status || busyKey !== null}
              onClick={() => onTogglePref(t.flag, !t.active)}
              className={cn(
                "h-auto flex-col items-start justify-between gap-1.5 rounded-xl p-2.5 text-left",
                t.active &&
                  !t.warn &&
                  "border-primary/45 bg-primary/[0.10] hover:bg-primary/[0.14]",
                t.active &&
                  t.warn &&
                  "border-amber-500/45 bg-amber-500/[0.12] hover:bg-amber-500/[0.16]",
              )}
            >
              <div className="flex w-full items-center justify-between">
                <Icon
                  className={cn(
                    "size-4",
                    t.active
                      ? t.warn
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-primary"
                      : "text-muted-foreground",
                  )}
                />
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-medium",
                    t.active
                      ? t.warn
                        ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                        : "bg-primary/20 text-primary"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {t.active ? "已开启" : "已关闭"}
                </span>
              </div>
              <div className="w-full min-w-0">
                <div className="truncate text-[12px] leading-snug font-semibold text-foreground">
                  {t.title}
                </div>
                <div className="truncate text-[10.5px] leading-snug text-muted-foreground">
                  {t.sub}
                </div>
              </div>
            </Button>
          );
        })}
      </div>

      {/* 功能工作台一键直达矩阵 */}
      <div className="space-y-1">
        <div className="px-0.5 text-[11px] leading-snug font-medium text-muted-foreground">
          功能工作台直达
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {launchers.map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.page}
                variant="outline"
                size="xs"
                onClick={() => onOpenPage(item.page)}
                className="h-8 justify-start gap-1.5 px-2 text-[11.5px]"
              >
                <Icon className="size-3.5 shrink-0 text-primary" />
                <span className="truncate">{item.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* 后台组网服务守护控制 */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-2.5 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <FolderSync className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate text-[11.5px] leading-snug font-medium text-foreground">
            后台组网服务：{status ? "运行就绪" : "未启动"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!status ? (
            <Button
              size="xs"
              disabled={busyKey === "wake"}
              onClick={onWakeService}
              className="gap-1"
            >
              {busyKey === "wake" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Power className="size-3" />
              )}
              启动组网服务
            </Button>
          ) : (
            <Button
              variant="outline"
              size="xs"
              disabled={busyKey === "stop-svc"}
              onClick={onStopService}
              className="gap-1 text-muted-foreground hover:text-destructive"
            >
              {busyKey === "stop-svc" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Square className="size-3" />
              )}
              停止服务
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
