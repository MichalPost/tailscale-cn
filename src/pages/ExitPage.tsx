import { useEffect, useMemo, useState } from "react";
import { Compass, ListFilter, Sparkles, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { PathBadge } from "@/components/console/PathBadge";
import { SettingRow } from "@/components/console/SettingRow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  resolveExitNodeDisplay,
  tsApi,
  type IpForwardHint,
  type PeerView,
  type StatusView,
} from "@/lib/tailscale";

export function ExitPage({
  status,
  busy,
  onSetExit,
  onLan,
  onAdvertise,
}: {
  status: StatusView | null;
  busy: boolean;
  onSetExit: (target: string | null) => void;
  onLan: (v: boolean) => void;
  onAdvertise: (v: boolean) => void;
}) {
  const currentRaw =
    status?.prefs.exitNodeIp || status?.prefs.exitNodeId || "";
  const currentLabel = resolveExitNodeDisplay(status);
  const candidates = useMemo(
    () =>
      (status?.peers || [])
        .filter((p) => p.exitNodeOption)
        .slice()
        .sort((a, b) => Number(b.online) - Number(a.online)),
    [status?.peers],
  );

  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestText, setSuggestText] = useState("");
  const [suggestedPeer, setSuggestedPeer] = useState<PeerView | null>(null);

  const [listLoading, setListLoading] = useState(false);
  const [listOut, setListOut] = useState("");
  const [listErr, setListErr] = useState(false);

  const [forwardHint, setForwardHint] = useState<IpForwardHint | null>(null);

  useEffect(() => {
    if (status?.prefs.advertiseExitNode) {
      void tsApi
        .ipForwardHint()
        .then(setForwardHint)
        .catch(() => setForwardHint(null));
    }
  }, [status?.prefs.advertiseExitNode]);

  const handleSuggest = async () => {
    setSuggestLoading(true);
    try {
      const out = await tsApi.exitNodeSuggest();
      const trimmed = out.trim();
      setSuggestText(trimmed || "当前暂无可推荐的出口节点");
      const hit = candidates.find(
        (p) =>
          (p.hostname && trimmed.includes(p.hostname)) ||
          (p.dnsName && trimmed.includes(p.dnsName)) ||
          p.ips.some((ip) => trimmed.includes(ip)),
      );
      setSuggestedPeer(hit || null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSuggestLoading(false);
    }
  };

  const handleListAll = async () => {
    setListLoading(true);
    setListErr(false);
    try {
      const out = await tsApi.exitNodeList();
      setListOut(out);
    } catch (e) {
      setListErr(true);
      setListOut(e instanceof Error ? e.message : String(e));
    } finally {
      setListLoading(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="出口节点"
        description="选用组网内设备接管本机互联网出口流量，或将本机共享为出口节点（注：官方商业 Mullvad 位置节点不在开源内核范围内）"
      />

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>当前出口状态</CardTitle>
              <CardDescription>
                {currentRaw ? (
                  <span>
                    正在经由{" "}
                    <span className="font-semibold text-foreground">
                      {currentLabel}
                    </span>
                    {currentLabel !== currentRaw ? (
                      <span className="font-mono"> ({currentRaw})</span>
                    ) : null}{" "}
                    转发公网流量
                  </span>
                ) : (
                  "未设置出口节点（本机公网流量直接从本地网络发出）"
                )}
              </CardDescription>
            </div>
            <Badge variant={currentRaw ? "success" : "neutral"}>
              {currentRaw ? `已启用 · ${currentLabel}` : "本机直出"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !currentRaw}
              onClick={() => onSetExit(null)}
            >
              <XCircle />
              清除出口
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || candidates.length === 0}
              onClick={() => onSetExit("auto:any")}
            >
              <Compass />
              自动选择出口
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={suggestLoading}
              onClick={() => void handleSuggest()}
            >
              {!suggestLoading ? <Sparkles /> : null}
              智能推荐出口
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={listLoading}
              onClick={() => void handleListAll()}
            >
              {!listLoading ? <ListFilter /> : null}
              查询出口清单
            </Button>
          </div>

          {suggestText ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/35 bg-accent/40 px-3 py-2 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-semibold text-foreground">智能延迟推荐结果</div>
                <div className="font-mono text-muted-foreground break-all">
                  {suggestText}
                </div>
              </div>
              {suggestedPeer ? (
                <Button
                  type="button"
                  size="xs"
                  disabled={busy || suggestedPeer.exitNode}
                  onClick={() =>
                    onSetExit(
                      suggestedPeer.ips[0] ||
                        suggestedPeer.dnsName ||
                        suggestedPeer.hostname,
                    )
                  }
                >
                  {suggestedPeer.exitNode
                    ? "已是当前出口"
                    : `设为 ${suggestedPeer.hostname}`}
                </Button>
              ) : null}
            </div>
          ) : null}

          <SettingRow
            label="允许访问本机局域网"
            description="使用远端出口节点上网时，仍允许访问本机所在局域网的打印机、NAS 与路由器"
            checked={!!status?.prefs.exitNodeAllowLanAccess}
            disabled={busy}
            onChange={onLan}
          />

          {listOut ? (
            <ConsoleOutput
              title={listErr ? "查询出口节点报错" : "出口节点探测输出"}
              value={listOut}
              isError={listErr}
              onClear={() => setListOut("")}
              maxHeightClass="max-h-44"
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>可选出口节点</CardTitle>
          <CardDescription>
            组网内已开启出口能力且经管理后台批准的设备（与系统托盘子菜单实时同步）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {candidates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
              组网内暂无可用出口节点。可在另一台设备上开启「将本机设为出口节点」，并在网页管理后台批准后使用。
            </div>
          ) : (
            candidates.map((p, idx) => (
              <div
                key={p.id || p.dnsName || idx}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-3.5 py-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {p.hostname || p.dnsName}
                    </span>
                    <Badge variant={p.online ? "success" : "neutral"}>
                      {p.online ? "在线" : "离线"}
                    </Badge>
                    <PathBadge kind={p.pathKind} />
                    {p.exitNode ? <Badge variant="default">当前出口</Badge> : null}
                  </div>
                  <p className="font-mono text-xs text-muted-foreground tabular-nums">
                    {p.ips.join(" · ") || "无 IP"}
                    {p.os ? ` · ${p.os}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={p.exitNode ? "secondary" : "default"}
                  disabled={busy || !p.online || p.exitNode}
                  onClick={() =>
                    onSetExit(p.ips[0] || p.dnsName || p.hostname)
                  }
                >
                  {p.exitNode ? "当前出口" : "设为出口"}
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>本机共享为出口节点</CardTitle>
          <CardDescription>
            允许组网内其它设备通过本机网络访问互联网（开启后需在系统开启 IP 转发并在管理后台批准）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <SettingRow
            label="将本机设为出口节点"
            description="对应 advertise-exit-node；关闭后其它设备将无法继续经由本机出网"
            checked={!!status?.prefs.advertiseExitNode}
            disabled={busy}
            onChange={onAdvertise}
          />

          {status?.prefs.advertiseExitNode && forwardHint ? (
            <div
              className={
                forwardHint.ok
                  ? "rounded-md border border-success/35 bg-success-subtle px-3 py-2 text-xs text-success"
                  : "rounded-md border border-warning/40 bg-warning-subtle px-3 py-2 text-xs text-warning"
              }
            >
              <p className="font-medium text-foreground">{forwardHint.detail}</p>
              {forwardHint.steps.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                  {forwardHint.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
