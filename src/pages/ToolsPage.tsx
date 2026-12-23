import { useEffect, useState } from "react";
import {
  Activity,
  Bug,
  ExternalLink,
  Gauge,
  Lock,
  Network,
  Radio,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeOpenUrl } from "@/lib/desktop";
import { tsApi, type LockGuide, type StatusView } from "@/lib/tailscale";
import { DerpLatencyCard } from "@/pages/tools/DerpLatencyCard";

export function ToolsPage({
  status,
  busy,
  onPref,
  onStringPref,
}: {
  status: StatusView | null;
  busy: boolean;
  onPref: (flag: string, value: boolean) => void;
  onStringPref: (flag: string, value: string) => void;
}) {
  const [runningKey, setRunningKey] = useState<string | null>(null);

  const [netcheckRaw, setNetcheckRaw] = useState("");
  const [probeTarget, setProbeTarget] = useState("");
  const [dnsTarget, setDnsTarget] = useState("");
  const [relayPort, setRelayPort] = useState("");
  const [relayDirty, setRelayDirty] = useState(false);

  const [lockGuide, setLockGuide] = useState<LockGuide | null>(null);
  const [consoleTitle, setConsoleTitle] = useState("诊断输出");
  const [consoleBody, setConsoleBody] = useState("");
  const [consoleErr, setConsoleErr] = useState(false);

  useEffect(() => {
    if (!relayDirty) {
      setRelayPort(status?.prefs.relayServerPort || "");
    }
  }, [relayDirty, status?.prefs.relayServerPort]);

  useEffect(() => {
    if (!probeTarget && status?.peers.length) {
      const online = status.peers.find((p) => p.online);
      if (online) setProbeTarget(online.ips[0] || online.hostname);
    }
  }, [probeTarget, status?.peers]);

  const runDiag = async (
    key: string,
    title: string,
    fn: () => Promise<string>,
    onSuccess?: (res: string) => void,
  ) => {
    setRunningKey(key);
    try {
      const out = await fn();
      setConsoleTitle(title);
      setConsoleBody(out);
      setConsoleErr(false);
      onSuccess?.(out);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setConsoleTitle(`${title}（执行异常）`);
      setConsoleBody(msg);
      setConsoleErr(true);
      toast.error(msg.slice(0, 160));
    } finally {
      setRunningKey(null);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="网络诊断与高级工具"
        badge={<Badge variant="neutral">零侵入只读探测 + 高级中继</Badge>}
        description="检测 NAT 打洞能力、各区域 DERP 中继延迟、节点点对点 Ping、身份反查 (Whois)、Tailnet Lock 密钥信任链与节点中继服务。"
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="size-4 text-primary" />
              <CardTitle>NAT 打洞与全球 DERP 中继测速</CardTitle>
            </div>
            <Button
              type="button"
              size="sm"
              loading={runningKey === "netcheck"}
              disabled={runningKey !== null}
              onClick={() =>
                void runDiag(
                  "netcheck",
                  "tailscale netcheck",
                  () => tsApi.netcheck(),
                  (out) => setNetcheckRaw(out),
                )
              }
            >
              <Activity />
              运行 Netcheck 探测
            </Button>
          </div>
          <CardDescription>
            测试本机 UDP 出栈、IPv4/IPv6 双栈公网映射以及到所有 Tailscale DERP 中继节点的往返延迟。
          </CardDescription>
        </CardHeader>
        {netcheckRaw ? (
          <CardContent>
            <DerpLatencyCard raw={netcheckRaw} />
          </CardContent>
        ) : null}
      </Card>

      <div className="grid gap-4 @md/page:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>节点连通探测 (Ping & Whois)</CardTitle>
            <CardDescription>
              输入对端组网 IP (100.x) 或设备名，验证是否已成功建立 WireGuard 直连或查询归属人。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              className="font-mono text-xs"
              placeholder="例如 100.101.102.103 或 nas-home"
              value={probeTarget}
              onChange={(e) => setProbeTarget(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="xs"
                loading={runningKey === "ping"}
                disabled={runningKey !== null || !probeTarget.trim()}
                onClick={() =>
                  void runDiag(
                    "ping",
                    `tailscale ping ${probeTarget.trim()}`,
                    () => tsApi.ping(probeTarget.trim()),
                  )
                }
              >
                <Radio />
                探测直连 Ping
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                loading={runningKey === "whois"}
                disabled={runningKey !== null || !probeTarget.trim()}
                onClick={() =>
                  void runDiag(
                    "whois",
                    `tailscale whois ${probeTarget.trim()}`,
                    () => tsApi.whois(probeTarget.trim()),
                  )
                }
              >
                <Search />
                Whois 身份反查
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>组网 DNS 诊断与地址清单</CardTitle>
            <CardDescription>
              通过内置 100.100.100.100 解析器测试域名分流，或查看本机全部组网 IPv4 / IPv6 地址。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              className="font-mono text-xs"
              placeholder="输入待解析域名，例如 example.ts.net"
              value={dnsTarget}
              onChange={(e) => setDnsTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && dnsTarget.trim()) {
                  void runDiag(
                    "dns",
                    `tailscale dns query ${dnsTarget.trim()}`,
                    () => tsApi.dnsQuery(dnsTarget.trim()),
                  );
                }
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="xs"
                loading={runningKey === "dns"}
                disabled={runningKey !== null || !dnsTarget.trim()}
                onClick={() =>
                  void runDiag(
                    "dns",
                    `tailscale dns query ${dnsTarget.trim()}`,
                    () => tsApi.dnsQuery(dnsTarget.trim()),
                  )
                }
              >
                解析域名
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                loading={runningKey === "ips"}
                disabled={runningKey !== null}
                onClick={() =>
                  void runDiag("ips", "本机组网 IP 地址", () => tsApi.ipAddrs())
                }
              >
                <Network />
                查看本机组网 IP
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConsoleOutput
        title={consoleTitle}
        value={consoleBody}
        isError={consoleErr}
        onClear={() => setConsoleBody("")}
      />

      <Card>
        <CardHeader>
          <CardTitle>高级角色与安全审计</CardTitle>
          <CardDescription>
            配置节点中继 (Peer Relay)、应用连接器 (App Connector)、Tailnet Lock 节点签名校验及故障诊断快照。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5">
          <SettingRow
            label="将本机宣告为应用连接器 (App Connector)"
            description="用于按域名代理 SaaS 应用流量（开启后仍需在云端策略 autoApprovers / appConnector 中指定域名集）。"
            checked={Boolean(status?.prefs.advertiseConnector)}
            disabled={busy || !status}
            onChange={(v) => onPref("advertise-connector", v)}
          />

          <div className="space-y-1.5">
            <Label htmlFor="relay-port" className="text-xs">
              节点中继服务 UDP 端口 (Peer Relay Server Port，留空表示关闭)
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="relay-port"
                className="max-w-xs font-mono text-xs"
                placeholder="例如 40000"
                value={relayPort}
                onChange={(e) => {
                  setRelayPort(e.target.value);
                  setRelayDirty(true);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant={relayDirty ? "default" : "outline"}
                disabled={busy || !relayDirty}
                onClick={() => {
                  onStringPref("relay-server-port", relayPort.trim());
                  setRelayDirty(false);
                }}
              >
                保存中继端口
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
            <Button
              type="button"
              size="xs"
              variant="outline"
              loading={runningKey === "lock"}
              disabled={runningKey !== null}
              onClick={async () => {
                setRunningKey("lock");
                try {
                  const g = await tsApi.lockGuide();
                  setLockGuide(g);
                  setConsoleTitle("tailscale lock status");
                  setConsoleBody(g.rawStatus);
                  setConsoleErr(false);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                } finally {
                  setRunningKey(null);
                }
              }}
            >
              <Lock />
              检查网络密钥锁 (Tailnet Lock)
            </Button>

            <Button
              type="button"
              size="xs"
              variant="outline"
              loading={runningKey === "appc"}
              disabled={runningKey !== null}
              onClick={() =>
                void runDiag(
                  "appc",
                  "应用连接器已下发路由",
                  () => tsApi.appcRoutes(),
                )
              }
            >
              查看应用连接器路由
            </Button>

            <Button
              type="button"
              size="xs"
              variant="outline"
              loading={runningKey === "metrics"}
              disabled={runningKey !== null}
              onClick={() =>
                void runDiag(
                  "metrics",
                  "tailscale metrics",
                  () => tsApi.metricsPrint(),
                )
              }
            >
              导出内核运行指标
            </Button>

            <Button
              type="button"
              size="xs"
              variant="outline"
              loading={runningKey === "bugreport"}
              disabled={runningKey !== null}
              onClick={() =>
                void runDiag(
                  "bugreport",
                  "tailscale bugreport 诊断标识",
                  () => tsApi.bugreport(),
                )
              }
            >
              <Bug />
              生成 Bugreport 诊断码
            </Button>

            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={async () => {
                try {
                  const url = await tsApi.webclientUrl();
                  await safeOpenUrl(url);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <ExternalLink />
              打开 5252 网页管理端
            </Button>
          </div>

          {lockGuide ? (
            <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
              <div className="mb-1.5 flex items-center gap-2 font-medium text-foreground">
                <span>网络密钥锁状态判断：</span>
                <Badge variant={lockGuide.enabledGuess ? "success" : "neutral"}>
                  {lockGuide.enabledGuess ? "已开启密钥签名锁定" : "未开启"}
                </Badge>
              </div>
              <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                {lockGuide.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
