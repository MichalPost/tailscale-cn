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
          看看现在连上了几台、有没有走中继、出口是谁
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
            还读不到状态。请先安装 Tailscale，再点「刷新」。
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="本机 IP" value={(status?.selfIps || []).join("\n") || "—"} />
        <Kpi label="常用中继区" value={status?.selfRelay || "—"} />
        <Kpi
          label="域名后缀"
          value={
            status?.magicDnsSuffix ? `*.${status.magicDnsSuffix}` : "—"
          }
        />
        <Kpi
          label="版本"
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
            <Legend color="bg-destructive" label={`中继 ${sum?.derp ?? 0}`} />
            <Legend color="bg-amber-500" label={`节点中继 ${sum?.peerRelay ?? 0}`} />
            <Legend
              color="bg-muted-foreground/40"
              label={`空闲 ${sum?.idle ?? 0}`}
            />
            <Badge variant="outline">离线 {sum?.offline ?? 0}</Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            绿色多为直连，红色表示在走中继（通常更慢）。变红时到「设备」里点开看看。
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
