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
        <p className="text-sm text-muted-foreground">SSH、出口分享、主机名和更新选项</p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">功能开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="启用 SSH"
            desc="允许组网内设备用 SSH 连到本机"
            checked={!!p?.runSsh}
            disabled={busy}
            onChange={(v) => onPref("ssh", v)}
          />
          <Row
            label="分享为本机出口"
            desc="让别人可以把流量从你这台机器出去（需管理后台允许）"
            checked={!!p?.advertiseExitNode}
            disabled={busy}
            onChange={(v) => onPref("advertise-exit-node", v)}
          />
          <Row
            label="开启简易网页管理"
            desc="在组网内用浏览器打开本机管理页"
            checked={!!p?.webclient}
            disabled={busy}
            onChange={(v) => onPref("webclient", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">主机名</CardTitle>
          <CardDescription>在组网里显示的名字</CardDescription>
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
            保存
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">自动更新</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="检查更新"
            desc="有新版本时提醒"
            checked={!!p?.autoUpdateCheck}
            disabled={busy}
            onChange={(v) => onPref("update-check", v)}
          />
          <Row
            label="自动安装更新"
            desc="发现新版本后自动更新"
            checked={!!p?.autoUpdateApply}
            disabled={busy}
            onChange={(v) => onPref("auto-update", v)}
          />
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
