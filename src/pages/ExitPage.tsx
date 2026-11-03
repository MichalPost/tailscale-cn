import { useState } from "react";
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
import { tsApi, type StatusView } from "@/lib/tailscale";

export function ExitPage({
  status,
  busy,
  onSetExit,
  onLan,
  onSuggest,
  onAdvertise,
}: {
  status: StatusView | null;
  busy: boolean;
  onSetExit: (target: string | null) => void;
  onLan: (v: boolean) => void;
  onSuggest: () => void;
  onAdvertise: (v: boolean) => void;
}) {
  const current =
    status?.prefs.exitNodeIp || status?.prefs.exitNodeId || "";
  const candidates = (status?.peers || []).filter((p) => p.exitNodeOption);
  const [listOut, setListOut] = useState("");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">出口节点</h1>
        <p className="text-sm text-muted-foreground">
          选择组网内设备当上网出口；也可让本机提供出口。官方 Locations / Mullvad
          为商业能力，开源内核不含。
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">选用方式说明</CardTitle>
          <CardDescription>
            「自动选择」会在可用出口中挑一个；若管理员在策略里配置了强制出口（mandatory
            exit），本机可能无法自行清除。智能推荐基于延迟建议，不强制锁定。
          </CardDescription>
        </CardHeader>
      </Card>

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
            onClick={() => onSetExit("auto:any")}
          >
            自动选择出口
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
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void tsApi
                .exitNodeList()
                .then(setListOut)
                .catch((e) => setListOut(String(e)))
            }
          >
            列出全部出口
          </Button>
          <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5">
            <Label className="text-xs">允许访问局域网</Label>
            <Switch
              checked={!!status?.prefs.exitNodeAllowLanAccess}
              disabled={busy}
              onCheckedChange={onLan}
            />
          </div>
          {listOut ? (
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
              {listOut}
            </pre>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机作为出口</CardTitle>
          <CardDescription>
            对应官方菜单「Run exit node…」。还需管理后台允许，并通常要开启 IP 转发。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
            <div>
              <Label className="text-sm">分享为本机出口节点</Label>
              <p className="text-[11px] text-muted-foreground">
                开启后，网内其他设备可选用本机上网出口
              </p>
            </div>
            <Switch
              checked={!!status?.prefs.advertiseExitNode}
              disabled={busy}
              onCheckedChange={onAdvertise}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">可选节点</CardTitle>
          <CardDescription>网内已开放出口能力的设备（托盘子菜单同步）</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              暂无可用出口（与官方「No exit node available」相同）。请先在另一台设备开启「广告为出口节点」，并在管理后台允许使用。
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
