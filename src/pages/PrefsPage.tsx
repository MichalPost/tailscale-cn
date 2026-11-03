import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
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
import {
  checkForUpdate,
  getAutostart,
  getNotifyEnabled,
  setAutostart,
  setNotifyEnabled,
} from "@/lib/desktop";
import type { StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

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
  const { theme, setTheme } = useTheme();
  const [hostname, setHostname] = useState(p?.hostname || "");
  const [autostart, setAutostartUi] = useState(false);
  const [notify, setNotifyUi] = useState(true);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [themeMounted, setThemeMounted] = useState(false);

  useEffect(() => {
    setHostname(p?.hostname || "");
  }, [p?.hostname]);

  useEffect(() => {
    void getAutostart().then(setAutostartUi);
    void getNotifyEnabled().then(setNotifyUi);
  }, []);

  useEffect(() => {
    setThemeMounted(true);
  }, []);

  return (
    <div className="@container/prefs mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">偏好</h1>
        <p className="text-sm text-muted-foreground">
          桌面行为与组网开关。快捷键 Ctrl+Shift+T 显示/隐藏窗口
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">外观</CardTitle>
          <CardDescription>浅色 / 深色，或跟随系统</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["system", "跟随系统"],
                ["light", "浅色"],
                ["dark", "深色"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={themeMounted && theme === value ? "default" : "outline"}
                className={cn(!themeMounted && "opacity-70")}
                disabled={!themeMounted}
                onClick={() => setTheme(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">桌面</CardTitle>
          <CardDescription>开机自启、通知与客户端更新</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="开机自动启动"
            desc="登录 Windows 后自动运行 TailCN（驻留托盘）"
            checked={autostart}
            disabled={busy}
            onChange={(v) => {
              void setAutostart(v)
                .then(() => setAutostartUi(v))
                .catch((e) => toast.error(String(e)));
            }}
          />
          <Row
            label="桌面通知"
            desc="连接状态变化时弹出系统通知"
            checked={notify}
            disabled={busy}
            onChange={(v) => {
              void setNotifyEnabled(v).then(() => setNotifyUi(v));
            }}
          />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={updateBusy}
              onClick={() => {
                setUpdateBusy(true);
                void checkForUpdate()
                  .then((msg) => toast.message(msg))
                  .catch((e) => toast.error(String(e)))
                  .finally(() => setUpdateBusy(false));
              }}
            >
              {updateBusy ? "检查中…" : "检查 TailCN 更新"}
            </Button>
            <span className="text-[11px] text-muted-foreground">
              需要发布签名后才能自动更新安装包
            </span>
          </div>
        </CardContent>
      </Card>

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
          <CardTitle className="text-sm">组网侧自动更新</CardTitle>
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
