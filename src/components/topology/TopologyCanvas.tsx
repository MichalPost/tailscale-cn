import { useState } from "react";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  TOPO_HEIGHT,
  TOPO_WIDTH,
  type TopologyGraph,
  type TopologyNode,
} from "@/lib/topologyLayout";

function edgeStroke(tone: string): string {
  switch (tone) {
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

export function TopologyCanvas({
  graph,
  selectedId,
  onSelectNode,
}: {
  graph: TopologyGraph;
  selectedId: string | null;
  onSelectNode: (node: TopologyNode) => void;
}) {
  const [zoom, setZoom] = useState(1);

  const cx = TOPO_WIDTH / 2;
  const cy = TOPO_HEIGHT / 2;
  const viewW = TOPO_WIDTH / zoom;
  const viewH = TOPO_HEIGHT / zoom;
  const viewX = cx - viewW / 2;
  const viewY = cy - viewH / 2;

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card mesh-grid-bg">
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-border/80 bg-card/90 p-1 shadow-xs backdrop-blur-xs">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="放大拓扑视图"
          onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(2))))}
        >
          <ZoomIn className="size-3.5" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="缩小拓扑视图"
          onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.2).toFixed(2))))}
        >
          <ZoomOut className="size-3.5" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="重置拓扑缩放"
          onClick={() => setZoom(1)}
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </div>

      <svg
        viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
        className="h-112 w-full select-none sm:h-128"
        role="img"
        aria-label="Tailscale 实时网状组网拓扑雷达图"
      >
        {/* 同心雷达测距参考环 */}
        {[82, 150, 234].map((r) => (
          <circle
            key={r}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--border)"
            strokeOpacity="0.55"
            strokeDasharray="4 4"
          />
        ))}

        {/* 连接链路 */}
        {graph.edges.map((e) => (
          <line
            key={e.id}
            x1={e.fromX}
            y1={e.fromY}
            x2={e.toX}
            y2={e.toY}
            stroke={edgeStroke(e.tone)}
            strokeWidth={e.tone === "direct" ? 2.1 : 1.5}
            strokeOpacity={e.tone === "idle" ? 0.38 : 0.78}
            strokeDasharray={e.dashed ? "5 4" : undefined}
          />
        ))}

        {/* 节点渲染 */}
        {graph.nodes.map((node) => {
          const isSelected = selectedId === node.id;
          const radius =
            node.kind === "self" ? 18 : node.kind === "derp-hub" ? 13 : 11;
          const fill = nodeFill(node);

          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              onClick={() => onSelectNode(node)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`${node.label} (${node.sublabel})`}
              onKeyDown={(ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  onSelectNode(node);
                }
              }}
            >
              {(node.kind === "self" || isSelected) ? (
                <circle
                  r={radius + 7}
                  fill={fill}
                  fillOpacity="0.16"
                  className="animate-radar-pulse"
                />
              ) : null}

              <circle
                r={radius}
                fill="var(--card)"
                stroke={fill}
                strokeWidth={isSelected ? 3.2 : 2.2}
              />
              <circle
                r={Math.max(4, radius - 5)}
                fill={fill}
                fillOpacity={node.online ? 0.9 : 0.45}
              />

              {/* 后量子混合加密角标 (ML-KEM-768) */}
              {node.isPostQuantum ? (
                <g transform={`translate(${radius - 2}, ${-radius + 2})`}>
                  <rect
                    x="-9"
                    y="-7"
                    width="18"
                    height="13"
                    rx="4"
                    fill="var(--primary)"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="8"
                    fontWeight="700"
                    fill="var(--primary-foreground)"
                  >
                    PQ
                  </text>
                </g>
              ) : null}

              {/* 节点主标题与副标签背景衬底（防止与线条重叠看不清） */}
              <g transform={`translate(0, ${radius + 13})`}>
                <rect
                  x="-54"
                  y="-9"
                  width="108"
                  height="28"
                  rx="5"
                  fill="var(--card)"
                  fillOpacity="0.86"
                />
                <text
                  textAnchor="middle"
                  y="1"
                  fontSize="11"
                  fontWeight="600"
                  fill="var(--foreground)"
                >
                  {node.label.length > 14
                    ? `${node.label.slice(0, 13)}…`
                    : node.label}
                </text>
                <text
                  textAnchor="middle"
                  y="14"
                  fontSize="9.5"
                  fill="var(--muted-foreground)"
                >
                  {node.sublabel.length > 16
                    ? `${node.sublabel.slice(0, 15)}…`
                    : node.sublabel}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
