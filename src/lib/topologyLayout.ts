import {
  DERP_HUB_RING,
  DERP_LEAF_RING_A,
  DERP_LEAF_RING_B,
  DIRECT_INNER_RING,
  DIRECT_OUTER_RING,
  OUTER_IDLE_RING,
  TOPO_HEIGHT,
  TOPO_WIDTH,
  computeEdgeWeight,
  estimatePillWidth,
  polar,
  resolveLabelCollisions,
  truncateVisual,
  visualWidth,
} from "@/lib/topologyGeometry";
import { primaryPeerIp, type PeerView, type StatusView } from "@/lib/tailscaleTypes";

export {
  DERP_HUB_RING,
  DERP_LEAF_RING_A,
  DERP_LEAF_RING_B,
  DIRECT_INNER_RING,
  DIRECT_OUTER_RING,
  OUTER_IDLE_RING,
  TOPO_HEIGHT,
  TOPO_WIDTH,
  truncateVisual,
  visualWidth,
};

export type TopologyFilter = "all" | "direct" | "derp" | "pq";

export interface PeerRateEntry {
  rxBps: number;
  txBps: number;
}

export interface TopologyLayoutOptions {
  peerRates?: Record<string, PeerRateEntry>;
  latenciesMs?: Record<string, number>;
}

export interface TopologyNode {
  id: string;
  kind: "self" | "derp-hub" | "peer";
  label: string;
  shortLabel: string;
  sublabel: string;
  x: number;
  y: number;
  radius: number;
  ring: number;
  labelDx: number;
  labelDy: number;
  pillWidth: number;
  pathKind: string;
  online: boolean;
  isPostQuantum: boolean;
  isExit: boolean;
  relayCode?: string;
  rxBps: number;
  txBps: number;
  latencyMs?: number;
  peer?: PeerView;
}

export interface TopologyEdge {
  id: string;
  fromId: string;
  toId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  tone: "direct" | "derp" | "peer-relay" | "idle" | "offline";
  dashed: boolean;
  animated: boolean;
  isPostQuantum: boolean;
  weight: number;
  throughputBps: number;
  latencyMs?: number;
}

export interface TopologyGraph {
  width: number;
  height: number;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  pqCount: number;
  derpRegionsCount: number;
  hiddenCount: number;
}

