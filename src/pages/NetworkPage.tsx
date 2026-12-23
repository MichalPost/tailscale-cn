import { useEffect, useState } from "react";
import { Route, Search } from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { IpForwardBanner } from "@/components/console/IpForwardBanner";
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
import { tsApi, type StatusView } from "@/lib/tailscale";

const ROUTE_PRESETS = [
  { label: "家庭常见网段", cidr: "192.168.1.0/24" },
  { label: "家庭备选网段", cidr: "192.168.0.0/24" },
  { label: "光猫/旁路由网段", cidr: "192.168.31.0/24" },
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

  const [dnsName, setDnsName] = useState("");
  const [dnsDirty, setDnsDirty] = useState(false);
  const [dnsLoading, setDnsLoading] = useState(false);
  const [dnsOut, setDnsOut] = useState("");
  const [dnsErr, setDnsErr] = useState(false);

  useEffect(() => {
    if (!routesDirty) {
      setRoutes(serverRoutes);
    }
  }, [serverRoutes, routesDirty]);

  useEffect(() => {
    if (dnsDirty) return;
    if (status?.magicDnsSuffix && status.selfHost) {
      setDnsName(`${status.selfHost}.${status.magicDnsSuffix}`);
    } else if (status?.selfDns) {
      setDnsName(status.selfDns);
    }
  }, [status?.magicDnsSuffix, status?.selfHost, status?.selfDns, dnsDirty]);

  const { cidrs, invalid } = parseAndValidateCidrs(routes);
  const isLinuxGateway = prefs?.sshServerSupported === true;

  const handleSaveRoutes = () => {
    if (invalid.length > 0) {
      toast.error(`存在格式无效的 CIDR 网段：${invalid.join(", ")}`);
      return;
    }
    onStringPref("advertise-routes", cidrs.join(","));
    setRoutes(cidrs.join(", "));
    setRoutesDirty(false);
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
        title="网络与 DNS"
        description="管理组网 DNS (MagicDNS)、子网路由宣告、一键 Windows IP 转发持久化、入站连接防护（Shields Up）与域名解析测试。"
      />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>核心网络与安全防护策略</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <SettingRow
            label="使用组网 DNS (MagicDNS)"
            description={
              status?.magicDnsSuffix
                ? `自动解析组网域名（*.${status.magicDnsSuffix}）及云端下发的分流 DNS`
                : "启用后可直接通过主机名访问组网节点"
            }
            checked={!!prefs?.corpDns}
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("accept-dns", v)}
          />
          <SettingRow
            label="接受子网路由"
            description="访问组网内其它子网路由器宣告的内网 CIDR 网段（对应 accept-routes）"
            checked={!!prefs?.routeAll}
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("accept-routes", v)}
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
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("shields-up", v)}
          />
          <SettingRow
            label="状态包过滤防护 (Stateful Filtering)"
            description="作为子网路由器或出口节点时仅允许与已建连会话匹配的回包穿透，防止被转发内网反向探测本机组网"
            checked={!!prefs?.statefulFiltering}
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("stateful-filtering", v)}
          />
          {isLinuxGateway ? (
            <SettingRow
              label="子网路由源地址转换 (SNAT)"
              description="开启后转发至内网设备的流量将使用本机内网 IP 作为源地址，免去在局域网主路由添加静态回程路由"
              checked={prefs?.snatSubnetRoutes !== false}
              disabled={busy || !status}
              onChange={(v: boolean) => onPref("snat-subnet-routes", v)}
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>子网路由宣告 (Subnet Router)</CardTitle>
              <CardDescription>
                将本机所在局域网的 CIDR 网段共享给组网访问；保存后需开启下方系统 IP 转发并在「云端管理 → 设备治理」一键批准。
              </CardDescription>
            </div>
            {routesDirty ? <Badge variant="warning">未保存修改</Badge> : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <IpForwardBanner active={(prefs?.advertiseRoutes?.length ?? 0) > 0 || cidrs.length > 0} />

          <div className="flex flex-wrap gap-1.5">
            {ROUTE_PRESETS.map((p) => (
              <Button
                key={p.cidr}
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
              size="sm"
              disabled={busy || invalid.length > 0}
              onClick={handleSaveRoutes}
            >
              <Route />
              保存子网路由
            </Button>
            {routesDirty ? (
              <Button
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
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle>组网 DNS 域名解析测试</CardTitle>
          <CardDescription>
            通过本机内置 100.100.100.100 解析器测试域名分流与 MagicDNS 记录（支持回车立即查询）。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="max-w-sm font-mono text-xs"
              value={dnsName}
              onChange={(e) => {
                setDnsName(e.target.value);
                setDnsDirty(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && dnsName.trim()) {
                  e.preventDefault();
                  void handleDnsTest();
                }
              }}
              placeholder={
                status?.magicDnsSuffix
                  ? `设备名.${status.magicDnsSuffix}`
                  : "设备名.tailxxxx.ts.net"
              }
            />
            <Button
              size="sm"
              loading={dnsLoading}
              disabled={!dnsName.trim()}
              onClick={() => void handleDnsTest()}
            >
              {!dnsLoading ? <Search /> : null}
              解析测试
            </Button>
          </div>

          {dnsOut ? (
            <ConsoleOutput
              title={dnsErr ? "域名解析失败" : "组网 DNS 解析结果"}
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
