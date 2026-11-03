import { useEffect, useState } from "react";
import { toast } from "sonner";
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
import { Switch } from "@/components/ui/switch";
import { tsApi, type IpForwardHint, type StatusView } from "@/lib/tailscale";

const ROUTE_PRESETS = [
  { label: "家用常见", cidr: "192.168.1.0/24" },
  { label: "家用备选", cidr: "192.168.0.0/24" },
  { label: "公司常见", cidr: "10.0.0.0/8" },
  { label: "中型局域网", cidr: "172.16.0.0/12" },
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
  const [routes, setRoutes] = useState("");
  const [hint, setHint] = useState<IpForwardHint | null>(null);
  const [dnsName, setDnsName] = useState("");
  const [dnsOut, setDnsOut] = useState("");

  useEffect(() => {
    setRoutes((prefs?.advertiseRoutes || []).join(", "));
  }, [prefs?.advertiseRoutes]);

  useEffect(() => {
    void tsApi.ipForwardHint().then(setHint).catch(() => setHint(null));
  }, []);

  useEffect(() => {
    if (status?.magicDnsSuffix && status.selfHost) {
      setDnsName(`${status.selfHost}.${status.magicDnsSuffix}`);
    } else if (status?.selfDns) {
      setDnsName(status.selfDns);
    }
  }, [status?.magicDnsSuffix, status?.selfHost, status?.selfDns]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">网络</h1>
        <p className="text-sm text-muted-foreground">
          DNS、子网路由器、应用连接器，以及域名解析测试
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">常用开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="使用组网 DNS"
            desc="解析 *.尾巴域名（MagicDNS）"
            checked={!!prefs?.corpDns}
            disabled={busy}
            onChange={(v) => onPref("accept-dns", v)}
          />
          <Row
            label="接受子网路由"
            desc="访问别人分享出来的局域网网段"
            checked={!!prefs?.routeAll}
            disabled={busy}
            onChange={(v) => onPref("accept-routes", v)}
          />
          <Row
            label="允许外来连接"
            desc="关闭后开启增强防护，拒绝组网入站"
            checked={!prefs?.shieldsUp}
            disabled={busy}
            onChange={(v) => onPref("shields-up", !v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">子网路由器向导</CardTitle>
          <CardDescription>
            把本机局域网网段分享给组网内其他设备。保存后还须在管理后台批准路由。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
            <li>确认本机已连上要分享的局域网</li>
            <li>填写 CIDR（可点下方预设）</li>
            <li>检查 IP 转发提示</li>
            <li>保存后到网页后台批准「子网路由」</li>
          </ol>
          <div className="flex flex-wrap gap-1.5">
            {ROUTE_PRESETS.map((p) => (
              <Button
                key={p.cidr}
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const cur = routes
                    .split(/[,\n]/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (!cur.includes(p.cidr)) cur.push(p.cidr);
                  setRoutes(cur.join(", "));
                }}
              >
                {p.label} · {p.cidr}
              </Button>
            ))}
          </div>
          <textarea
            className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            value={routes}
            onChange={(e) => setRoutes(e.target.value)}
            placeholder="10.0.0.0/8,192.168.0.0/24"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                onStringPref(
                  "advertise-routes",
                  routes
                    .split(/[,\n]/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .join(","),
                )
              }
            >
              保存宣告路由
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void tsApi
                  .ipForwardHint()
                  .then(setHint)
                  .catch((e) => toast.error(String(e)))
              }
            >
              重新检测 IP 转发
            </Button>
          </div>
          {hint ? (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                hint.ok
                  ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200"
                  : "border-amber-500/30 bg-amber-500/5 text-amber-900 dark:text-amber-100"
              }`}
            >
              <p className="font-medium">{hint.detail}</p>
              {hint.steps.length ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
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
          <CardTitle className="text-sm">应用连接器（本机）</CardTitle>
          <CardDescription>
            开启后本机可作为 App Connector。要分流的域名列表在云端访问策略 /
            管理后台配置，不在本机逐条填写。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Row
            label="宣告为本机连接器"
            desc="对应 advertise-connector；域名与审批在策略侧"
            checked={!!prefs?.advertiseConnector}
            disabled={busy}
            onChange={(v) => onPref("advertise-connector", v)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void tsApi
                  .appcRoutes()
                  .then((t) => toast.message(t.slice(0, 500)))
                  .catch((e) => toast.error(String(e)))
              }
            >
              查看已学到的连接器路由
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            域名列表由管理后台 / 访问策略下发；本按钮调用开源 CLI 的 appc-routes。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">MagicDNS 解析测试</CardTitle>
          <CardDescription>
            用组网名字测解析与连通（等同 ping 尾巴域名）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-sm font-mono"
              value={dnsName}
              onChange={(e) => setDnsName(e.target.value)}
              placeholder="设备名.尾巴域名"
            />
            <Button
              type="button"
              size="sm"
              disabled={busy || !dnsName.trim()}
              onClick={() =>
                void tsApi
                  .dnsQuery(dnsName.trim())
                  .then(setDnsOut)
                  .catch((e) => setDnsOut(String(e)))
              }
            >
              测试
            </Button>
          </div>
          {dnsOut ? (
            <pre className="max-h-48 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
              {dnsOut}
            </pre>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function Row({
  label,
  desc,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
      <div>
        <Label className="text-sm">{label}</Label>
        <p className="text-[11px] text-muted-foreground">{desc}</p>
      </div>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}
