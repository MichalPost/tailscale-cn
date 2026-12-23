import { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Monitor,
  Radar,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { MetricTile } from "@/components/console/ActionPrimitives";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { PathBadge } from "@/components/console/PathBadge";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { DirectTransitionChip } from "@/components/direct/DirectTransitionChip";
import { TopologyCanvas } from "@/components/topology/TopologyCanvas";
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
import {
  formatBytes,
  primaryPeerIp,
  tsApi,
  type DirectUpgradeResultView,
  type PeerView,
  type StatusView,
} from "@/lib/tailscale";
import {
  buildTopologyGraph,
  type PeerRateEntry,
  type TopologyFilter,
  type TopologyNode,
} from "@/lib/topologyLayout";

export function TopologyPage({
  status,
  derpNames,
  peerRates = {},
  onInspectPeer,
  onRefresh,
  onNavigate,
}: {
  status: StatusView | null;
  derpNames: Record<string, string>;
  peerRates?: Record<string, PeerRateEntry>;
  onInspectPeer: (peer: PeerView) => void;
  onRefresh?: () => void;
  onNavigate?: (page: PageId) => void;
}) {
  const [showOffline, setShowOffline] = useState(false);
  const [filter, setFilter] = useState<TopologyFilter>("all");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("__self__");
  const [punchingId, setPunchingId] = useState<string | null>(null);
  const [punchResults, setPunchResults] = useState<
    Record<string, DirectUpgradeResultView>
  >({});

  const latenciesMs = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [id, r] of Object.entries(punchResults)) {
      if (r.bestLatencyMs != null) out[id] = r.bestLatencyMs;
    }
    return out;
  }, [punchResults]);

  const graph = useMemo(
    () =>
      buildTopologyGraph(status, derpNames, showOffline, {
        peerRates,
        latenciesMs,
      }),
    [status, derpNames, showOffline, peerRates, latenciesMs],
  );

  const selectedNode: TopologyNode | null = useMemo(
    () =>
      graph.nodes.find((n) => n.id === selectedNodeId) ||
      graph.nodes[0] ||
      null,
    [graph.nodes, selectedNodeId],
  );

  const { onlinePeersCount, directRatio, derpCount } = useMemo(() => {
    const online = (status?.peers || []).filter((p) => p.online);
    const directLike = online.filter(
      (p) => p.pathKind === "direct" || p.pathKind === "peer-relay",
    ).length;
    const derp = online.filter((p) => p.pathKind === "derp").length;
    return {
      onlinePeersCount: online.length,
      directRatio:
        online.length > 0 ? Math.round((directLike / online.length) * 100) : 100,
      derpCount: derp,
    };
  }, [status?.peers]);

  const selfRelayCode = (status?.selfRelay || "").toLowerCase();
  const selfRelayLabel = selfRelayCode
    ? `${selfRelayCode.toUpperCase()} · ${derpNames[selfRelayCode] || "优选区域"}`
    : "—";

  const handlePunchSelected = async (peer: PeerView) => {
    const target = primaryPeerIp(peer) || peer.dnsName || peer.hostname;
    if (!target) return;
    setPunchingId(peer.id);
    try {
      const res = await tsApi.upgradePeerDirect(target);
      setPunchResults((prev) => ({ ...prev, [peer.id]: res }));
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
      setPunchingId(null);
    }
  };

  const selectedRes = selectedNode?.peer
    ? punchResults[selectedNode.peer.id]
    : undefined;

  return (
    <PageContainer wide>
      <PageHeader
        title="组网拓扑雷达"
        badge={
          graph.pqCount > 0 ? (
            <Badge variant="info">
              <ShieldCheck />
              ML-KEM-768 后量子隧道 {graph.pqCount} 条
            </Badge>
          ) : (
            <Badge variant="success">
              <Radar />
              双环零重叠空间透视
            </Badge>
          )
        }
        description="双层交错同心环彻底消除多节点文字碰撞；支持鼠标滚轮无级缩放、拖拽平移、路径过滤与单点一键打洞切直连。"
        actions={
          <>
            {onNavigate && derpCount > 0 ? (
              <Button size="sm" onClick={() => onNavigate("direct")}>
                <Zap />
                直连攻坚 ({derpCount})
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowOffline((v) => !v)}
            >
              {showOffline ? <EyeOff /> : <Eye />}
              {showOffline ? "隐藏离线节点" : "显示离线节点"}
            </Button>
          </>
        }
      />

      <div className="grid gap-3 @sm/page:grid-cols-2 @3xl/page:grid-cols-4">
        <MetricTile
          label="在线节点直连率"
          value={`${directRatio}%`}
          subvalue={`直连 ${status?.pathSummary.direct ?? 0} · DERP 中继 ${derpCount} · 在线对端 ${onlinePeersCount}`}
          accentTone={directRatio >= 75 ? "success" : "warning"}
        />
        <MetricTile
          label="后量子混合加密 (PQ)"
          value={`${graph.pqCount} 台`}
          subvalue="wg-v1-ts-pqh-v1 抗量子握手"
          accentTone="primary"
        />
        <MetricTile
          label="本机归属 DERP 枢纽"
          value={selfRelayLabel}
          subvalue={`当前活跃中继区域 ${graph.derpRegionsCount} 个`}
        />
        <MetricTile
          label="拓扑在线总规模"
          value={`${status?.pathSummary.online ?? 0} 台`}
          subvalue={`含离线注册共 ${(status?.peers.length ?? 0) + (status ? 1 : 0)} 台`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          ariaLabel="按连接路径高亮过滤拓扑节点"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "全部链路" },
            {
              value: "direct",
              label: "直连 / 节点中继",
              count:
                (status?.pathSummary.direct ?? 0) +
                (status?.pathSummary.peerRelay ?? 0),
            },
            { value: "derp", label: "DERP 中继", count: derpCount },
            { value: "pq", label: "后量子 PQ", count: graph.pqCount },
          ]}
        />
      </div>

      <div className="grid gap-4 @3xl/page:grid-cols-[1fr_19.5rem]">
        <div className="space-y-2.5">
          <TopologyCanvas
            graph={graph}
            selectedId={selectedNode?.id ?? null}
            filter={filter}
            onSelectNode={(node) => setSelectedNodeId(node.id)}
          />

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 shrink-0 rounded-full bg-primary" />
              本机中心
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 shrink-0 rounded-full bg-success" />
              双层交错环：UDP 直连
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 shrink-0 rounded-full bg-info" />
              虚线直通：节点中继
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 shrink-0 rounded-full bg-warning" />
              外扇区簇：DERP 中继
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                PQ
              </Badge>
              后量子加密已协商
            </span>
          </div>
        </div>

        <Card elevated className="h-fit">
          <CardHeader className="pb-2">
            <CardTitle className="break-all">
              {selectedNode ? selectedNode.label : "节点焦点面板"}
            </CardTitle>
            <CardDescription>
              {selectedNode?.kind === "self"
                ? "当前工作站本机核心节点"
                : selectedNode?.kind === "derp-hub"
                  ? "区域加密 DERP 中继枢纽（仅转发密文，零明文可见性）"
                  : "选中的对端组网节点实时路径与打洞控制"}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 text-xs">
            {selectedNode ? (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <PathBadge kind={selectedNode.pathKind} />
                  {selectedNode.isPostQuantum ? (
                    <Badge variant="info">ML-KEM-768 后量子</Badge>
                  ) : null}
                  {selectedNode.peer?.os ? (
                    <Badge variant="outline">{selectedNode.peer.os}</Badge>
                  ) : null}
                </div>

                {selectedRes ? (
                  <DirectTransitionChip result={selectedRes} />
                ) : null}

                <div className="space-y-1.5 rounded-md border border-border bg-muted/35 p-2.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">标识 / 地址</span>
                    <span className="font-mono font-medium text-foreground break-all">
                      {selectedNode.sublabel}
                    </span>
                  </div>
                  {selectedNode.relayCode ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-muted-foreground">DERP 区域</span>
                      <span className="font-medium text-foreground">
                        {selectedNode.relayCode.toUpperCase()} ·{" "}
                        {derpNames[selectedNode.relayCode.toLowerCase()] ||
                          "中继节点"}
                      </span>
                    </div>
                  ) : null}
                  {selectedNode.peer ? (
                    <>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">直连端点</span>
                        <span className="truncate font-mono text-foreground">
                          {selectedNode.peer.curAddr || "按需打洞 / 中继"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">累计收发</span>
                        <span className="text-foreground tabular-nums">
                          ↓ {formatBytes(selectedNode.peer.rxBytes)} / ↑{" "}
                          {formatBytes(selectedNode.peer.txBytes)}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>

                {selectedNode.peer ? (
                  <div className="flex flex-col gap-2 pt-1">
                    {selectedNode.peer.online &&
                    selectedNode.peer.pathKind !== "direct" ? (
                      <Button
                        size="sm"
                        loading={punchingId === selectedNode.peer.id}
                        onClick={() =>
                          void handlePunchSelected(selectedNode.peer!)
                        }
                      >
                        {punchingId !== selectedNode.peer.id ? <Zap /> : null}
                        打洞切换直连
                      </Button>
                    ) : null}

                    <Button
                      size="sm"
                      variant={
                        selectedNode.peer.online &&
                        selectedNode.peer.pathKind !== "direct"
                          ? "secondary"
                          : "default"
                      }
                      onClick={() => {
                        if (selectedNode.peer) onInspectPeer(selectedNode.peer);
                      }}
                    >
                      打开节点深度透视与连续测速
                    </Button>

                    {selectedNode.peer.online &&
                    primaryPeerIp(selectedNode.peer) ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        {selectedNode.peer.os
                          .toLowerCase()
                          .includes("windows") ? (
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              const ip = primaryPeerIp(selectedNode.peer!);
                              tsApi
                                .quickConnect("rdp", ip)
                                .then((m) => toast.success(m))
                                .catch((e) =>
                                  toast.error(
                                    e instanceof Error ? e.message : String(e),
                                  ),
                                );
                            }}
                          >
                            <Monitor />
                            RDP 桌面
                          </Button>
                        ) : null}
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            const ip = primaryPeerIp(selectedNode.peer!);
                            tsApi
                              .quickConnect("ssh", ip)
                              .then((m) => toast.success(m))
                              .catch((e) =>
                                toast.error(
                                  e instanceof Error ? e.message : String(e),
                                ),
                              );
                          }}
                        >
                          <Terminal />
                          SSH 终端
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-muted-foreground">
                点击左侧雷达图中的任意节点查看实时路径参数。
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
