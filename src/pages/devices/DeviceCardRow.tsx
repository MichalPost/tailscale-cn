import { memo, useState } from "react";
import {
  Check,
  Copy,
  Monitor,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { StatusDot } from "@/components/console/ActionPrimitives";
import { PathBadge } from "@/components/console/PathBadge";
import { DirectTransitionChip } from "@/components/direct/DirectTransitionChip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Hint } from "@/components/ui/tooltip";
import {
  formatBytes,
  keyExpiryLabel,
  primaryPeerIp,
  tsApi,
  type DirectUpgradeResultView,
  type PeerView,
  type PingResultView,
} from "@/lib/tailscale";
import { formatRateBps } from "@/lib/telemetry";
import { useCopyFeedback } from "@/lib/useCopyFeedback";

export const DeviceCardRow = memo(function DeviceCardRow({
  peer,
  busy,
  derpNames = {},
  rate,
  onInspect,
  onUseExit,
  onRefresh,
}: {
  peer: PeerView;
  busy: boolean;
  derpNames?: Record<string, string>;
  rate?: { rxBps: number; txBps: number };
  onInspect: (peer: PeerView) => void;
  onUseExit: (target: string) => void;
  onRefresh?: () => void;
}) {
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<PingResultView | null>(null);
  const [punching, setPunching] = useState(false);
  const [directRes, setDirectRes] = useState<DirectUpgradeResultView | null>(
    null,
  );
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"ip" | "dns">();

  const exp = keyExpiryLabel(peer.keyExpiry, peer.expired);
  const isSelf = peer.pathKind === "self";
  const primaryIp = primaryPeerIp(peer);
  const isWin = peer.os.toLowerCase().includes("windows");
  const relayCode = (peer.relay || "").toLowerCase();
  const relayCity = relayCode ? derpNames[relayCode] : "";
  const hasLiveTraffic = rate && (rate.rxBps > 32 || rate.txBps > 32);
  const canPunchDirect =
    !isSelf &&
    peer.online &&
    (peer.pathKind === "derp" || peer.pathKind === "idle");

  const handlePing = async () => {
    const target = primaryIp || peer.dnsName || peer.hostname;
    if (!target) return;
    setPinging(true);
    try {
      const res = await tsApi.pingDetailed(target);
      setPingResult(res);
      const pathDesc = res.direct
        ? "直连"
        : res.relay.toLowerCase().startsWith("peer-relay(")
          ? "节点中继"
          : `DERP(${res.relay || "中继"})`;
      const summary =
        res.latencyMs != null
          ? `${res.latencyMs.toFixed(1)} ms · ${pathDesc}`
          : res.raw || "已连通";
      toast.success(`${peer.hostname || target}：${summary}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Ping 失败：${msg.slice(0, 120)}`);
    } finally {
      setPinging(false);
    }
  };

  const handlePunchDirect = async () => {
    const target = primaryIp || peer.dnsName || peer.hostname;
    if (!target) return;
    setPunching(true);
    try {
      const res = await tsApi.upgradePeerDirect(target);
      setDirectRes(res);
      if (res.upgradedToDirect) {
        toast.success(
          `${peer.hostname || target} 已切换为直连${res.bestLatencyMs != null ? ` (${res.bestLatencyMs.toFixed(1)} ms)` : ""}`,
        );
      } else {
        toast.message(res.diagnosis);
      }
      onRefresh?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPunching(false);
    }
  };

  return (
    <Card
      size="sm"
      accent={
        peer.pathKind === "direct"
          ? "success"
          : peer.pathKind === "derp"
            ? "warning"
            : "none"
      }
      className="transition-colors hover:border-primary/40"
    >
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusDot
                tone={peer.online ? "online" : "offline"}
                pulse={isSelf && peer.online}
              />
              <span className="text-sm leading-snug font-semibold text-foreground break-all">
                {peer.hostname || peer.dnsName || "未命名设备"}
              </span>
              <Badge variant={peer.online ? "success" : "neutral"}>
                {peer.online ? "在线" : "离线"}
              </Badge>
              <PathBadge kind={peer.pathKind} />
              {peer.isPostQuantum ? (
                <Badge variant="info">
                  <ShieldCheck />
                  PQ 后量子
                </Badge>
              ) : null}
              {peer.os ? <Badge variant="neutral">{peer.os}</Badge> : null}
              {peer.exitNode ? (
                <Badge variant="default">当前出口</Badge>
              ) : peer.exitNodeOption ? (
                <Badge variant="outline">可选出口</Badge>
              ) : null}
              {exp ? (
                <Badge variant={peer.expired ? "destructive" : "warning"}>
                  {exp}
                </Badge>
              ) : null}
              {directRes ? (
                <DirectTransitionChip result={directRes} compact />
              ) : pingResult?.latencyMs != null ? (
                <Badge
                  variant={pingResult.direct ? "success" : "warning"}
                  className="font-mono tabular-nums"
                >
                  {pingResult.latencyMs.toFixed(1)} ms
                  {pingResult.direct
                    ? " · 直连"
                    : pingResult.relay
                      ? ` · DERP(${pingResult.relay})`
                      : ""}
                </Badge>
              ) : null}
            </div>

            <p className="truncate font-mono text-xs leading-snug text-muted-foreground">
              {peer.dnsName || "未分配组网 DNS"}
              {peer.userName ? ` · ${peer.userName}` : ""}
              {peer.location?.city || peer.location?.country
                ? ` · ${[peer.location.country, peer.location.city].filter(Boolean).join(" ")}`
                : ""}
            </p>

            {peer.tags.length > 0 ||
            (peer.primaryRoutes && peer.primaryRoutes.length > 0) ? (
              <div className="flex flex-wrap gap-1">
                {(peer.primaryRoutes || []).slice(0, 3).map((r) => (
                  <Badge key={r} variant="info" className="font-mono text-[11px]">
                    子网 {r}
                  </Badge>
                ))}
                {peer.tags.map((t) => (
                  <Badge key={t} variant="neutral" className="font-mono text-[11px]">
                    {t}
                  </Badge>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs leading-snug text-muted-foreground tabular-nums">
              <span className="font-mono text-foreground/90">
                {primaryIp || "无 IPv4"}
              </span>
              {peer.curAddr ? (
                <span>· 端点 {peer.curAddr}</span>
              ) : relayCode ? (
                <span>
                  · DERP {relayCode.toUpperCase()}
                  {relayCity ? ` (${relayCity})` : ""}
                </span>
              ) : null}
              {peer.peerRelay ? <span>· 节点中继 {peer.peerRelay}</span> : null}
              {!isSelf ? (
                <span>
                  · ↓ {formatBytes(peer.rxBytes)} / ↑ {formatBytes(peer.txBytes)}
                </span>
              ) : null}
              {hasLiveTraffic && rate ? (
                <span className="font-medium text-success">
                  · 实时 ↓ {formatRateBps(rate.rxBps)} ↑ {formatRateBps(rate.txBps)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canPunchDirect ? (
              <Hint content="发起 4 轮 Disco UDP 打洞，尝试升级为低延迟直连">
                <Button
                  size="xs"
                  variant={peer.pathKind === "derp" ? "default" : "outline"}
                  loading={punching}
                  onClick={() => void handlePunchDirect()}
                >
                  {!punching ? <Zap /> : null}
                  切直连
                </Button>
              </Hint>
            ) : null}

            {primaryIp ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() =>
                  void copyWithFeedback(
                    primaryIp,
                    "ip",
                    `已复制组网 IP：${primaryIp}`,
                  )
                }
              >
                {copiedKey === "ip" ? <Check /> : <Copy />}
                IP
              </Button>
            ) : null}
            {peer.dnsName ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() =>
                  void copyWithFeedback(
                    peer.dnsName,
                    "dns",
                    `已复制组网 DNS：${peer.dnsName}`,
                  )
                }
              >
                {copiedKey === "dns" ? <Check /> : <Copy />}
                域名
              </Button>
            ) : null}

            {!isSelf && peer.online && primaryIp ? (
              <>
                {isWin ? (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      tsApi
                        .quickConnect("rdp", primaryIp)
                        .then((m) => toast.success(m))
                        .catch((e) =>
                          toast.error(e instanceof Error ? e.message : String(e)),
                        );
                    }}
                  >
                    <Monitor />
                    RDP
                  </Button>
                ) : null}
                {!isWin || peer.sshEnabled ? (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      tsApi
                        .quickConnect("ssh", primaryIp)
                        .then((m) => toast.success(m))
                        .catch((e) =>
                          toast.error(e instanceof Error ? e.message : String(e)),
                        );
                    }}
                  >
                    <Terminal />
                    SSH
                  </Button>
                ) : null}
              </>
            ) : null}

            {!isSelf ? (
              <>
                <Button
                  size="xs"
                  variant="outline"
                  loading={pinging}
                  disabled={!peer.online}
                  onClick={() => void handlePing()}
                >
                  {!pinging ? <Radio /> : null}
                  Ping
                </Button>
                {peer.exitNodeOption ? (
                  <Button
                    size="xs"
                    variant={peer.exitNode ? "secondary" : "default"}
                    disabled={busy || !peer.online || peer.exitNode}
                    onClick={() =>
                      onUseExit(primaryIp || peer.dnsName || peer.hostname)
                    }
                  >
                    {peer.exitNode ? "当前出口" : "设为出口"}
                  </Button>
                ) : null}
              </>
            ) : null}

            <Button
              size="xs"
              variant="secondary"
              onClick={() => onInspect(peer)}
            >
              <SlidersHorizontal />
              透视
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
});
