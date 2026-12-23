import { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Monitor,
  Radar,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { MetricTile } from "@/components/console/ActionPrimitives";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { PathBadge } from "@/components/console/PathBadge";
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
import {
  formatBytes,
  primaryPeerIp,
  tsApi,
  type PeerView,
  type StatusView,
} from "@/lib/tailscale";
import { buildTopologyGraph, type TopologyNode } from "@/lib/topologyLayout";

export function TopologyPage({
  status,
  derpNames,
  onInspectPeer,
}: {
  status: StatusView | null;
  derpNames: Record<string, string>;
  onInspectPeer: (peer: PeerView) => void;
}) {
  const [showOffline, setShowOffline] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("__self__");

  const graph = useMemo(
    () => buildTopologyGraph(status, derpNames, showOffline),
    [status, derpNames, showOffline],
  );

  const selectedNode: TopologyNode | null = useMemo(() => {
    return (
      graph.nodes.find((n) => n.id === selectedNodeId) ||
      graph.nodes[0] ||
      null
    );
  }, [graph.nodes, selectedNodeId]);

  const activePeers = (status?.peers || []).filter((p) => p.online && p.active);
  const directRatio =
    activePeers.length > 0
      ? Math.round(
          (activePeers.filter((p) => p.pathKind === "direct").length /
            activePeers.length) *
            100,
        )
      : 100;

  const selfRelayCode = (status?.selfRelay || "").toLowerCase();
  const selfRelayLabel = selfRelayCode
    ? `${selfRelayCode.toUpperCase()} · ${derpNames[selfRelayCode] || "优选区域"}`
    : "—";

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
              实时路径透视
            </Badge>
          )
        }
        description="以本机为圆心可视化全网 WireGuard 点对点直连轨道、节点中继与 DERP 区域中转簇；点击任意节点即可唤起快捷直连或深度透视。"
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowOffline((v) => !v)}
          >
            {showOffline ? <EyeOff /> : <Eye />}
            {showOffline ? "隐藏离线节点" : "显示离线节点"}
          </Button>
        }
      />

      <div className="grid gap-3 @sm/page:grid-cols-2 @3xl/page:grid-cols-4">
        <MetricTile
          label="活跃链路直连率"
          value={`${directRatio}%`}
          subvalue={`直连 ${status?.pathSummary.direct ?? 0} · 中继 ${status?.pathSummary.derp ?? 0}`}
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
          subvalue={`当前活跃中转区 ${graph.derpRegionsCount} 个`}
        />
        <MetricTile
          label="拓扑在线总规模"
          value={`${status?.pathSummary.online ?? 0} 台`}
          subvalue={`含离线注册共 ${(status?.peers.length ?? 0) + (status ? 1 : 0)} 台`}
        />
      </div>

      <div className="grid gap-4 @3xl/page:grid-cols-[1fr_19.5rem]">
        <div className="space-y-2.5">
          <TopologyCanvas
            graph={graph}
            selectedId={selectedNode?.id ?? null}
            onSelectNode={(node) => {
              setSelectedNodeId(node.id);
            }}
          />

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-primary" />
              本机中心
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-success" />
              内环实线：UDP 点对点直连
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-info" />
              内环虚线：Peer Relay 节点中继
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-warning" />
              外扇区簇：DERP 区域中继中转
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Badge variant="default" className="px-1.5 py-0 text-[10px]">
                PQ
              </Badge>
              后量子加密已协商
            </span>
          </div>
        </div>

        <Card className="h-fit">
          <CardHeader className="pb-2">
            <CardTitle>
              {selectedNode ? selectedNode.label : "节点焦点面板"}
            </CardTitle>
            <CardDescription>
              {selectedNode?.kind === "self"
                ? "当前工作站本机核心节点"
                : selectedNode?.kind === "derp-hub"
                  ? "Tailscale 区域加密中继枢纽（仅转发密文，零明文可见性）"
                  : "选中的对端组网节点实时状态"}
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

                <div className="space-y-1.5 rounded-md border border-border bg-muted/35 p-2.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">标识 / 地址</span>
                    <span className="font-mono font-medium text-foreground">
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
                        <span className="tabular-nums text-foreground">
                          ↓ {formatBytes(selectedNode.peer.rxBytes)} / ↑{" "}
                          {formatBytes(selectedNode.peer.txBytes)}
                        </span>
                      </div>
                    </>
                  ) : null}
                </div>

                {selectedNode.peer ? (
                  <div className="flex flex-col gap-2 pt-1">
                    <Button
                      size="sm"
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
