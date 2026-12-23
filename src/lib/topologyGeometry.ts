export const TOPO_WIDTH = 860;
export const TOPO_HEIGHT = 540;
export const DIRECT_INNER_RING = 126;
export const DIRECT_OUTER_RING = 176;
export const DERP_HUB_RING = 146;
export const DERP_LEAF_RING_A = 206;
export const DERP_LEAF_RING_B = 232;
export const OUTER_IDLE_RING = 222;

const PILL_HEIGHT = 20;
const LABEL_PAD_X = 12;
const LABEL_PAD_Y = 8;

export interface PositionableLabelNode {
  kind: "self" | "derp-hub" | "peer";
  x: number;
  y: number;
  labelDx: number;
  labelDy: number;
  pillWidth: number;
}

export function polar(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: Math.round(cx + r * Math.cos(angleRad)),
    y: Math.round(cy + r * Math.sin(angleRad)),
  };
}

/** 估算中英文混排字符串的视觉宽度（ASCII 计 1，CJK 全角计 1.85） */
export function visualWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += ch.charCodeAt(0) > 127 ? 1.85 : 1;
  }
  return w;
}

export function truncateVisual(text: string, maxUnits: number): string {
  if (visualWidth(text) <= maxUnits) return text;
  let w = 0;
  let out = "";
  for (const ch of text) {
    const cw = ch.charCodeAt(0) > 127 ? 1.85 : 1;
    if (w + cw + 1.2 > maxUnits) return `${out}…`;
    out += ch;
    w += cw;
  }
  return out;
}

export function estimatePillWidth(shortLabel: string): number {
  return Math.round(
    Math.min(108, Math.max(46, visualWidth(shortLabel) * 6.5 + 14)),
  );
}

export function computeEdgeWeight(
  bps: number,
  latencyMs: number | undefined,
  tone: "direct" | "derp" | "peer-relay" | "idle" | "offline",
): number {
  if (tone === "idle" || tone === "offline") return 1.1;
  const base = tone === "direct" ? 1.85 : 1.5;
  const trafficBoost =
    bps > 1024 ? Math.min(2.1, Math.log10(bps / 512) * 0.65) : 0;
  const latencyAdjust =
    typeof latencyMs === "number" && latencyMs > 0
      ? latencyMs <= 25
        ? 0.35
        : latencyMs >= 120
          ? -0.25
          : 0
      : 0;
  return Number(
    Math.max(1.2, Math.min(4.2, base + trafficBoost + latencyAdjust)).toFixed(
      2,
    ),
  );
}

export function resolveLabelCollisions<T extends PositionableLabelNode>(
  nodes: T[],
): void {
  const movable = nodes.filter((n) => n.kind !== "self");
  for (let iter = 0; iter < 10; iter += 1) {
    let moved = false;
    for (let i = 0; i < movable.length; i += 1) {
      for (let j = i + 1; j < movable.length; j += 1) {
        const a = movable[i];
        const b = movable[j];
        const ax = a.x + a.labelDx;
        const ay = a.y + a.labelDy;
        const bx = b.x + b.labelDx;
        const by = b.y + b.labelDy;
        const minW = (a.pillWidth + b.pillWidth) / 2 + 5;
        const minH = PILL_HEIGHT + 4;
        const dx = ax - bx;
        const dy = ay - by;
        const overlapX = minW - Math.abs(dx);
        const overlapY = minH - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          const pushY = (dy >= 0 ? 1 : -1) * (overlapY * 0.55 + 1);
          const pushX = (dx >= 0 ? 1 : -1) * (overlapX * 0.25);
          if (overlapY <= overlapX) {
            a.labelDy += pushY;
            b.labelDy -= pushY;
          } else {
            a.labelDx += pushX;
            b.labelDx -= pushX;
          }
        }
      }
    }
    for (const n of movable) {
      const halfW = n.pillWidth / 2;
      const absX = Math.max(
        LABEL_PAD_X + halfW,
        Math.min(TOPO_WIDTH - LABEL_PAD_X - halfW, n.x + n.labelDx),
      );
      const absY = Math.max(
        LABEL_PAD_Y + PILL_HEIGHT / 2,
        Math.min(
          TOPO_HEIGHT - LABEL_PAD_Y - PILL_HEIGHT / 2,
          n.y + n.labelDy,
        ),
      );
      n.labelDx = Math.round(absX - n.x);
      n.labelDy = Math.round(absY - n.y);
    }
    if (!moved) break;
  }
}
