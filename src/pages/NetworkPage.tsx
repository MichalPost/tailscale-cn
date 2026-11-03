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
}: {
  status: StatusView | null;
  busy: boolean;
  onPref: (flag: string, value: boolean) => void;
}) {
  const prefs = status?.prefs;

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
          <CardDescription>只读展示；修改需在对端 advertise</CardDescription>
        </CardHeader>
        <CardContent>
          {(prefs?.advertiseRoutes || []).length ? (
            <ul className="space-y-1 font-mono text-xs">
              {prefs!.advertiseRoutes.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">当前未宣告子网路由</p>
          )}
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
