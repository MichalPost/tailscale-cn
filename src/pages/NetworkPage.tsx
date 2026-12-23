import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Route, Search } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { parseAndValidateCidrs } from "@/lib/segmented";
import { tsApi, type IpForwardHint, type StatusView } from "@/lib/tailscale";

const ROUTE_PRESETS = [
  { label: "家庭常见网段", cidr: "192.168.1.0/24" },
  { label: "家庭备选网段", cidr: "192.168.0.0/24" },
  { label: "办公内网 A 类", cidr: "10.0.0.0/8" },
  { label: "办公内网 B 类", cidr: "172.16.0.0/12" },
];

export function NetworkPage({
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
  const prefs = status?.prefs;
  const serverRoutes = (prefs?.advertiseRoutes || []).join(", ");

  const [routes, setRoutes] = useState(serverRoutes);
  const [routesDirty, setRoutesDirty] = useState(false);

  const [hint, setHint] = useState<IpForwardHint | null>(null);
  const [checkingHint, setCheckingHint] = useState(false);

  const [appcOut, setAppcOut] = useState("");
  const [appcLoading, setAppcLoading] = useState(false);

  const [dnsName, setDnsName] = useState("");
  const [dnsDirty, setDnsDirty] = useState(false);
  const [dnsLoading, setDnsLoading] = useState(false);
  const [dnsOut, setDnsOut] = useState("");
  const [dnsErr, setDnsErr] = useState(false);

  // 仅在用户未处于编辑脏状态时同步后端路由，彻底修复 10 秒轮询清空用户草稿的严重 Bug！
  useEffect(() => {
    if (!routesDirty) {
      setRoutes(serverRoutes);
    }
  }, [serverRoutes, routesDirty]);

  useEffect(() => {
    void tsApi
      .ipForwardHint()
      .then(setHint)
      .catch(() => setHint(null));
  }, []);

  useEffect(() => {
    if (dnsDirty) return;
    if (status?.magicDnsSuffix && status.selfHost) {
      setDnsName(`${status.selfHost}.${status.magicDnsSuffix}`);
    } else if (status?.selfDns) {
      setDnsName(status.selfDns);
    }
  }, [status?.magicDnsSuffix, status?.selfHost, status?.selfDns, dnsDirty]);

  const { cidrs, invalid } = parseAndValidateCidrs(routes);

  const handleSaveRoutes = () => {
    if (invalid.length > 0) {
      toast.error(`存在格式无效的 CIDR 网段：${invalid.join(", ")}`);
      return;
    }
    onStringPref("advertise-routes", cidrs.join(","));
    setRoutes(cidrs.join(", "));
    setRoutesDirty(false);
  };

  const handleCheckForward = async () => {
    setCheckingHint(true);
    try {
      setHint(await tsApi.ipForwardHint());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCheckingHint(false);
    }
  };

  const handleDnsTest = async () => {
    const target = dnsName.trim();
    if (!target) return;
    setDnsLoading(true);
    setDnsErr(false);
    try {
      setDnsOut(await tsApi.dnsQuery(target));
    } catch (e) {
      setDnsErr(true);
      setDnsOut(e instanceof Error ? e.message : String(e));
    } finally {
      setDnsLoading(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="网络"
        description="管理组网 DNS、子网路由宣告、入站连接防护（Shields Up）、应用连接器及 MagicDNS 域名解析诊断"
      />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>网络与防护开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <SettingRow
            label="使用组网 DNS (MagicDNS)"
            description={
              status?.magicDnsSuffix
                ? `自动解析组网域名（*.${status.magicDnsSuffix}）及云端下发的全局 DNS`
                : "启用后可直接通过设备名访问组网节点"
            }
            checked={!!prefs?.corpDns}
            disabled={busy}
            onChange={(v) => onPref("accept-dns", v)}
          />
          <SettingRow
            label="接受子网路由"
            description="访问组网内其它子网路由器宣告的内网网段（对应 accept-routes）"
            checked={!!prefs?.routeAll}
            disabled={busy}
            onChange={(v) => onPref("accept-routes", v)}
          />
          <SettingRow
            label="阻止传入连接 (Shields Up)"
            description="开启后拒绝所有来自组网其它节点主动发起的入站连接，仅允许本机主动出站访问"
            badge={
              prefs?.shieldsUp ? (
                <Badge variant="warning">入站已封锁</Badge>
              ) : undefined
            }
            checked={!!prefs?.shieldsUp}
            disabled={busy}
            onChange={(v) => onPref("shields-up", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>子网路由宣告</CardTitle>
              <CardDescription>
                将本机所在局域网的 CIDR 网段共享给组网访问；保存后需在网页控制台或「云端管理」批准生效
              </CardDescription>
            </div>
            {routesDirty ? <Badge variant="warning">未保存修改</Badge> : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {ROUTE_PRESETS.map((p) => (
              <Button
                key={p.cidr}
                type="button"
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const next = cidrs.includes(p.cidr)
                    ? cidrs
                    : [...cidrs, p.cidr];
                  setRoutes([...next, ...invalid].join(", "));
                  setRoutesDirty(true);
                }}
              >
                + {p.label} ({p.cidr})
              </Button>
            ))}
          </div>

          <Textarea
            className="min-h-20 font-mono text-xs"
            value={routes}
            onChange={(e) => {
              setRoutes(e.target.value);
              setRoutesDirty(true);
            }}
            placeholder="例如：192.168.1.0/24, 10.0.0.0/8（留空并保存可清除宣告）"
            aria-invalid={invalid.length > 0}
          />

          {invalid.length > 0 ? (
            <p className="text-xs text-destructive">
              以下 CIDR 格式不合法（请使用 IP/掩码位数，如 192.168.1.0/24）：
              <span className="ml-1 font-mono font-semibold">
                {invalid.join(", ")}
              </span>
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || invalid.length > 0}
              onClick={handleSaveRoutes}
            >
              <Route />
              保存子网路由
            </Button>
            {routesDirty ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setRoutes(serverRoutes);
                  setRoutesDirty(false);
                }}
              >
                放弃修改
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={checkingHint}
              onClick={() => void handleCheckForward()}
            >
              {!checkingHint ? <RefreshCw /> : null}
              检测系统 IP 转发
            </Button>
          </div>

          {hint ? (
            <div
              className={
                hint.ok
                  ? "rounded-md border border-success/35 bg-success-subtle px-3 py-2 text-xs"
                  : "rounded-md border border-warning/40 bg-warning-subtle px-3 py-2 text-xs"
              }
            >
              <p className="flex items-center gap-1.5 font-medium text-foreground">
                {hint.ok ? <CheckCircle2 className="size-3.5 text-success" /> : null}
                {hint.detail}
              </p>
              {hint.steps.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                  {hint.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>应用连接器 (App Connector)</CardTitle>
          <CardDescription>
            将本机宣告为域名级分流连接器；目标域名清单在云端访问控制策略（ACL）中统一下发
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <SettingRow
            label="宣告本机为应用连接器"
            description="对应 advertise-connector；开启后需在访问控制策略中配置连接器关联标签"
            checked={!!prefs?.advertiseConnector}
            disabled={busy}
            onChange={(v) => onPref("advertise-connector", v)}
          />
          <div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={appcLoading}
              onClick={() => {
                setAppcLoading(true);
                void tsApi
                  .appcRoutes()
                  .then(setAppcOut)
                  .catch((e) => toast.error(String(e)))
                  .finally(() => setAppcLoading(false));
              }}
            >
              查看已下发的连接器域名路由
            </Button>
          </div>
          {appcOut ? (
            <ConsoleOutput
              title="应用连接器路由表 (appc-routes)"
              value={appcOut}
              onClear={() => setAppcOut("")}
              maxHeightClass="max-h-48"
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>MagicDNS 域名解析测试</CardTitle>
          <CardDescription>
            验证组网设备域名解析、身份归属与端到端连通性（支持回车直接测试）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void handleDnsTest();
            }}
          >
            <Input
              className="max-w-sm font-mono"
              value={dnsName}
              onChange={(e) => {
                setDnsName(e.target.value);
                setDnsDirty(true);
              }}
              placeholder={
                status?.magicDnsSuffix
                  ? `设备名.${status.magicDnsSuffix}`
                  : "设备名.tailxxxx.ts.net"
              }
            />
            <Button
              type="submit"
              size="sm"
              loading={dnsLoading}
              disabled={!dnsName.trim()}
            >
              {!dnsLoading ? <Search /> : null}
              解析测试
            </Button>
          </form>

          {dnsOut ? (
            <ConsoleOutput
              title={dnsErr ? "MagicDNS 解析失败" : "MagicDNS 解析与探测结果"}
              value={dnsOut}
              isError={dnsErr}
              onClear={() => setDnsOut("")}
              maxHeightClass="max-h-52"
            />
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
