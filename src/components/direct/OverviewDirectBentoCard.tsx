import { Network, ShieldCheck, Zap } from "lucide-react";
import type { DeviceDrillFilter } from "@/components/ConclusionStrip";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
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
import type { StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

function SegmentBar({
  n,
  total,
  className,
}: {
  n?: number;
  total?: number;
  className: string;
}) {
  if (!n) return null;
  const denom = Math.max(total || 0, n, 1);
  const w = Math.min(100, (n / denom) * 100);
  return (
    <div className={cn("transition-all", className)} style={{ width: `${w}%` }} />
  );
}

function DrillChip({
  dotClass,
  label,
  count,
  highlight,
  hint,
  onClick,
}: {
  dotClass: string;
  label: string;
  count: number;
  highlight?: boolean;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <SurfaceAction
      hint={hint}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs leading-snug transition-colors",
        highlight
          ? "border-warning/40 bg-warning-subtle font-medium text-warning hover:opacity-90"
          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <span className={cn("size-2 shrink-0 rounded-full", dotClass)} aria-hidden />
      <span>{label}</span>
      <span className="font-semibold text-foreground tabular-nums">{count}</span>
    </SurfaceAction>
  );
}

export function OverviewDirectBentoCard({
  status,
  pqPeersCount,
  onDrillDevices,
  onNavigate,
}: {
  status: StatusView | null;
  pqPeersCount: number;
  onDrillDevices: (filter: DeviceDrillFilter) => void;
  onNavigate: (page: PageId) => void;
}) {
  const sum = status?.pathSummary;
  const onlinePeers = (status?.peers || []).filter((p) => p.online).length;
  const directPlusRelay = (sum?.direct ?? 0) + (sum?.peerRelay ?? 0);
  const derpCount = sum?.derp ?? 0;
  const directPct =
    onlinePeers > 0
      ? Math.min(100, Math.round((directPlusRelay / onlinePeers) * 100))
      : status?.backendState === "Running"
        ? 100
        : 0;

  const r = 28;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - directPct / 100);

  return (
    <Card elevated accent={derpCount > 0 ? "warning" : "success"}>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle>全网直连率与连接路径健康分布</CardTitle>
            <CardDescription>
              实时监控直连、DERP 中继与节点中继占比；发现中继降速时可一键进入直连攻坚打洞升级
            </CardDescription>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Badge variant="neutral" className="tabular-nums">
              对端共 {status?.peers.length ?? 0} 台
            </Badge>
            <Button
              size="xs"
              variant={derpCount > 0 ? "default" : "outline"}
              onClick={() => onNavigate("direct")}
            >
              <Zap />
              {derpCount > 0 ? `直连攻坚 (${derpCount} 中继)` : "直连攻坚"}
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => onNavigate("topology")}
            >
              <Network />
              拓扑雷达
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4 @2xl/page:grid-cols-12">
        <div className="flex items-center gap-3.5 rounded-lg border border-border/80 bg-muted/30 p-3 @2xl/page:col-span-4">
          <svg
            viewBox="0 0 72 72"
            className="size-16 shrink-0"
            aria-label={`全网直连率 ${directPct}%`}
          >
            <circle
              cx="36"
              cy="36"
              r={r}
              fill="none"
              stroke="var(--border)"
              strokeWidth="6"
            />
            <circle
              cx="36"
              cy="36"
              r={r}
              fill="none"
              stroke={directPct >= 75 ? "var(--success)" : "var(--warning)"}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 36 36)"
            />
            <text
              x="36"
              y="39"
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="13"
              fontWeight="700"
              className="metric-value"
            >
              {directPct}%
            </text>
          </svg>

          <div className="min-w-0 space-y-1 text-xs">
            <div className="font-semibold text-foreground">
              {derpCount > 0
                ? `${derpCount} 台走 DERP 中继可优化`
                : onlinePeers > 0
                  ? "活跃节点均已低延迟直通"
                  : "等待对端设备上线"}
            </div>
            <div className="text-[11px] leading-snug text-muted-foreground tabular-nums">
              直连 {sum?.direct ?? 0} + 节点中继 {sum?.peerRelay ?? 0} / 在线对端{" "}
              {onlinePeers}
            </div>
            {pqPeersCount > 0 ? (
              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-info">
                <ShieldCheck className="size-3 shrink-0" />
                ML-KEM-768 后量子 {pqPeersCount} 台
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col justify-center space-y-3 @2xl/page:col-span-8">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
            <SegmentBar n={sum?.direct} total={onlinePeers} className="bg-success" />
            <SegmentBar n={sum?.derp} total={onlinePeers} className="bg-warning" />
            <SegmentBar n={sum?.peerRelay} total={onlinePeers} className="bg-info" />
            <SegmentBar
              n={sum?.idle}
              total={onlinePeers}
              className="bg-muted-foreground/35"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DrillChip
              dotClass="bg-success"
              label="直连"
              count={sum?.direct ?? 0}
              hint="点击查看已建立 WireGuard UDP 直连的节点"
              onClick={() => onDrillDevices("direct")}
            />
            <DrillChip
              dotClass="bg-warning"
              label="DERP 中继"
              count={sum?.derp ?? 0}
              highlight={(sum?.derp ?? 0) > 0}
              hint="点击筛选当前走 DERP 中继的节点"
              onClick={() => onDrillDevices("derp")}
            />
            <DrillChip
              dotClass="bg-info"
              label="节点中继"
              count={sum?.peerRelay ?? 0}
              hint="点击筛选经由组网内节点中继 (Peer Relay) 转发的设备"
              onClick={() => onDrillDevices("peer-relay")}
            />
            <DrillChip
              dotClass="bg-muted-foreground/50"
              label="空闲"
              count={sum?.idle ?? 0}
              hint="在线但当前无活跃流量（发起访问时自动按需打洞）"
              onClick={() => onDrillDevices("online")}
            />
            <DrillChip
              dotClass="bg-border"
              label="离线"
              count={sum?.offline ?? 0}
              hint="点击查看当前离线的历史注册设备"
              onClick={() => onDrillDevices("offline")}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
