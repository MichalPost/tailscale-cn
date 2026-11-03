import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { StatusView } from "@/lib/tailscale";

export function ExitPage({
  status,
  busy,
  onSetExit,
  onLan,
  onSuggest,
}: {
  status: StatusView | null;
  busy: boolean;
  onSetExit: (target: string | null) => void;
  onLan: (v: boolean) => void;
  onSuggest: () => void;
}) {
  const current =
    status?.prefs.exitNodeIp || status?.prefs.exitNodeId || "";
  const candidates = (status?.peers || []).filter((p) => p.exitNodeOption);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">出口节点</h1>
        <p className="text-sm text-muted-foreground">
          把流量经指定节点出公网；无候选时需在对端开启 advertise-exit-node
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">当前出口</CardTitle>
          <CardDescription>
            {current ? (
              <span className="font-mono text-foreground">{current}</span>
            ) : (
              "未设置（直连本机出口）"
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !current}
            onClick={() => onSetExit(null)}
          >
            清除出口
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={onSuggest}
          >
            智能推荐出口
          </Button>
          <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5">
            <Label className="text-xs">允许局域网访问</Label>
            <Switch
              checked={!!status?.prefs.exitNodeAllowLanAccess}
              disabled={busy}
              onCheckedChange={onLan}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">可选节点</CardTitle>
          <CardDescription>
            来自 status 中 ExitNodeOption=true 的 peer
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              暂无可用出口节点。可在 Linux 对端执行{" "}
              <code className="font-mono text-xs">
                tailscale set --advertise-exit-node
              </code>{" "}
              并在 ACL 中允许。
            </p>
          ) : (
            candidates.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
              >
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {p.hostname}
                    {p.exitNode ? <Badge>使用中</Badge> : null}
                    {!p.online ? <Badge variant="outline">离线</Badge> : null}
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {(p.ips || []).join(" · ")}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !p.online}
                  onClick={() => onSetExit(p.ips[0] || p.dnsName)}
                >
                  选用
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
