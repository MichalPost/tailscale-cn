import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DERP_HUB_RING,
  DIRECT_INNER_RING,
  DIRECT_OUTER_RING,
  OUTER_IDLE_RING,
  TOPO_HEIGHT,
  TOPO_WIDTH,
  truncateVisual,
  visualWidth,
  type TopologyEdge,
  type TopologyFilter,
  type TopologyGraph,
  type TopologyNode,
} from "@/lib/topologyLayout";

const MIN_ZOOM = 0.55;
const MAX_ZOOM = 2.4;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(2))));
}

function edgeStroke(edge: TopologyEdge): string {
  if (edge.isPostQuantum && edge.tone === "direct") return "var(--primary)";
  switch (edge.tone) {
    case "direct":
      return "var(--success)";
    case "derp":
      return "var(--warning)";
    case "peer-relay":
      return "var(--info)";
    default:
      return "var(--border)";
  }
}

function nodeFill(node: TopologyNode): string {
  if (node.kind === "self") return "var(--primary)";
  if (node.kind === "derp-hub") return "var(--warning)";
  if (!node.online) return "var(--muted-foreground)";
  if (node.pathKind === "direct") return "var(--success)";
  if (node.pathKind === "peer-relay") return "var(--info)";
  if (node.pathKind === "derp") return "var(--warning)";
  return "var(--secondary-foreground)";
}

function matchesFilter(node: TopologyNode, filter: TopologyFilter): boolean {
  if (filter === "all" || node.kind === "self") return true;
  if (filter === "direct") {
    return node.pathKind === "direct" || node.pathKind === "peer-relay";
  }
  if (filter === "derp") {
    return node.pathKind === "derp" || node.kind === "derp-hub";
  }
  if (filter === "pq") return node.isPostQuantum;
  return true;
}

