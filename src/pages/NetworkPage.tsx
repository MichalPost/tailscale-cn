import { useEffect, useState } from "react";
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

  useEffect(() => {
    setRoutes((prefs?.advertiseRoutes || []).join(", "));
  }, [prefs?.advertiseRoutes]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">网络</h1>
        <p className="text-sm text-muted-foreground">
          DNS、子网路由与入站防护（写入真实 prefs）
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">路由与 DNS</CardTitle>
          <CardDescription>对应 tailscale set 常用网络标志</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="使用 Tailscale DNS"
            desc="accept-dns / CorpDNS"
            checked={!!prefs?.corpDns}
            disabled={busy}
            onChange={(v) => onPref("accept-dns", v)}
          />
          <Row
            label="接受子网路由"
            desc="accept-routes / RouteAll"
            checked={!!prefs?.routeAll}
            disabled={busy}
            onChange={(v) => onPref("accept-routes", v)}
          />
          <Row
            label="Shields Up（拒绝非 Tailscale 入站）"
            desc="shields-up"
            checked={!!prefs?.shieldsUp}
            disabled={busy}
            onChange={(v) => onPref("shields-up", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机宣告路由</CardTitle>
          <CardDescription>
            逗号分隔 CIDR，例如 192.168.1.0/24；清空保存即停止宣告
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <textarea
            className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            value={routes}
            onChange={(e) => setRoutes(e.target.value)}
            placeholder="10.0.0.0/8,192.168.0.0/24"
          />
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
