import { useMemo, useState } from "react";
import { Compass, ListFilter, MapPin, Sparkles, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { IpForwardBanner } from "@/components/console/IpForwardBanner";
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
  primaryPeerIp,
  resolveExitNodeDisplay,
  tsApi,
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
        description="选用组网内设备接管本机互联网出口流量，或将本机共享为出口网关（支持一键自动配置 Windows IP 转发）。"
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
              size="sm"
              variant="outline"
              disabled={busy || !currentRaw}
              onClick={() => onSetExit(null)}
            >
              <XCircle />
              清除出口
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || candidates.length === 0}
              onClick={() => onSetExit("auto:any")}
            >
              <Compass />
              自动选择最优出口
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={suggestLoading}
              onClick={() => void handleSuggest()}
            >
              {!suggestLoading ? <Sparkles /> : null}
              智能延迟推荐
            </Button>
            <Button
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
                  size="xs"
                  disabled={busy || suggestedPeer.exitNode}
                  onClick={() =>
                    onSetExit(
                      primaryPeerIp(suggestedPeer) ||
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
            description="使用远端出口节点上网时，仍允许直接访问本机所在局域网的打印机、NAS 与本地路由器"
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
          <CardTitle>可选出口节点 ({candidates.length})</CardTitle>
          <CardDescription>
            组网内已宣告出口能力且经管理后台批准的设备（与系统托盘菜单实时联动）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {candidates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs leading-relaxed text-muted-foreground">
              组网内暂无可用出口节点。可在另一台设备上开启下方「将本机设为出口节点」，并在「云端管理 → 设备治理」批准后使用。
            </div>
          ) : (
            candidates.map((p, idx) => {
              const loc =
                p.location && (p.location.country || p.location.city)
                  ? [p.location.country, p.location.city].filter(Boolean).join(" · ")
                  : "";
              return (
                <div
                  key={p.id || p.dnsName || idx}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {p.hostname || p.dnsName}
                      </span>
                      <Badge variant={p.online ? "success" : "neutral"}>
                        {p.online ? "在线" : "离线"}
                      </Badge>
                      <PathBadge kind={p.pathKind} />
                      {loc ? (
                        <Badge variant="info">
                          <MapPin />
                          {loc}
                        </Badge>
                      ) : null}
                      {p.exitNode ? (
                        <Badge variant="default">当前出口</Badge>
                      ) : null}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {p.ips.join(" · ") || "无 IP"}
                      {p.os ? ` · ${p.os}` : ""}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={p.exitNode ? "secondary" : "default"}
                    disabled={busy || !p.online || p.exitNode}
                    onClick={() =>
                      onSetExit(primaryPeerIp(p) || p.dnsName || p.hostname)
                    }
                  >
                    {p.exitNode ? "当前出口" : "设为出口"}
                  </Button>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>本机共享为出口节点</CardTitle>
          <CardDescription>
            允许组网内其它设备通过本机网络访问互联网；开启后如未启用 Windows IP 转发，可一键自动修复。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <SettingRow
            label="将本机设为出口节点"
            description="对应 advertise-exit-node；开启后需在「云端管理 → 设备治理」批准出口路由"
            checked={!!status?.prefs.advertiseExitNode}
            disabled={busy}
            onChange={onAdvertise}
          />
          <IpForwardBanner active={!!status?.prefs.advertiseExitNode} />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