export function TopologyCanvas({
  graph,
  selectedId,
  filter = "all",
  onSelectNode,
}: {
  graph: TopologyGraph;
  selectedId: string | null;
  filter?: TopologyFilter;
  onSelectNode: (node: TopologyNode) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  const cx = TOPO_WIDTH / 2;
  const cy = TOPO_HEIGHT / 2;
  const viewW = TOPO_WIDTH / zoom;
  const viewH = TOPO_HEIGHT / zoom;
  const viewX = cx - viewW / 2 + pan.x;
  const viewY = cy - viewH / 2 + pan.y;

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.12 : 0.89;
      setZoom((z) => clampZoom(z * factor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const nodeMap = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const activeFocusId = hoveredId ?? selectedId;
  const focusNode = activeFocusId ? nodeMap.get(activeFocusId) ?? null : null;

  const handlePointerDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (ev.button !== 0) return;
    const target = ev.target as Element;
    if (target.closest("[data-node-btn]")) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    dragRef.current = {
      startX: ev.clientX,
      startY: ev.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    const el = svgRef.current;
    if (!drag || !el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dxPx = ev.clientX - drag.startX;
    const dyPx = ev.clientY - drag.startY;
    if (Math.hypot(dxPx, dyPx) > 3) drag.moved = true;
    setPan({
      x: drag.panX - (dxPx / rect.width) * viewW,
      y: drag.panY - (dyPx / rect.height) * viewH,
    });
  };

  const handlePointerUp = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (dragRef.current) {
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore if not captured */
      }
      dragRef.current = null;
    }
    setDragging(false);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card mesh-grid-bg bento-card">
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-border/85 bg-card/95 p-1 shadow-2xs">
        <span className="px-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="放大拓扑视图"
          onClick={() => setZoom((z) => clampZoom(z * 1.2))}
        >
          <ZoomIn className="size-3.5" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="缩小拓扑视图"
          onClick={() => setZoom((z) => clampZoom(z / 1.2))}
        >
          <ZoomOut className="size-3.5" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="重置拓扑视图"
          onClick={resetView}
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </div>

      <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-md border border-border/75 bg-card/95 px-2 py-0.5 text-[11px] text-muted-foreground">
        滚轮缩放 · 按住空白拖拽平移
      </div>

      {graph.hiddenCount > 0 ? (
        <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 rounded-md border border-border/75 bg-card/95 px-2 py-0.5 text-[11px] text-muted-foreground">
          已折叠 {graph.hiddenCount} 台边缘节点（前往设备列表查看全量）
        </div>
      ) : null}

      <svg
        ref={svgRef}
        viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
        className={`h-104 w-full touch-none select-none sm:h-124 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        role="img"
        aria-label="Tailscale 实时网状组网拓扑雷达图"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* 双层交错直连轨道 + DERP 枢纽环 + 外环参考线 */}
        {[DIRECT_INNER_RING, DERP_HUB_RING, DIRECT_OUTER_RING, OUTER_IDLE_RING].map(
          (r) => (
            <circle
              key={r}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="var(--border)"
              strokeOpacity={
                r === DIRECT_INNER_RING || r === DIRECT_OUTER_RING
                  ? "0.52"
                  : "0.35"
              }
              strokeDasharray="4 4"
            />
          ),
        )}

        {/* 连接链路 + 活跃隧道动态流向粒子虚线 */}
        {graph.edges.map((e) => {
          const from = nodeMap.get(e.fromId);
          const to = nodeMap.get(e.toId);
          const inFilter =
            (!from || matchesFilter(from, filter)) &&
            (!to || matchesFilter(to, filter));
          const isFocused = activeFocusId
            ? e.fromId === activeFocusId || e.toId === activeFocusId
            : true;
          const opacity = !inFilter
            ? 0.1
            : !isFocused
              ? 0.26
              : e.tone === "idle"
                ? 0.38
                : 0.86;
          const stroke = edgeStroke(e);

          return (
            <g key={e.id} opacity={opacity}>
              <line
                x1={e.fromX}
                y1={e.fromY}
                x2={e.toX}
                y2={e.toY}
                stroke={stroke}
                strokeWidth={e.weight}
                strokeDasharray={e.dashed ? "5 4" : undefined}
              />
              {e.animated && inFilter ? (
                <line
                  x1={e.fromX}
                  y1={e.fromY}
                  x2={e.toX}
                  y2={e.toY}
                  stroke={stroke}
                  strokeWidth={Math.min(4.5, e.weight + 0.5)}
                  strokeLinecap="round"
                  strokeDasharray="4 14"
                  className={
                    e.throughputBps > 64 * 1024
                      ? "animate-dash-flow-fast"
                      : "animate-dash-flow"
                  }
                />
              ) : null}
            </g>
          );
        })}

        {/* 基础节点层（默认碰撞避让后的单行紧凑胶囊，零重叠） */}
        {graph.nodes.map((node) => {
          const selected = node.id === selectedId;
          const isFocus = node.id === activeFocusId;
          const visible = matchesFilter(node, filter);
          const fill = nodeFill(node);

          return (
            <g
              key={node.id}
              data-node-btn="true"
              transform={`translate(${node.x}, ${node.y})`}
              opacity={visible ? 1 : 0.16}
              role="button"
              tabIndex={0}
              aria-label={`${node.label} (${node.sublabel})`}
              className="cursor-pointer outline-none"
              onMouseEnter={() => setHoveredId(node.id)}
              onMouseLeave={() =>
                setHoveredId((cur) => (cur === node.id ? null : cur))
              }
              onClick={() => onSelectNode(node)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  onSelectNode(node);
                }
              }}
            >
              {(node.kind === "self" || selected) && (
                <circle
                  r={node.radius + 7}
                  fill={fill}
                  fillOpacity="0.18"
                  className="animate-radar-pulse"
                />
              )}

              <circle
                r={node.radius}
                fill={fill}
                stroke="var(--card)"
                strokeWidth="2.2"
              />

              {node.isPostQuantum ? (
                <circle
                  cx={node.radius - 1}
                  cy={-node.radius + 1}
                  r="4"
                  fill="var(--primary)"
                  stroke="var(--card)"
                  strokeWidth="1.2"
                />
              ) : null}

              {!isFocus ? (
                <g transform={`translate(${node.labelDx}, ${node.labelDy})`}>
                  <rect
                    x={-node.pillWidth / 2}
                    y={-10}
                    width={node.pillWidth}
                    height={20}
                    rx="5"
                    fill="var(--card)"
                    fillOpacity="0.94"
                    stroke={selected ? "var(--primary)" : "var(--border)"}
                    strokeWidth={selected ? "1.3" : "0.8"}
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fill="var(--foreground)"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {node.shortLabel}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}

        {/* 顶层焦点展开浮牌（悬浮或选中节点永不被邻近节点遮挡） */}
        {focusNode ? (
          <g
            pointerEvents="none"
            transform={`translate(${focusNode.x + focusNode.labelDx}, ${focusNode.y + focusNode.labelDy})`}
          >
            {(() => {
              const titleText = truncateVisual(focusNode.label, 17);
              const subText = focusNode.relayCode
                ? `${focusNode.sublabel} · ${focusNode.relayCode.toUpperCase()}`
                : focusNode.sublabel;
              const boxW = Math.round(
                Math.min(
                  168,
                  Math.max(
                    108,
                    Math.max(visualWidth(titleText), visualWidth(subText)) *
                      6.4 +
                      18,
                  ),
                ),
              );
              return (
                <>
                  <rect
                    x={-boxW / 2}
                    y={-15}
                    width={boxW}
                    height={32}
                    rx="6"
                    fill="var(--popover)"
                    stroke="var(--primary)"
                    strokeWidth="1.4"
                  />
                  <text
                    x="0"
                    y="-2"
                    textAnchor="middle"
                    fill="var(--foreground)"
                    fontSize="10.5"
                    fontWeight="700"
                  >
                    {titleText}
                  </text>
                  <text
                    x="0"
                    y="11"
                    textAnchor="middle"
                    fill="var(--muted-foreground)"
                    fontSize="9.2"
                    fontFamily="var(--font-mono)"
                  >
                    {truncateVisual(subText, 21)}
                  </text>
                </>
              );
            })()}
          </g>
        ) : null}
      </svg>
    </div>
  );
}
