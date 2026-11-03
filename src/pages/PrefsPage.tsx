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
import { needsKernelHelp } from "@/components/KernelBanner";
import type { KernelInfo, StatusView } from "@/lib/tailscale";
import { segmentedClass } from "@/lib/segmented";

export function PrefsPage({
  status,
  busy,
  kernel,
  onPref,
  onStringPref,
  onStartKernel,
  onStopKernel,
}: {
  status: StatusView | null;
  busy: boolean;
  kernel: KernelInfo | null;
  onPref: (flag: string, value: boolean) => void;
  onStringPref: (flag: string, value: string) => void;
  onStartKernel: () => void;
  onStopKernel: () => void;
}) {
  const p = status?.prefs;
  const { theme, setTheme } = useTheme();
  const [hostname, setHostname] = useState(p?.hostname || "");
  const [nickname, setNickname] = useState(p?.nickname || "");
  const [autostart, setAutostartUi] = useState(false);
  const [notify, setNotifyUi] = useState(true);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [themeMounted, setThemeMounted] = useState(false);

  useEffect(() => {
    setHostname(p?.hostname || "");
    setNickname(p?.nickname || "");
  }, [p?.hostname, p?.nickname]);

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
          <CardTitle className="text-sm">组网服务（Windows）</CardTitle>
          <CardDescription>
            启动/停止系统守护进程。与总览「连接」不同：连接只是
            up/down，服务停掉后整个 LocalAPI 都不可用。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {needsKernelHelp(status, kernel)
              ? kernel?.detail || "服务未就绪"
              : kernel?.detail || "服务运行中"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || !needsKernelHelp(status, kernel)}
              onClick={onStartKernel}
            >
              启动服务
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || needsKernelHelp(status, kernel)}
              onClick={onStopKernel}
            >
              停止服务
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">外观</CardTitle>
          <CardDescription>浅色 / 深色，或跟随系统</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2" role="group" aria-label="外观主题">
            {(
              [
                ["system", "跟随系统"],
                ["light", "浅色"],
                ["dark", "深色"],
              ] as const
            ).map(([value, label]) => {
              const selected = themeMounted && theme === value
              return (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={selected ? "default" : "outline"}
                  aria-pressed={selected}
                  className={segmentedClass(
                    selected,
                    !themeMounted && "opacity-70",
                  )}
                  disabled={!themeMounted}
                  onClick={() => setTheme(value)}
                >
                  {label}
                </Button>
              )
            })}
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
          <CardTitle className="text-sm">Tailscale SSH</CardTitle>
          <CardDescription>
            开启后，组网内设备可用「ssh 用户@本机尾巴名」登录，无需本机开 22
            端口到公网。访问策略里的 SSH 规则与网络放行仍须在云端配置。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="接受 SSH 会话"
            desc="本机作为 SSH 服务端；会话由组网加密承载"
            checked={!!p?.runSsh}
            disabled={busy}
            onChange={(v) => onPref("ssh", v)}
          />
          <p className="text-[11px] text-muted-foreground">
            示例：ssh 你的系统用户@{p?.hostname || "本机名"}.
            {status?.magicDnsSuffix || "尾巴域名"}。谁能连、用哪个系统用户，看「云端管理 →
            访问策略 → SSH」。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">功能开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="允许外来连接"
            desc="关闭则增强防护（shields-up），组网入站会被拒绝"
            checked={!p?.shieldsUp}
            disabled={busy}
            onChange={(v) => onPref("shields-up", !v)}
          />
          <Row
            label="无人值守运行"
            desc="Windows 必需：关掉官方托盘/注销用户后 IPN 仍保持运行；否则 LocalAPI 客户端一断就会掉到 NoState"
            checked={!!p?.unattended}
            disabled={busy}
            onChange={(v) => onPref("unattended", v)}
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
            desc="在组网内用浏览器打开本机管理页（端口 5252）"
            checked={!!p?.webclient}
            disabled={busy}
            onChange={(v) => onPref("webclient", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">主机名与账号昵称</CardTitle>
          <CardDescription>主机名出现在组网设备列表；昵称用于多账号切换显示</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-xs"
              value={hostname}
              onChange={(e) => setHostname(e.target.value)}
              placeholder="主机名"
            />
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => onStringPref("hostname", hostname.trim())}
            >
              保存主机名
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-xs"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="账号昵称，如 公司"
            />
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => onStringPref("nickname", nickname.trim())}
            >
              保存昵称
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">两类更新，别混</CardTitle>
          <CardDescription>
            <span className="text-foreground">组网内核</span>
            （tailscaled）由下方开关或重装带新内核的安装包更新；
            <span className="text-foreground">TailCN 桌面壳</span>
            走「关于」或本页的检查安装包更新。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Row
            label="组网侧：检查更新"
            desc="内核有新版本时提醒（open-source CLI）"
            checked={!!p?.autoUpdateCheck}
            disabled={busy}
            onChange={(v) => onPref("update-check", v)}
          />
          <Row
            label="组网侧：自动安装"
            desc="发现内核新版本后自动更新"
            checked={!!p?.autoUpdateApply}
            disabled={busy}
            onChange={(v) => onPref("auto-update", v)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={updateBusy}
            onClick={() => {
              setUpdateBusy(true);
              void checkForUpdate()
                .then((m) => toast.message(m))
                .finally(() => setUpdateBusy(false));
            }}
          >
            检查 TailCN 安装包更新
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
