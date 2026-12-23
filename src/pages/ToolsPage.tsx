import { useEffect, useState } from "react";
import {
  Activity,
  Bug,
  ExternalLink,
  Gauge,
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
import type { PageId } from "@/lib/pages";
import {
  tsApi,
  type DoctorReportView,
  type LockGuide,
  type StatusView,
} from "@/lib/tailscale";
import { DerpLatencyCard } from "@/pages/tools/DerpLatencyCard";
import {
  NetworkDoctorCard,
  TailnetLockCard,
} from "@/pages/tools/DoctorAndLockCards";

export function ToolsPage({
  status,
  busy,
  derpNames = {},
  onEnsureKernel,
  onNavigate,
  onPref,
  onStringPref,
}: {
  status: StatusView | null;
  busy: boolean;
  derpNames?: Record<string, string>;
  onEnsureKernel?: () => void;
  onNavigate?: (page: PageId) => void;
  onPref: (flag: string, value: boolean) => void;
  onStringPref: (flag: string, value: string) => void;
}) {
  const [doctorBusyKey, setDoctorBusyKey] = useState<string | null>(null);
  const [diagBusyKey, setDiagBusyKey] = useState<string | null>(null);
  const [lockBusyKey, setLockBusyKey] = useState<string | null>(null);
  const [doctor, setDoctor] = useState<DoctorReportView | null>(null);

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
    if (!relayDirty) setRelayPort(status?.prefs.relayServerPort || "");
  }, [relayDirty, status?.prefs.relayServerPort]);

  useEffect(() => {
    if (!probeTarget && status?.peers.length) {
      const online = status.peers.find((p) => p.online);
      if (online) setProbeTarget(online.ips[0] || online.hostname);
    }
  }, [probeTarget, status?.peers]);

  const runDoctor = async () => {
    setDoctorBusyKey("doctor");
    try {
      const rep = await tsApi.doctorRun();
      setDoctor(rep);
      toast.success(`体检完成：健康评分 ${rep.score} / 100`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDoctorBusyKey(null);
    }
  };

  const handleDoctorFix = async (fixAction: string) => {
    setDoctorBusyKey(`fix:${fixAction}`);
    try {
      if (fixAction === "ensure-kernel" || fixAction === "ensure_kernel") {
        if (onEnsureKernel) {
          onEnsureKernel();
        } else {
          await tsApi.ensureKernel();
        }
      } else if (
        fixAction === "enable-ip-forward" ||
        fixAction === "enable_ip_forward"
      ) {
        await tsApi.enableIpForward();
        toast.success("已开启 Windows IP 转发");
      } else if (
        fixAction === "ensure-webclient" ||
        fixAction === "ensure_webclient"
      ) {
        await tsApi.ensureWebclient();
        toast.success("已修复并启动 Windows WebClient 服务");
      } else if (fixAction === "fix-clash-bypass") {
        const msg = await tsApi.fixClashBypass();
        toast.success(msg);
      } else if (fixAction === "connect") {
        const msg = await tsApi.setRunning(true);
        toast.success(msg);
      } else if (fixAction === "login") {
        onNavigate?.("account");
        return;
      }
      setDoctor(await tsApi.doctorRun());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDoctorBusyKey(null);
    }
  };

  const runDiag = async (
    key: string,
    title: string,
    fn: () => Promise<string>,
    onSuccess?: (res: string) => void,
    setBusy: (val: string | null) => void = setDiagBusyKey,
  ) => {
    setBusy(key);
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
      setBusy(null);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="网络体检医生与高级安全工具"
        badge={<Badge variant="info">9 维度系统诊断 + Tailnet Lock 签名台</Badge>}
        description="一键扫描 Windows 服务、Wintun 驱动、UDP 41641 防火墙、Clash/Mihomo Fake-IP TUN 代理冲突与全球 DERP 中继延迟。"
      />

      <NetworkDoctorCard
        doctor={doctor}
        runningKey={doctorBusyKey}
        onRunDoctor={() => void runDoctor()}
        onFixAction={(a) => void handleDoctorFix(a)}
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="size-4 text-primary" />
              <CardTitle>NAT 打洞与全球 DERP 中继城市测速</CardTitle>
            </div>
            <Button
              size="sm"
              variant="outline"
              loading={diagBusyKey === "netcheck"}
              disabled={diagBusyKey !== null}
              onClick={() =>
                void runDiag(
                  "netcheck",
                  "tailscale netcheck",
                  () => tsApi.netcheck(),
                  (out: string) => setNetcheckRaw(out),
                )
              }
            >
              <Activity />
              运行 Netcheck 测速
            </Button>
          </div>
          <CardDescription>
            探测本机 UDP 出栈、IPv4/IPv6 双栈公网映射以及到全球 DERP 中继枢纽的往返延迟。
          </CardDescription>
        </CardHeader>
        {netcheckRaw ? (
          <CardContent>
            <DerpLatencyCard raw={netcheckRaw} derpNames={derpNames} />
          </CardContent>
        ) : null}
      </Card>

      <div className="grid gap-4 @md/page:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>节点连通探测 (Ping & Whois)</CardTitle>
            <CardDescription>
              输入对端组网 IP (100.x) 或设备名，核验直连打洞或身份归属。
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
                size="xs"
                loading={diagBusyKey === "ping"}
                disabled={diagBusyKey !== null || !probeTarget.trim()}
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
                size="xs"
                variant="outline"
                loading={diagBusyKey === "whois"}
                disabled={diagBusyKey !== null || !probeTarget.trim()}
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
              通过内置 100.100.100.100 解析器测试域名分流，或查看本机全部双栈组网地址。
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
                size="xs"
                loading={diagBusyKey === "dns"}
                disabled={diagBusyKey !== null || !dnsTarget.trim()}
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
                size="xs"
                variant="outline"
                loading={diagBusyKey === "ips"}
                disabled={diagBusyKey !== null}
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

      <TailnetLockCard
        lockGuide={lockGuide}
        runningKey={lockBusyKey}
        onRefresh={async () => {
          setLockBusyKey("lock");
          try {
            const g = await tsApi.lockGuide();
            setLockGuide(g);
            setConsoleTitle("tailscale lock status");
            setConsoleBody(g.rawStatus);
            setConsoleErr(false);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          } finally {
            setLockBusyKey(null);
          }
        }}
        onLockOp={async (action, arg) => {
          await runDiag(
            `lock-${action}`,
            `tailscale lock ${action}`,
            () => tsApi.lockAction(action, arg),
            () => {
              void tsApi.lockGuide().then(setLockGuide).catch(() => {});
            },
            setLockBusyKey,
          );
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle>高级转发角色与诊断快照</CardTitle>
          <CardDescription>
            管理节点中继 (Peer Relay)、应用连接器 (App Connector) 与内核运行指标快照。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5">
          <SettingRow
            label="将本机宣告为应用连接器 (App Connector)"
            description="按域名代理 SaaS 应用流量（需同步在云端策略配置连接器域名集）。"
            checked={Boolean(status?.prefs.advertiseConnector)}
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("advertise-connector", v)}
          />

          <div className="space-y-1.5">
            <Label htmlFor="relay-port" className="text-xs">
              节点中继服务 UDP 端口 (Peer Relay Server Port，留空关闭)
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
              size="xs"
              variant="outline"
              loading={diagBusyKey === "appc"}
              disabled={diagBusyKey !== null}
              onClick={() =>
                void runDiag("appc", "应用连接器已下发路由", () => tsApi.appcRoutes())
              }
            >
              查看应用连接器路由
            </Button>
            <Button
              size="xs"
              variant="outline"
              loading={diagBusyKey === "metrics"}
              disabled={diagBusyKey !== null}
              onClick={() =>
                void runDiag("metrics", "tailscale metrics", () => tsApi.metricsPrint())
              }
            >
              导出内核运行指标
            </Button>
            <Button
              size="xs"
              variant="outline"
              loading={diagBusyKey === "bugreport"}
              disabled={diagBusyKey !== null}
              onClick={() =>
                void runDiag("bugreport", "tailscale bugreport 诊断标识", () =>
                  tsApi.bugreport(),
                )
              }
            >
              <Bug />
              生成 Bugreport 诊断码
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={async () => {
                try {
                  await safeOpenUrl(await tsApi.webclientUrl());
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <ExternalLink />
              打开 5252 网页端
            </Button>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
