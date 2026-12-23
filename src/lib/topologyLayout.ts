import { primaryPeerIp, type PeerView, type StatusView } from "@/lib/tailscaleTypes";

export interface TopologyNode {
  id: string;
  kind: "self" | "derp-hub" | "peer";
  label: string;
  sublabel: string;
  x: number;
  y: number;
  pathKind: string;
  online: boolean;
  isPostQuantum: boolean;
  isExit: boolean;
  relayCode?: string;
  peer?: PeerView;
}

export interface TopologyEdge {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  tone: "direct" | "derp" | "peer-relay" | "idle" | "offline";
  dashed: boolean;
  animated: boolean;
}

export interface TopologyGraph {
  width: number;
  height: number;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  pqCount: number;
  derpRegionsCount: number;
}

export const TOPO_WIDTH = 860;
export const TOPO_HEIGHT = 540;

function polar(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: Math.round(cx + r * Math.cos(angleRad)),
    y: Math.round(cy + r * Math.sin(angleRad)),
  };
}

export function buildTopologyGraph(
  status: StatusView | null,
  derpNames: Record<string, string>,
  showOffline: boolean,
): TopologyGraph {
  const cx = TOPO_WIDTH / 2;
  const cy = TOPO_HEIGHT / 2;

  if (!status) {
    return {
      width: TOPO_WIDTH,
      height: TOPO_HEIGHT,
      nodes: [],
      edges: [],
      pqCount: 0,
      derpRegionsCount: 0,
    };
  }

  const selfIp = status.selfIps[0] || "未分配 IP";
  const selfNode: TopologyNode = {
    id: "__self__",
    kind: "self",
    label: status.selfHost || "本机",
    sublabel: selfIp,
    x: cx,
    y: cy,
    pathKind: "self",
    online: status.backendState === "Running",
    isPostQuantum: false,
    isExit: false,
    relayCode: status.selfRelay,
  };

  const peers = status.peers.filter((p) => showOffline || p.online);
  const directPeers = peers.filter(
    (p) => p.online && (p.pathKind === "direct" || p.pathKind === "peer-relay"),
  );
  const derpPeers = peers.filter((p) => p.online && p.pathKind === "derp");
  const outerPeers = peers.filter(
    (p) => !p.online || (p.pathKind !== "direct" && p.pathKind !== "peer-relay" && p.pathKind !== "derp"),
  );

  const nodes: TopologyNode[] = [selfNode];
  const edges: TopologyEdge[] = [];

  // 1. 内环（R=145）：UDP 直连与节点中继高速节点（均匀分布在左半与上半扇区，避免与 DERP 簇重叠）
  directPeers.slice(0, 18).forEach((p, idx, arr) => {
    const span = arr.length === 1 ? 0 : (Math.PI * 1.35 * idx) / Math.max(1, arr.length - 1);
    const angle = -Math.PI * 0.85 + span;
    const pos = polar(cx, cy, 146, angle);
    const tone = p.pathKind === "peer-relay" ? "peer-relay" : "direct";
    nodes.push({
      id: p.id || `direct-${idx}`,
      kind: "peer",
      label: p.hostname || p.dnsName || primaryPeerIp(p),
      sublabel: primaryPeerIp(p),
      x: pos.x,
      y: pos.y,
      pathKind: p.pathKind,
      online: true,
      isPostQuantum: !!p.isPostQuantum,
      isExit: p.exitNode,
      relayCode: p.relay,
      peer: p,
    });
    edges.push({
      id: `e-direct-${p.id || idx}`,
      fromX: cx,
      fromY: cy,
      toX: pos.x,
      toY: pos.y,
      tone,
      dashed: p.pathKind === "peer-relay",
      animated: p.active,
    });
  });

  // 2. 中继扇区（R_hub=155 -> R_peer=238）：按 DERP 区域代码聚合中转簇
  const derpGroups = new Map<string, PeerView[]>();
  for (const p of derpPeers) {
    const code = (p.relay || status.selfRelay || "derp").toLowerCase();
    const bucket = derpGroups.get(code) || [];
    bucket.push(p);
    derpGroups.set(code, bucket);
  }

  const derpEntries = Array.from(derpGroups.entries());
  derpEntries.forEach(([code, groupPeers], rIdx) => {
    const baseAngle =
      Math.PI * 0.15 +
      (derpEntries.length === 1
        ? 0.35
        : (Math.PI * 0.75 * rIdx) / Math.max(1, derpEntries.length - 1));
    const hubPos = polar(cx, cy, 152, baseAngle);
    const cityName = derpNames[code] || code.toUpperCase();
    const hubId = `derp-hub-${code}`;

    nodes.push({
      id: hubId,
      kind: "derp-hub",
      label: `DERP · ${code.toUpperCase()}`,
      sublabel: cityName,
      x: hubPos.x,
      y: hubPos.y,
      pathKind: "derp",
      online: true,
      isPostQuantum: false,
      isExit: false,
      relayCode: code,
    });

    edges.push({
      id: `e-hub-${code}`,
      fromX: cx,
      fromY: cy,
      toX: hubPos.x,
      toY: hubPos.y,
      tone: "derp",
      dashed: true,
      animated: true,
    });

    const capped = groupPeers.slice(0, 8);
    capped.forEach((p, pIdx) => {
      const offset =
        capped.length === 1
          ? 0
          : (pIdx - (capped.length - 1) / 2) * 0.24;
      const leafPos = polar(cx, cy, 236, baseAngle + offset);
      nodes.push({
        id: p.id || `derp-peer-${code}-${pIdx}`,
        kind: "peer",
        label: p.hostname || p.dnsName || primaryPeerIp(p),
        sublabel: primaryPeerIp(p),
        x: leafPos.x,
        y: leafPos.y,
        pathKind: "derp",
        online: true,
        isPostQuantum: !!p.isPostQuantum,
        isExit: p.exitNode,
        relayCode: code,
        peer: p,
      });
      edges.push({
        id: `e-derp-leaf-${p.id || pIdx}`,
        fromX: hubPos.x,
        fromY: hubPos.y,
        toX: leafPos.x,
        toY: leafPos.y,
        tone: "derp",
        dashed: true,
        animated: p.active,
      });
    });
  });

  // 3. 外环（R=236）：在线空闲（按需建链）与离线节点
  outerPeers.slice(0, 16).forEach((p, idx, arr) => {
    const angle = Math.PI * 0.98 + ((Math.PI * 0.92) * idx) / Math.max(1, arr.length);
    const pos = polar(cx, cy, 232, angle);
    nodes.push({
      id: p.id || `outer-${idx}`,
      kind: "peer",
      label: p.hostname || p.dnsName || primaryPeerIp(p),
      sublabel: p.online ? "在线空闲" : "离线",
      x: pos.x,
      y: pos.y,
      pathKind: p.pathKind,
      online: p.online,
      isPostQuantum: !!p.isPostQuantum,
      isExit: p.exitNode,
      relayCode: p.relay,
      peer: p,
    });
    if (p.online) {
      edges.push({
        id: `e-idle-${p.id || idx}`,
        fromX: cx,
        fromY: cy,
        toX: pos.x,
        toY: pos.y,
        tone: "idle",
        dashed: true,
        animated: false,
      });
    }
  });

  const pqCount = status.peers.filter((p) => p.online && p.isPostQuantum).length;
  return {
    width: TOPO_WIDTH,
    height: TOPO_HEIGHT,
    nodes,
    edges,
    pqCount,
    derpRegionsCount: derpEntries.length,
  };
}
