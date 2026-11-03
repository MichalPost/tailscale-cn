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

export function PrefsPage({
  status,
  busy,
  onPref,
}: {
  status: StatusView | null;
  busy: boolean;
  onPref: (flag: string, value: boolean) => void;
}) {
  const p = status?.prefs;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">偏好</h1>
        <p className="text-sm text-muted-foreground">
          SSH 与本机服务相关开关；状态来自 debug prefs
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">功能开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="启用 Tailscale SSH"
            desc="ssh / RunSSH"
            checked={!!p?.runSsh}
            disabled={busy}
            onChange={(v) => onPref("ssh", v)}
          />
          <Row
            label="广告为本机出口节点"
            desc="advertise-exit-node（需 ACL 允许）"
            checked={false}
            disabled={busy}
            onChange={(v) => onPref("advertise-exit-node", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">自动更新（只读）</CardTitle>
          <CardDescription>由官方客户端策略控制</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <Meta label="检查更新" value={p?.autoUpdateCheck ? "开" : "关"} />
          <Meta label="自动应用" value={p?.autoUpdateApply ? "开" : "关"} />
          <Meta label="WantRunning" value={p?.wantRunning ? "是" : "否"} />
          <Meta label="控制面" value={p?.controlUrl || "—"} />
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

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/80 px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="truncate text-sm font-medium">{value}</div>
    </div>
  );
}
