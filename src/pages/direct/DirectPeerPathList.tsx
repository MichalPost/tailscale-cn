import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Laptop,
  ShieldCheck,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { EmptyState, StatusDot } from "@/components/console/ActionPrimitives";
import { PathBadge } from "@/components/console/PathBadge";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { DirectTransitionChip } from "@/components/direct/DirectTransitionChip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Hint } from "@/components/ui/tooltip";
import {
  primaryPeerIp,
  type DirectUpgradeResultView,
  type PeerView,
} from "@/lib/tailscale";

type PathFilter = "all" | "derp" | "idle" | "direct" | "peer-relay";

const PATH_PRIORITY: Record<string, number> = {
  derp: 0,
  idle: 1,
  "peer-relay": 2,
  direct: 3,
};

export function DirectPeerPathList({
  peers,
  derpNames,
  resultsByPeer,
  punchingKey,
  batchBusy,
  onPunchPeer,
  onInspectPeer,
  onJumpToEscape,
}: {
  peers: PeerView[];
  derpNames: Record<string, string>;
  resultsByPeer: Record<string, DirectUpgradeResultView>;
  punchingKey: string | null;
  batchBusy: boolean;
  onPunchPeer: (peer: PeerView) => void | Promise<void>;
  onInspectPeer: (peer: PeerView) => void;
  onJumpToEscape: () => void;
}) {
  const [filter, setFilter] = useState<PathFilter>("all");

  const onlinePeers = useMemo(
    () =>
      peers
        .filter((p) => p.online)
        .sort(
          (a, b) =>
            (PATH_PRIORITY[a.pathKind] ?? 9) -
              (PATH_PRIORITY[b.pathKind] ?? 9) ||
            a.hostname.localeCompare(b.hostname, "zh-CN"),
        ),
    [peers],
  );

  const counts = useMemo(() => {
    let derp = 0;
    let idle = 0;
    let direct = 0;
    let peerRelay = 0;
    for (const p of onlinePeers) {
      if (p.pathKind === "derp") derp += 1;
      else if (p.pathKind === "idle") idle += 1;
      else if (p.pathKind === "direct") direct += 1;
      else if (p.pathKind === "peer-relay") peerRelay += 1;
    }
    return {
      all: onlinePeers.length,
      derp,
      idle,
      direct,
      peerRelay,
    };
  }, [onlinePeers]);

  const visible = useMemo(() => {
    if (filter === "all") return onlinePeers;
    return onlinePeers.filter((p) => p.pathKind === filter);
  }, [onlinePeers, filter]);

  return (
    <Card elevated>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle>在线节点路径检测与单节点切换直连</CardTitle>
            <CardDescription>
              自动将当前走 DERP 中继与空闲待唤醒节点置顶；点击「切换直连」发起 4 轮 Disco UDP 并发打洞并测算提速倍率
            </CardDescription>
          </div>
          <SegmentedControl
            ariaLabel="按连接路径筛选在线节点"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "全部在线", count: counts.all },
              { value: "derp", label: "DERP 中继", count: counts.derp },
              { value: "idle", label: "空闲", count: counts.idle },
              { value: "direct", label: "直连", count: counts.direct },
              ...(counts.peerRelay > 0
                ? [
                    {
                      value: "peer-relay" as const,
                      label: "节点中继",
                      count: counts.peerRelay,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-2">
        {visible.length === 0 ? (
          <EmptyState
            icon={<Laptop className="size-4" />}
            title={
              onlinePeers.length === 0
                ? "当前暂无在线对端节点"
                : "当前分类下没有节点"
            }
            description={
              onlinePeers.length === 0
                ? "确认本机已登录连接组网，且至少有一台远端设备处于在线状态。"
                : "说明该路径类别下无设备，可切换至「全部在线」检视其他节点。"
            }
          />
        ) : (
          visible.map((peer) => {
            const ip = primaryPeerIp(peer);
            const peerKey = peer.id || ip || peer.hostname;
            const res =
              resultsByPeer[peerKey] ||
              (ip ? resultsByPeer[ip] : undefined) ||
              resultsByPeer[peer.hostname];
            const relayCode = (peer.relay || "").toLowerCase();
            const relayCity = relayCode ? derpNames[relayCode] : "";
            const isPunching = punchingKey === peerKey;
            const needsPunch =
              peer.pathKind === "derp" || peer.pathKind === "idle";

            return (
              <div
                key={peerKey}
                className="rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-primary/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-60 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusDot
                        tone={needsPunch ? "warning" : "online"}
                        pulse={peer.pathKind === "direct"}
                      />
                      <span className="text-sm leading-snug font-semibold text-foreground break-all">
                        {peer.hostname || peer.dnsName || ip}
                      </span>
                      <PathBadge kind={peer.pathKind} />
                      {peer.isPostQuantum ? (
                        <Badge variant="info">
                          <ShieldCheck />
                          ML-KEM-768
                        </Badge>
                      ) : null}
                      {peer.os ? (
                        <Badge variant="neutral">{peer.os}</Badge>
                      ) : null}
                      {res ? <DirectTransitionChip result={res} /> : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs leading-snug text-muted-foreground tabular-nums">
                      <span className="font-mono text-foreground/90">
                        {ip || "无 IPv4"}
                      </span>
                      {peer.curAddr ? (
                        <span className="font-mono text-success">
                          · 直连端点 {peer.curAddr}
                        </span>
                      ) : relayCode ? (
                        <span className="text-warning">
                          · 当前经由 DERP {relayCode.toUpperCase()}
                          {relayCity ? ` (${relayCity})` : ""}
                        </span>
                      ) : null}
                      {peer.peerRelay ? (
                        <span className="font-mono text-info">
                          · 节点中继 {peer.peerRelay}
                        </span>
                      ) : null}
                    </div>

                    {res && !res.upgradedToDirect ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/35 bg-warning-subtle/55 px-2.5 py-1.5 text-[11px] leading-relaxed text-warning-subtle-foreground">
                        <span className="min-w-0 flex-1 break-words">
                          {res.diagnosis}
                        </span>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={onJumpToEscape}
                        >
                          查看对称 NAT 破局方案
                          <ArrowUpRight />
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Hint
                      content={
                        peer.pathKind === "direct"
                          ? "重新发起 Disco 探测核验当前直连物理端点与最新延迟"
                          : "发起 4 轮 Disco UDP 打洞，尝试将 DERP 中继或空闲连接升级为直连"
                      }
                    >
                      <Button
                        size="xs"
                        variant={needsPunch ? "default" : "outline"}
                        loading={isPunching}
                        disabled={batchBusy}
                        onClick={() => void onPunchPeer(peer)}
                      >
                        {!isPunching ? <Zap /> : null}
                        {peer.pathKind === "direct" ? "重测直连" : "切换直连"}
                      </Button>
                    </Hint>

                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => onInspectPeer(peer)}
                    >
                      <SlidersHorizontal />
                      透视
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
