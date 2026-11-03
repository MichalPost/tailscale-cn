import { ConclusionStrip } from "@/components/ConclusionStrip";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { StatusView } from "@/lib/tailscale";

export function OverviewPage({
  status,
  busy,
  error,
  onRefresh,
  onToggle,
}: {
  status: StatusView | null;
  busy: boolean;
  error: string | null;
  onRefresh: () => void;
  onToggle: (want: boolean) => void;
}) {
  const sum = status?.pathSummary;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">总览</h1>
        <p className="text-sm text-muted-foreground">
          一眼看清连接健康：在线数、DERP 条数、出口与本机状态
        </p>
      </header>

      <ConclusionStrip
        status={status}
        busy={busy}
        onRefresh={onRefresh}
        onToggle={onToggle}
      />

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {!status && !error ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            还没读到状态——请先安装官方 Tailscale，然后点「刷新」。
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="本机 IP" value={(status?.selfIps || []).join("\n") || "—"} />
        <Kpi label="首选 DERP" value={status?.selfRelay || "—"} />
        <Kpi
          label="MagicDNS"
          value={
            status?.magicDnsSuffix ? `*.${status.magicDnsSuffix}` : "—"
          }
        />
        <Kpi
          label="客户端"
          value={(status?.version || "—").split("\n")[0] || "—"}
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">路径健康</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
            <Bar n={sum?.direct} total={sum?.online} className="bg-emerald-600" />
            <Bar n={sum?.derp} total={sum?.online} className="bg-destructive" />
            <Bar n={sum?.peerRelay} total={sum?.online} className="bg-amber-500" />
            <Bar n={sum?.idle} total={sum?.online} className="bg-muted-foreground/40" />
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <Legend color="bg-emerald-600" label={`直连 ${sum?.direct ?? 0}`} />
            <Legend color="bg-destructive" label={`DERP ${sum?.derp ?? 0}`} />
            <Legend color="bg-amber-500" label={`Peer Relay ${sum?.peerRelay ?? 0}`} />
            <Legend
              color="bg-muted-foreground/40"
              label={`未建链 ${sum?.idle ?? 0}`}
            />
            <Badge variant="outline">离线 {sum?.offline ?? 0}</Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            有 CurAddr 记为直连；活动会话无直连地址记为 DERP。顶栏「走 DERP」变红时，到「设备」里逐台看。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="space-y-1 pt-4">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="text-sm font-medium whitespace-pre-wrap break-all">
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function Bar({
  n,
  total,
  className,
}: {
  n?: number;
  total?: number;
  className: string;
}) {
  const t = Math.max(total || 0, 1);
  const w = ((n || 0) / t) * 100;
  if (!n) return null;
  return <div className={className} style={{ width: `${w}%` }} />;
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
      <span className={`size-2 rounded-full ${color}`} />
      {label}
    </span>
  );
}
