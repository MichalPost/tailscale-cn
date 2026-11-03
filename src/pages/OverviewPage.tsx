import { Loader2, LogIn } from "lucide-react";
import { ConclusionStrip } from "@/components/ConclusionStrip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { KernelInfo, StatusView } from "@/lib/tailscale";

export function OverviewPage({
  status,
  busy,
  error,
  kernel,
  onRefresh,
  onToggle,
  onEnsureKernel,
  onLogin,
}: {
  status: StatusView | null;
  busy: boolean;
  error: string | null;
  kernel: KernelInfo | null;
  onRefresh: () => void | Promise<unknown>;
  onToggle: (want: boolean) => void | Promise<unknown>;
  onEnsureKernel: () => void;
  onLogin: () => void;
}) {
  const sum = status?.pathSummary;
  const backend = status?.backendState;
  const needKernel =
    !status ||
    (kernel != null && !kernel.ready) ||
    backend === "NoState" ||
    backend === "Stopped";
  const needLogin =
    !needKernel &&
    (backend === "NeedsLogin" ||
      !!status?.prefs.loggedOut ||
      !!status?.authUrl);

  return (
    <div className="@container/overview mx-auto max-w-4xl space-y-4 motion-safe:animate-fade-in">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight @md/overview:text-2xl">
          总览
        </h1>
        <p className="text-sm text-muted-foreground text-pretty">
          看看现在连上了几台、有没有走中继、出口是谁
        </p>
      </header>

      <ConclusionStrip
        status={status}
        busy={busy}
        onRefresh={onRefresh}
        onToggle={onToggle}
      />

      {needKernel ? (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="space-y-1 text-sm">
              <p className="font-medium">组网服务未就绪</p>
              <p className="text-muted-foreground">
                {error ||
                  kernel?.detail ||
                  "Windows 上与官方共用服务名 Tailscale。关掉官方客户端后服务可能停掉——不必再开官方窗口，点右侧用 TailCN 内嵌内核拉起即可。"}
              </p>
            </div>
            <Button type="button" size="sm" disabled={busy} onClick={onEnsureKernel}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              启动组网服务
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!needKernel && needLogin ? (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="space-y-1 text-sm">
              <p className="font-medium">需要登录</p>
              <p className="text-muted-foreground">
                与官方客户端相同：会打开系统浏览器，在网页里用账号完成验证后，这台电脑自动加入组网。
              </p>
            </div>
            <Button type="button" size="sm" disabled={busy} onClick={onLogin}>
              {busy ? <Loader2 className="animate-spin" /> : <LogIn />}
              浏览器登录
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-3 @sm/overview:grid-cols-2 @3xl/overview:grid-cols-4">
        <Kpi label="本机 IP" value={(status?.selfIps || []).join("\n") || "—"} />
        <Kpi label="常用中继区" value={status?.selfRelay || "—"} />
        <Kpi
          label="域名后缀"
          value={status?.magicDnsSuffix ? `*.${status.magicDnsSuffix}` : "—"}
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
