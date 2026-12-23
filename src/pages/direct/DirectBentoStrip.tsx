import { Globe, Radio, ShieldCheck, Wifi } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { NetcheckReportView, StatusView } from "@/lib/tailscale";

export function DirectBentoStrip({
  status,
  netcheck,
  derpNames,
  netcheckLoading,
}: {
  status: StatusView | null;
  netcheck: NetcheckReportView | null;
  derpNames: Record<string, string>;
  netcheckLoading: boolean;
}) {
  const peers = status?.peers || [];
  const onlinePeers = peers.filter((p) => p.online);
  const directCount = onlinePeers.filter((p) => p.pathKind === "direct").length;
  const peerRelayCount = onlinePeers.filter(
    (p) => p.pathKind === "peer-relay",
  ).length;
  const derpCount = onlinePeers.filter((p) => p.pathKind === "derp").length;
  const pqCount = onlinePeers.filter((p) => p.isPostQuantum).length;

  const directPct =
    onlinePeers.length > 0
      ? Math.min(
          100,
          Math.round(((directCount + peerRelayCount) / onlinePeers.length) * 100),
        )
      : status?.backendState === "Running"
        ? 100
        : 0;

  const r = 26;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - directPct / 100);

  const fallbackRelayCode = (status?.selfRelay || "").toLowerCase();
  const preferredDerpTitle =
    netcheck?.preferredDerpName ||
    (fallbackRelayCode
      ? `${fallbackRelayCode.toUpperCase()}${derpNames[fallbackRelayCode] ? ` · ${derpNames[fallbackRelayCode]}` : ""}`
      : "未探测");
  const preferredLatency =
    netcheck?.preferredDerpLatencyMs != null
      ? `${netcheck.preferredDerpLatencyMs.toFixed(1)} ms`
      : "点击下方体检获取延迟";

  const natAccent =
    netcheck?.natKind === "hard-symmetric" || netcheck?.natKind === "udp-blocked"
      ? "warning"
      : netcheck
        ? "success"
        : "info";

  return (
    <div className="grid gap-3 @lg/page:grid-cols-2 @4xl/page:grid-cols-12">
      {/* 1. 全网直连率环形仪表 */}
      <Card
        size="sm"
        elevated
        accent={derpCount > 0 ? "warning" : "success"}
        className="@4xl/page:col-span-4"
      >
        <CardContent className="flex items-center gap-3.5">
          <svg
            viewBox="0 0 68 68"
            className="size-15 shrink-0"
            aria-label={`全网直连率 ${directPct}%`}
          >
            <circle
              cx="34"
              cy="34"
              r={r}
              fill="none"
              stroke="var(--border)"
              strokeWidth="5.5"
            />
            <circle
              cx="34"
              cy="34"
              r={r}
              fill="none"
              stroke={directPct >= 75 ? "var(--success)" : "var(--warning)"}
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 34 34)"
            />
            <text
              x="34"
              y="38"
              textAnchor="middle"
              fill="var(--foreground)"
              fontSize="12.5"
              fontWeight="700"
              className="metric-value"
            >
              {directPct}%
            </text>
          </svg>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 text-xs">
              <span className="font-semibold text-foreground">全网直连率</span>
              <Badge
                variant={derpCount > 0 ? "warning" : "success"}
                className="tabular-nums"
              >
                {derpCount > 0 ? `${derpCount} 中继待攻坚` : "全链路畅通"}
              </Badge>
            </div>
            <Progress value={directPct} className="h-1.5" />
            <p className="text-[11px] leading-snug text-muted-foreground tabular-nums">
              直连 {directCount} · 节点中继 {peerRelayCount} / 在线 {onlinePeers.length}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 2. 本机 NAT 打洞类型判定 */}
      <Card
        size="sm"
        elevated
        accent={natAccent}
        className="@4xl/page:col-span-3"
      >
        <CardContent className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Wifi className="size-3.5 shrink-0 text-primary" />
              本机 NAT 穿透评级
            </span>
            {netcheckLoading ? (
              <Badge variant="neutral">探测中…</Badge>
            ) : netcheck ? (
              <Badge
                variant={
                  netcheck.natKind === "hard-symmetric" ||
                  netcheck.natKind === "udp-blocked"
                    ? "warning"
                    : "success"
                }
              >
                {netcheck.udp ? "UDP 畅通" : "UDP 受阻"}
              </Badge>
            ) : null}
          </div>
          <div className="truncate text-sm leading-snug font-semibold text-foreground">
            {netcheck ? netcheck.natKindLabel : "尚未执行 NAT 体检"}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>IPv4 {netcheck ? (netcheck.ipv4 ? "✓" : "✕") : "—"}</span>
            <span>·</span>
            <span>IPv6 {netcheck ? (netcheck.ipv6 ? "✓ 双栈" : "未就绪") : "—"}</span>
            {netcheck?.upnp === true ||
            netcheck?.pmp === true ||
            netcheck?.pcp === true ? (
              <>
                <span>·</span>
                <span className="text-success">UPnP/PMP 已启用</span>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* 3. 首选 DERP 中继枢纽与最低延迟 */}
      <Card size="sm" elevated accent="primary" className="@4xl/page:col-span-3">
        <CardContent className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Globe className="size-3.5 shrink-0 text-primary" />
              首选 DERP 信令枢纽
            </span>
            {netcheck?.preferredDerpLatencyMs != null ? (
              <Badge
                variant={
                  netcheck.preferredDerpLatencyMs <= 45
                    ? "success"
                    : netcheck.preferredDerpLatencyMs <= 95
                      ? "info"
                      : "warning"
                }
                className="font-mono tabular-nums"
              >
                {preferredLatency}
              </Badge>
            ) : null}
          </div>
          <div className="truncate text-sm leading-snug font-semibold text-foreground">
            {preferredDerpTitle}
          </div>
          <p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
            {netcheck?.globalV4
              ? `公网端点 ${netcheck.globalV4}`
              : "负责初始 Disco 密钥交换与中继兜底"}
          </p>
        </CardContent>
      </Card>

      {/* 4. 后量子加密覆盖 */}
      <Card size="sm" elevated accent="info" className="@4xl/page:col-span-2">
        <CardContent className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 shrink-0 text-info" />
            <span>后量子隧道</span>
          </div>
          <div className="text-sm leading-snug font-semibold text-foreground metric-value">
            {pqCount} / {onlinePeers.length} 台
          </div>
          <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Radio className="size-3 shrink-0 text-info" />
            ML-KEM-768 握手
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
