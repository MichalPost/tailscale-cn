import { useEffect, useState } from "react";
import { Check, Copy, Server, ShieldAlert, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InlineCode } from "@/components/ui/code";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NetcheckReportView, StatusView } from "@/lib/tailscale";
import { useCopyFeedback } from "@/lib/useCopyFeedback";

const FIREWALL_PS_CMD =
  'New-NetFirewallRule -DisplayName "TailCN WireGuard Direct UDP 41641" -Direction Inbound -Protocol UDP -LocalPort 41641 -Action Allow';

export function SymmetricNatEscapeCard({
  status,
  netcheck,
  busy,
  blockedCount,
  onStringPref,
  onNavigateTools,
}: {
  status: StatusView | null;
  netcheck: NetcheckReportView | null;
  busy: boolean;
  blockedCount: number;
  onStringPref: (flag: string, value: string) => void;
  onNavigateTools?: () => void;
}) {
  const [relayPort, setRelayPort] = useState(
    status?.prefs.relayServerPort || "40000",
  );
  const [staticEps, setStaticEps] = useState(
    status?.prefs.relayServerStaticEndpoints || "",
  );
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"fw">();

  useEffect(() => {
    if (status?.prefs.relayServerPort) {
      setRelayPort(status.prefs.relayServerPort);
    }
    if (status?.prefs.relayServerStaticEndpoints !== undefined) {
      setStaticEps(status.prefs.relayServerStaticEndpoints);
    }
  }, [
    status?.prefs.relayServerPort,
    status?.prefs.relayServerStaticEndpoints,
  ]);

  const isHardNat =
    netcheck?.natKind === "hard-symmetric" ||
    netcheck?.natKind === "udp-blocked" ||
    blockedCount > 0;

  return (
    <Card
      elevated
      accent={isHardNat ? "warning" : "info"}
    >
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>双端对称型 Hard NAT 破局与节点中继加速器</CardTitle>
              {isHardNat ? (
                <Badge variant="warning">
                  <ShieldAlert />
                  检测到打洞受阻场景
                </Badge>
              ) : (
                <Badge variant="info">进阶直连优化</Badge>
              )}
            </div>
            <CardDescription>
              当移动蜂窝网络、政企防火墙或双端对称型 NAT 导致常规 UDP 打洞无法直连时，可通过以下两套原生方案彻底告别跨洋高延迟公共 DERP 中继
            </CardDescription>
          </div>
          {onNavigateTools ? (
            <Button size="xs" variant="outline" onClick={onNavigateTools}>
              <Wrench />
              打开网络体检医生
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {netcheck && netcheck.directBlockers.length > 0 ? (
          <div className="rounded-lg border border-warning/40 bg-warning-subtle/60 p-3 text-xs text-warning-subtle-foreground">
            <div className="mb-1 font-semibold">
              本机深度 NAT 体检发现以下阻碍直连因素：
            </div>
            <ul className="list-disc space-y-1 pl-4 leading-relaxed">
              {netcheck.directBlockers.map((b, i) => (
                <li key={`${i}-${b.slice(0, 16)}`} className="break-words">
                  {b}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-3 @3xl/page:grid-cols-2">
          {/* 方案 A：节点中继 (Peer Relay) */}
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Server className="size-3.5 shrink-0 text-info" />
                方案 A：开启节点中继 (Peer Relay) 专线加速
              </span>
              <Badge variant="info">Tailscale v1.106 原生</Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              若本机（或组网内某台国内云服务器/公网光猫主机）拥有公网 UDP 端口，配置监听端口后即可充当零信任加密节点中继，为双端对称 NAT 设备提供低至 5–20ms 的国内直通转发。
            </p>

            <div className="grid gap-2 @xl/page:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="direct-relay-port">节点中继 UDP 端口</Label>
                <Input
                  id="direct-relay-port"
                  className="font-mono"
                  placeholder="例如 40000（留空关闭）"
                  value={relayPort}
                  onChange={(e) => setRelayPort(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="direct-relay-eps">静态公网端点（可选）</Label>
                <Input
                  id="direct-relay-eps"
                  className="font-mono"
                  placeholder="203.0.113.8:40000"
                  value={staticEps}
                  onChange={(e) => setStaticEps(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Button
                size="xs"
                disabled={busy || !status}
                onClick={() => {
                  onStringPref("relay-server-port", relayPort.trim());
                  if (
                    staticEps.trim() !==
                    (status?.prefs.relayServerStaticEndpoints || "")
                  ) {
                    onStringPref(
                      "relay-server-static-endpoints",
                      staticEps.trim(),
                    );
                  }
                }}
              >
                应用本机节点中继配置
              </Button>
              {status?.prefs.relayServerPort ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setRelayPort("");
                    onStringPref("relay-server-port", "");
                  }}
                >
                  停用节点中继端口
                </Button>
              ) : null}
            </div>
          </div>

          {/* 方案 B：IPv6 双栈与 UDP 41641 端口放行 */}
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/25 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                方案 B：启用运营商 IPv6 双栈 & 放行 UDP 41641
              </span>
              <Badge variant="success">零成本直连率 +60%</Badge>
            </div>
            <ul className="list-disc space-y-1.5 pl-4 leading-relaxed text-muted-foreground">
              <li>
                国内三大运营商家庭宽带与 5G 热点普遍已分配原生公网 IPv6；在光猫/路由器开启 IPv6 后，双端可直接通过 IPv6 绕过 IPv4 对称 NAT 建立直连。
              </li>
              <li>
                在路由器开启 <InlineCode>UPnP / NAT-PMP</InlineCode>，或将本机 WireGuard 监听端口 <InlineCode>UDP 41641</InlineCode> 加入 Windows 防火墙白名单：
              </li>
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground">
                {FIREWALL_PS_CMD}
              </span>
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  void copyWithFeedback(
                    FIREWALL_PS_CMD,
                    "fw",
                    "已复制 Windows 防火墙 UDP 41641 放行命令",
                  )
                }
              >
                {copiedKey === "fw" ? <Check /> : <Copy />}
                复制命令
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