export function buildTopologyGraph(
  status: StatusView | null,
  derpNames: Record<string, string>,
  showOffline: boolean,
  options: TopologyLayoutOptions = {},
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
      hiddenCount: 0,
    };
  }

  const peerRates = options.peerRates ?? {};
  const latenciesMs = options.latenciesMs ?? {};
  const selfIp = status.selfIps[0] || "未分配 IP";
  const selfShort = truncateVisual(status.selfHost || "本机", 11);

  const nodes: TopologyNode[] = [
    {
      id: "__self__",
      kind: "self",
      label: status.selfHost || "本机",
      shortLabel: selfShort,
      sublabel: selfIp,
      x: cx,
      y: cy,
      radius: 18,
      ring: 0,
      labelDx: 0,
      labelDy: 31,
      pillWidth: estimatePillWidth(selfShort),
      pathKind: "self",
      online: status.backendState === "Running",
      isPostQuantum: false,
      isExit: false,
      relayCode: status.selfRelay,
      rxBps: 0,
      txBps: 0,
    },
  ];
  const edges: TopologyEdge[] = [];

  const visiblePeers = status.peers.filter((p) => showOffline || p.online);
  const directPeers = visiblePeers.filter(
    (p) => p.online && (p.pathKind === "direct" || p.pathKind === "peer-relay"),
  );
  const derpPeers = visiblePeers.filter(
    (p) => p.online && p.pathKind === "derp",
  );
  const outerPeers = visiblePeers.filter(
    (p) =>
      !p.online ||
      (p.pathKind !== "direct" &&
        p.pathKind !== "peer-relay" &&
        p.pathKind !== "derp"),
  );

  // 1. 直连 / 节点中继双层交错同心环（R=126 & R=176，扇区 -1.02π .. +0.16π，与 DERP 扇区彻底解耦零重叠）
  const directCap = 18;
  const directSlice = directPeers.slice(0, directCap);
  directSlice.forEach((p, idx, arr) => {
    const isOuterRing = idx % 2 === 1;
    const r =
      arr.length <= 6
        ? DIRECT_INNER_RING
        : isOuterRing
          ? DIRECT_OUTER_RING
          : DIRECT_INNER_RING;
    const span =
      arr.length === 1 ? 0 : (Math.PI * 1.18 * idx) / (arr.length - 1);
    const angle = -Math.PI * 1.02 + span;
    const pos = polar(cx, cy, r, angle);
    const rawLabel = p.hostname || p.dnsName || primaryPeerIp(p);
    const shortLabel = truncateVisual(rawLabel, 9.5);
    const id = p.id || `direct-${idx}`;
    const rate = peerRates[id] ?? { rxBps: 0, txBps: 0 };
    const totalBps = rate.rxBps + rate.txBps;
    const lat = latenciesMs[id];
    const tone = p.pathKind === "peer-relay" ? "peer-relay" : "direct";

    nodes.push({
      id,
      kind: "peer",
      label: rawLabel,
      shortLabel,
      sublabel: primaryPeerIp(p),
      x: pos.x,
      y: pos.y,
      radius: 10,
      ring: isOuterRing ? 2 : 1,
      labelDx: 0,
      labelDy: Math.sin(angle) < -0.25 ? -22 : 22,
      pillWidth: estimatePillWidth(shortLabel),
      pathKind: p.pathKind,
      online: true,
      isPostQuantum: !!p.isPostQuantum,
      isExit: p.exitNode,
      relayCode: p.relay,
      rxBps: rate.rxBps,
      txBps: rate.txBps,
      latencyMs: lat,
      peer: p,
    });
    edges.push({
      id: `e-direct-${id}`,
      fromId: "__self__",
      toId: id,
      fromX: cx,
      fromY: cy,
      toX: pos.x,
      toY: pos.y,
      tone,
      dashed: p.pathKind === "peer-relay",
      animated: p.active || totalBps > 128,
      isPostQuantum: !!p.isPostQuantum,
      weight: computeEdgeWeight(totalBps, lat, tone),
      throughputBps: totalBps,
      latencyMs: lat,
    });
  });

  // 2. DERP 区域中继扇区（+0.26π .. +0.78π）
  const derpGroups = new Map<string, PeerView[]>();
  for (const p of derpPeers) {
    const code = (p.relay || status.selfRelay || "derp").toLowerCase();
    const list = derpGroups.get(code) ?? [];
    list.push(p);
    derpGroups.set(code, list);
  }
  const derpEntries = Array.from(derpGroups.entries());
  let hiddenDerp = 0;

  derpEntries.forEach(([code, groupPeers], rIdx) => {
    const baseAngle =
      derpEntries.length === 1
        ? Math.PI * 0.52
        : Math.PI * 0.28 +
          (Math.PI * 0.48 * rIdx) / (derpEntries.length - 1);
    const hubPos = polar(cx, cy, DERP_HUB_RING, baseAngle);
    const hubId = `derp-hub-${code}`;
    const cityName = derpNames[code] || code.toUpperCase();
    const capped = groupPeers.slice(0, 8);
    hiddenDerp += Math.max(0, groupPeers.length - capped.length);

    let hubBps = 0;
    let hubActive = false;
    let hubPq = false;

    capped.forEach((p, pIdx) => {
      const id = p.id || `derp-peer-${code}-${pIdx}`;
      const rate = peerRates[id] ?? { rxBps: 0, txBps: 0 };
      const totalBps = rate.rxBps + rate.txBps;
      const lat = latenciesMs[id];
      const offset =
        capped.length === 1
          ? 0
          : (pIdx - (capped.length - 1) / 2) * 0.2;
      const leafR = pIdx % 2 === 0 ? DERP_LEAF_RING_A : DERP_LEAF_RING_B;
      const leafPos = polar(cx, cy, leafR, baseAngle + offset);
      const rawLabel = p.hostname || p.dnsName || primaryPeerIp(p);
      const shortLabel = truncateVisual(rawLabel, 9);
      hubBps += totalBps;
      hubActive = hubActive || p.active || totalBps > 128;
      hubPq = hubPq || !!p.isPostQuantum;

      nodes.push({
        id,
        kind: "peer",
        label: rawLabel,
        shortLabel,
        sublabel: primaryPeerIp(p),
        x: leafPos.x,
        y: leafPos.y,
        radius: 9.5,
        ring: 3,
        labelDx: 0,
        labelDy: 21,
        pillWidth: estimatePillWidth(shortLabel),
        pathKind: "derp",
        online: true,
        isPostQuantum: !!p.isPostQuantum,
        isExit: p.exitNode,
        relayCode: code,
        rxBps: rate.rxBps,
        txBps: rate.txBps,
        latencyMs: lat,
        peer: p,
      });
      edges.push({
        id: `e-derp-leaf-${id}`,
        fromId: hubId,
        toId: id,
        fromX: hubPos.x,
        fromY: hubPos.y,
        toX: leafPos.x,
        toY: leafPos.y,
        tone: "derp",
        dashed: true,
        animated: p.active || totalBps > 128,
        isPostQuantum: !!p.isPostQuantum,
        weight: computeEdgeWeight(totalBps, lat, "derp"),
        throughputBps: totalBps,
        latencyMs: lat,
      });
    });

    const hubShort = code.toUpperCase();
    nodes.push({
      id: hubId,
      kind: "derp-hub",
      label: `DERP · ${hubShort}`,
      shortLabel: hubShort,
      sublabel: cityName,
      x: hubPos.x,
      y: hubPos.y,
      radius: 13,
      ring: 2,
      labelDx: 0,
      labelDy: 24,
      pillWidth: estimatePillWidth(hubShort),
      pathKind: "derp",
      online: true,
      isPostQuantum: hubPq,
      isExit: false,
      relayCode: code,
      rxBps: hubBps,
      txBps: 0,
    });
    edges.push({
      id: `e-hub-${code}`,
      fromId: "__self__",
      toId: hubId,
      fromX: cx,
      fromY: cy,
      toX: hubPos.x,
      toY: hubPos.y,
      tone: "derp",
      dashed: true,
      animated: hubActive,
      isPostQuantum: hubPq,
      weight: computeEdgeWeight(hubBps, undefined, "derp"),
      throughputBps: hubBps,
    });
  });

  // 3. 外环空闲 / 离线节点
  const outerCap = 12;
  outerPeers.slice(0, outerCap).forEach((p, idx, arr) => {
    const angle =
      Math.PI * 0.9 +
      (Math.PI * 0.42 * idx) / Math.max(1, arr.length - 1);
    const pos = polar(cx, cy, OUTER_IDLE_RING, angle);
    const rawLabel = p.hostname || p.dnsName || primaryPeerIp(p);
    const shortLabel = truncateVisual(rawLabel, 8.5);
    const id = p.id || `outer-${idx}`;
    nodes.push({
      id,
      kind: "peer",
      label: rawLabel,
      shortLabel,
      sublabel: p.online ? "空闲" : "离线",
      x: pos.x,
      y: pos.y,
      radius: 8.5,
      ring: 4,
      labelDx: 0,
      labelDy: 19,
      pillWidth: estimatePillWidth(shortLabel),
      pathKind: p.pathKind,
      online: p.online,
      isPostQuantum: !!p.isPostQuantum,
      isExit: p.exitNode,
      relayCode: p.relay,
      rxBps: 0,
      txBps: 0,
      peer: p,
    });
    if (p.online) {
      edges.push({
        id: `e-idle-${id}`,
        fromId: "__self__",
        toId: id,
        fromX: cx,
        fromY: cy,
        toX: pos.x,
        toY: pos.y,
        tone: "idle",
        dashed: true,
        animated: false,
        isPostQuantum: !!p.isPostQuantum,
        weight: 1.1,
        throughputBps: 0,
      });
    }
  });

  resolveLabelCollisions(nodes);

  const pqCount = status.peers.filter((p) => p.online && p.isPostQuantum).length;
  const hiddenCount =
    Math.max(0, directPeers.length - directSlice.length) +
    hiddenDerp +
    Math.max(0, outerPeers.length - outerCap);

  return {
    width: TOPO_WIDTH,
    height: TOPO_HEIGHT,
    nodes,
    edges,
    pqCount,
    derpRegionsCount: derpEntries.length,
    hiddenCount,
  };
}
