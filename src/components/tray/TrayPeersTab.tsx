import { useMemo, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  Loader2,
  Monitor,
  Search,
  Terminal,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PageId } from "@/lib/pages";
import type { PeerView, QuickConnectKind } from "@/lib/tailscaleTypes";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { cn } from "@/lib/utils";

interface TrayPeersTabProps {
  peers: PeerView[];
  running: boolean;
  busyPeerId: string | null;
  peerFeedback: Record<string, string>;
  onUpgradeDirect: (peer: PeerView) => void;
  onPingPeer: (peer: PeerView) => void;
  onQuickConnect: (kind: QuickConnectKind, target: string) => void;
  onOpenPage: (page: PageId) => void;
}

function pathMeta(kind: string) {
  switch (kind) {
    case "direct":
      return {
        label: "直连",
        rail: "border-l-emerald-500",
        badge:
          "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
      };
    case "peer-relay":
      return {
        label: "节点中继",
        rail: "border-l-indigo-500",
        badge:
          "border-indigo-500/35 bg-indigo-500/12 text-indigo-600 dark:text-indigo-400",
      };
    case "derp":
      return {
        label: "DERP 中继",
        rail: "border-l-amber-500",
        badge:
          "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-400",
      };
    default:
      return {
        label: "空闲",
        rail: "border-l-slate-400/60",
        badge: "border-border bg-muted text-muted-foreground",
      };
  }
}

export function TrayPeersTab({
  peers,
  running,
  busyPeerId,
  peerFeedback,
  onUpgradeDirect,
  onPingPeer,
  onQuickConnect,
  onOpenPage,
}: TrayPeersTabProps) {
  const [query, setQuery] = useState("");
  const { copiedKey, copyWithFeedback } = useCopyFeedback<string>();

  const filtered = useMemo(() => {
    const onlinePeers = peers.filter((p) => p.online);
    const q = query.trim().toLowerCase();
    if (!q) return onlinePeers;
    return onlinePeers.filter(
      (p) =>
        p.hostname.toLowerCase().includes(q) ||
        p.dnsName.toLowerCase().includes(q) ||
        p.os.toLowerCase().includes(q) ||
        p.ips.some((ip) => ip.toLowerCase().includes(q)),
    );
  }, [peers, query]);

  if (!running) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-[13px] leading-snug font-medium text-foreground">
          组网当前处于未连接状态
        </p>
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">
          开启上方组网开关或唤醒组网服务后，这里会实时列出所有在线节点并支持一键打洞切直连、复制地址与发起远程连接。
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3.5 pt-2 pb-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索在线节点名、虚拟 IP 或操作系统…"
            className="h-7 min-h-7 pl-8 text-[12px]"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3.5 py-1.5">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
            <p className="text-[12.5px] leading-snug font-medium text-muted-foreground">
              {query.trim() ? "没有匹配的在线节点" : "当前组网暂无其他在线设备"}
            </p>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onOpenPage("devices")}
              className="mt-2"
            >
              打开完整网络设备页查看离线节点
            </Button>
          </div>
        ) : (
          filtered.map((peer) => {
            const ip = peer.ips[0] ?? "";
            const name = peer.hostname || peer.dnsName.split(".")[0] || ip;
            const meta = pathMeta(peer.pathKind);
            const isBusy = busyPeerId === peer.id;
            const note = peerFeedback[peer.id];
            const isWin = peer.os.toLowerCase().includes("windows");

            return (
              <div
                key={peer.id}
                className={cn(
                  "rounded-lg border border-border/85 border-l-[3px] bg-card px-2.5 py-2 transition-colors hover:border-primary/35",
                  meta.rail,
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] leading-snug font-semibold text-foreground">
                        {name}
                      </span>
                      {peer.os && (
                        <span className="shrink-0 rounded bg-muted px-1 py-0.2 text-[10px] leading-snug text-muted-foreground">
                          {peer.os}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className="truncate font-mono text-[11px] leading-snug text-muted-foreground">
                        {ip || "无 IPv4"}
                      </span>
                      {note && (
                        <span className="truncate text-[10.5px] leading-snug font-medium text-primary">
                          · {note}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Badge
                      variant="outline"
                      className={cn("h-5 px-1.5 text-[10px]", meta.badge)}
                    >
                      {meta.label}
                    </Badge>

                    {ip && peer.pathKind === "derp" ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => onUpgradeDirect(peer)}
                            className="h-6 gap-0.5 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10.5px] text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Zap className="size-3" />
                            )}
                            切直连
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>主动发起 Disco 打洞切换为直连</TooltipContent>
                      </Tooltip>
                    ) : (
                      ip && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              disabled={isBusy}
                              onClick={() => onPingPeer(peer)}
                              aria-label="测量节点延迟"
                            >
                              {isBusy ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Activity className="size-3" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>探测实时组网延迟</TooltipContent>
                        </Tooltip>
                      )
                    )}

                    {ip && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() =>
                              void copyWithFeedback(ip, `peer-${peer.id}`, `已复制 ${name} 地址`)
                            }
                            aria-label="复制节点 IP"
                          >
                            {copiedKey === `peer-${peer.id}` ? (
                              <Check className="size-3 text-emerald-500" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>复制虚拟 IP</TooltipContent>
                      </Tooltip>
                    )}

                    {ip && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() =>
                              onQuickConnect(isWin ? "rdp" : "ssh", ip)
                            }
                            aria-label={isWin ? "发起远程桌面" : "发起 SSH 终端"}
                          >
                            {isWin ? (
                              <Monitor className="size-3" />
                            ) : (
                              <Terminal className="size-3" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {isWin ? "唤起远程桌面 (RDP)" : "唤起 SSH 终端会话"}
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
