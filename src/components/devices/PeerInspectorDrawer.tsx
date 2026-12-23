import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FolderOpen,
  Globe,
  Monitor,
  Radio,
  Send,
  ShieldCheck,
  Terminal,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { PathBadge } from "@/components/console/PathBadge";
import { PingSparkbar } from "@/components/devices/PingSparkbar";
import { PeerDirectUpgradeRow } from "@/components/direct/PeerDirectUpgradeRow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InlineCode } from "@/components/ui/code";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { safeOpenUrl } from "@/lib/desktop";
import type { PageId } from "@/lib/pages";
import {
  formatBytes,
  keyExpiryLabel,
  primaryPeerIp,
  tsApi,
  type PeerView,
  type PingResultView,
} from "@/lib/tailscale";
import { formatRateBps } from "@/lib/telemetry";
import { useCopyFeedback } from "@/lib/useCopyFeedback";

export function PeerInspectorDrawer({
  peer,
  open,
  derpNames = {},
  rate,
  onOpenChange,
  onUseExit,
  onNavigate,
  onRefresh,
}: {
  peer: PeerView | null;
  open: boolean;
  derpNames?: Record<string, string>;
  rate?: { rxBps: number; txBps: number };
  onOpenChange: (next: boolean) => void;
  onUseExit?: (target: string) => void;
  onNavigate?: (page: PageId) => void;
  onRefresh?: () => void;
}) {
  const [samples, setSamples] = useState<PingResultView[]>([]);
  const [probing, setProbing] = useState(false);
  const [whoisOut, setWhoisOut] = useState("");
  const [whoisBusy, setWhoisBusy] = useState(false);
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"ip4" | "ip6" | "dns">();

  useEffect(() => {
    setSamples([]);
    setWhoisOut("");
  }, [peer?.id]);

  if (!peer) return null;

  const ip4 = primaryPeerIp(peer);
  const ip6 = peer.ips.find((ip) => ip.includes(":")) || "";
  const isSelf = peer.pathKind === "self";
  const isWin = peer.os.toLowerCase().includes("windows");
  const relayCode = (peer.relay || "").toLowerCase();
  const relayCity = relayCode ? derpNames[relayCode] : "";
  const exp = keyExpiryLabel(peer.keyExpiry, peer.expired);

  const runBurstPing = async (rounds: number) => {
    const target = ip4 || peer.dnsName || peer.hostname;
    if (!target) return;
    setProbing(true);
    try {
      for (let i = 0; i < rounds; i += 1) {
        const res = await tsApi.pingDetailed(target);
        setSamples((prev) => [...prev.slice(-7), res]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setProbing(false);
    }
  };

  const runWhois = async () => {
    const target = ip4 || peer.dnsName || peer.hostname;
    if (!target) return;
    setWhoisBusy(true);
    try {
      setWhoisOut(await tsApi.whois(target));
    } catch (e) {
      setWhoisOut(e instanceof Error ? e.message : String(e));
    } finally {
      setWhoisBusy(false);
    }
  };

  const launchQuick = (kind: "rdp" | "ssh" | "smb") => {
    if (!ip4) return;
    tsApi
      .quickConnect(kind, ip4)
      .then((m) => toast.success(m))
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full max-w-md p-0">
        <SheetHeader className="border-b border-border px-4 py-3.5 pr-10">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="text-base break-all">
              {peer.hostname || peer.dnsName || "节点详情"}
            </SheetTitle>
            <Badge variant={peer.online ? "success" : "neutral"}>
              {peer.online ? "在线" : "离线"}
            </Badge>
            <PathBadge kind={peer.pathKind} />
          </div>
          <SheetDescription className="font-mono text-xs break-all">
            {peer.dnsName || ip4 || "未分配组网 DNS"}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1 px-4 py-3">
          <div className="space-y-4 pb-4 text-xs">
            {/* 一键直连动作矩阵 */}
            {!isSelf && peer.online && ip4 ? (
              <div className="space-y-2">
                <div className="font-semibold text-foreground">
                  一键节点快捷直连
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant={isWin ? "default" : "outline"}
                    onClick={() => launchQuick("rdp")}
                  >
                    <Monitor />
                    RDP 远程桌面
                  </Button>
                  <Button
                    size="sm"
                    variant={!isWin || peer.sshEnabled ? "default" : "outline"}
                    onClick={() => launchQuick("ssh")}
                  >
                    <Terminal />
                    SSH 终端登录
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => launchQuick("smb")}
                  >
                    <FolderOpen />
                    SMB 共享目录
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const host = peer.dnsName || ip4;
                      void safeOpenUrl(`http://${host}`);
                    }}
                  >
                    <Globe />
                    浏览器 HTTP
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {onNavigate ? (
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        onOpenChange(false);
                        onNavigate("files");
                      }}
                    >
                      <Send />
                      向该节点快传文件
                    </Button>
                  ) : null}
                  {peer.exitNodeOption && onUseExit ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={peer.exitNode}
                      onClick={() => onUseExit(ip4)}
                    >
                      {peer.exitNode ? "当前已是出口" : "切换为本机出口节点"}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* 主动 Disco 打洞切直连 + 连续延迟测速 */}
            {!isSelf ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    NAT 打洞切换直连与延迟测速
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      loading={probing}
                      disabled={!peer.online}
                      onClick={() => void runBurstPing(4)}
                    >
                      {!probing ? <Radio /> : null}
                      连续 Ping 4 次
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      loading={whoisBusy}
                      onClick={() => void runWhois()}
                    >
                      {!whoisBusy ? <UserCheck /> : null}
                      Whois 身份
                    </Button>
                  </div>
                </div>

                <PeerDirectUpgradeRow
                  peer={peer}
                  onUpgraded={onRefresh}
                  onNavigateDirect={
                    onNavigate
                      ? () => {
                          onOpenChange(false);
                          onNavigate("direct");
                        }
                      : undefined
                  }
                />

                <PingSparkbar samples={samples} />
                {whoisOut ? (
                  <ConsoleOutput
                    title="节点 Whois 身份与权限凭证"
                    value={whoisOut}
                    onClear={() => setWhoisOut("")}
                    maxHeightClass="max-h-40"
                  />
                ) : null}
              </div>
            ) : null}

            {/* 网络地址与加密套件 */}
            <div className="space-y-2 rounded-lg border border-border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  地址与 WireGuard 加密参数
                </span>
                {peer.isPostQuantum ? (
                  <Badge variant="info">
                    <ShieldCheck />
                    ML-KEM-768 后量子加密
                  </Badge>
                ) : null}
              </div>

              <div className="space-y-1.5 text-muted-foreground">
                {ip4 ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>组网 IPv4</span>
                    <span className="flex items-center gap-1.5">
                      <InlineCode>{ip4}</InlineCode>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label="复制 IPv4"
                        onClick={() =>
                          void copyWithFeedback(ip4, "ip4", `已复制 ${ip4}`)
                        }
                      >
                        {copiedKey === "ip4" ? <Check /> : <Copy />}
                      </Button>
                    </span>
                  </div>
                ) : null}

                {ip6 ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>组网 IPv6</span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <InlineCode className="max-w-44 truncate">{ip6}</InlineCode>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label="复制 IPv6"
                        onClick={() =>
                          void copyWithFeedback(ip6, "ip6", `已复制 ${ip6}`)
                        }
                      >
                        {copiedKey === "ip6" ? <Check /> : <Copy />}
                      </Button>
                    </span>
                  </div>
                ) : null}

                {peer.dnsName ? (
                  <div className="flex items-center justify-between gap-2">
                    <span>组网 DNS</span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <InlineCode className="max-w-44 truncate">
                        {peer.dnsName}
                      </InlineCode>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label="复制域名"
                        onClick={() =>
                          void copyWithFeedback(
                            peer.dnsName,
                            "dns",
                            `已复制 ${peer.dnsName}`,
                          )
                        }
                      >
                        {copiedKey === "dns" ? <Check /> : <Copy />}
                      </Button>
                    </span>
                  </div>
                ) : null}

                <div className="flex justify-between gap-2 pt-1">
                  <span>直连物理端点</span>
                  <span className="font-mono text-foreground break-all">
                    {peer.curAddr || "未建立 UDP 直连"}
                  </span>
                </div>

                <div className="flex justify-between gap-2">
                  <span>首选 DERP 中继</span>
                  <span className="font-medium text-foreground">
                    {relayCode
                      ? `${relayCode.toUpperCase()}${relayCity ? ` (${relayCity})` : ""}`
                      : "—"}
                  </span>
                </div>

                {peer.protocol ? (
                  <div className="flex justify-between gap-2">
                    <span>隧道协议版本</span>
                    <span className="font-mono text-foreground">
                      {peer.protocol}
                    </span>
                  </div>
                ) : null}

                {peer.location && (peer.location.country || peer.location.city) ? (
                  <div className="flex justify-between gap-2">
                    <span>出口地理位置</span>
                    <span className="text-foreground">
                      {[peer.location.country, peer.location.city]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                ) : null}

                <div className="flex justify-between gap-2">
                  <span>实时速率 / 累计</span>
                  <span className="text-foreground tabular-nums">
                    {rate
                      ? `↓ ${formatRateBps(rate.rxBps)} ↑ ${formatRateBps(rate.txBps)} · `
                      : ""}
                    共 {formatBytes(peer.rxBytes + peer.txBytes)}
                  </span>
                </div>

                {exp ? (
                  <div className="flex justify-between gap-2">
                    <span>节点密钥状态</span>
                    <Badge variant={peer.expired ? "destructive" : "warning"}>
                      {exp}
                    </Badge>
                  </div>
                ) : null}
              </div>
            </div>

            {/* 子网路由与标签 */}
            {(peer.primaryRoutes && peer.primaryRoutes.length > 0) ||
            peer.tags.length > 0 ? (
              <div className="space-y-2 rounded-lg border border-border bg-card p-3">
                <div className="font-semibold text-foreground">
                  承载子网路由与设备标签
                </div>
                {peer.primaryRoutes && peer.primaryRoutes.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {peer.primaryRoutes.map((cidr) => (
                      <Badge key={cidr} variant="info" className="font-mono">
                        路由 {cidr}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                {peer.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {peer.tags.map((t) => (
                      <Badge key={t} variant="neutral" className="font-mono">
                        {t}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
