import { useEffect, useState } from "react";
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
import type { StatusView } from "@/lib/tailscale";

export function PrefsPage({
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
  const p = status?.prefs;
  const [hostname, setHostname] = useState(p?.hostname || "");

  useEffect(() => {
    setHostname(p?.hostname || "");
  }, [p?.hostname]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">偏好</h1>
        <p className="text-sm text-muted-foreground">
          SSH、出口广告、主机名与自动更新相关开关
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
            checked={!!p?.advertiseExitNode}
            disabled={busy}
            onChange={(v) => onPref("advertise-exit-node", v)}
          />
          <Row
            label="暴露 Web 管理页（5252）"
            desc="webclient"
            checked={!!p?.webclient}
            disabled={busy}
            onChange={(v) => onPref("webclient", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">主机名</CardTitle>
          <CardDescription>覆盖系统主机名（MagicDNS 短名）</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            value={hostname}
            onChange={(e) => setHostname(e.target.value)}
            placeholder="my-pc"
          />
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => onStringPref("hostname", hostname.trim())}
          >
            保存主机名
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">自动更新</CardTitle>
          <CardDescription>对应 update-check / auto-update</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="检查更新通知"
            desc="update-check"
            checked={!!p?.autoUpdateCheck}
            disabled={busy}
            onChange={(v) => onPref("update-check", v)}
          />
          <Row
            label="自动应用更新"
            desc="auto-update"
            checked={!!p?.autoUpdateApply}
            disabled={busy}
            onChange={(v) => onPref("auto-update", v)}
          />
          <div className="grid gap-2 pt-1 text-sm sm:grid-cols-2">
            <Meta label="WantRunning" value={p?.wantRunning ? "是" : "否"} />
            <Meta label="控制面" value={p?.controlUrl || "—"} />
          </div>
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
