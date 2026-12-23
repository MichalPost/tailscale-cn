import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  Monitor,
  Moon,
  Palette,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Sun,
  Terminal,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { SettingRow } from "@/components/console/SettingRow";
import {
  ThemeLayoutControls,
  ThemePaletteGrid,
} from "@/components/ThemeToggle";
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
import { Label } from "@/components/ui/label";
import { Hint } from "@/components/ui/tooltip";
import {
  getAutostart,
  getNotifyEnabled,
  getStoredShortcutEnabled,
  probeUpdate,
  setAutostart,
  setNotifyEnabled,
  setStoredShortcutEnabled,
  type UpdateCheckResult,
} from "@/lib/desktop";
import {
  isTauriRuntime,
  tsApi,
  type KernelInfo,
  type StatusView,
} from "@/lib/tailscale";

type AppearanceMode = "light" | "dark" | "system";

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
  const prefs = status?.prefs;
  const { theme, setTheme } = useTheme();

  const [hostname, setHostname] = useState("");
  const [hostDirty, setHostDirty] = useState(false);
  const [nickname, setNickname] = useState("");
  const [nickDirty, setNickDirty] = useState(false);

  const [autostart, setAutostartState] = useState(false);
  const [notifyOn, setNotifyState] = useState(true);
  const [hotkeyOn, setHotkeyOn] = useState(true);

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    if (!hostDirty) setHostname(prefs?.hostname || status?.selfHost || "");
  }, [hostDirty, prefs?.hostname, status?.selfHost]);

  useEffect(() => {
    if (!nickDirty) setNickname(prefs?.nickname || "");
  }, [nickDirty, prefs?.nickname]);

  useEffect(() => {
    void getAutostart().then(setAutostartState);
    void getNotifyEnabled().then(setNotifyState);
    void getStoredShortcutEnabled().then(setHotkeyOn);
    if (isTauriRuntime()) {
      void tsApi.isShortcutEnabled().then(setHotkeyOn).catch(() => {});
    }
  }, []);

  const sshSupported = prefs?.sshServerSupported !== false;
  const autoUpdateSupported = prefs?.autoUpdateSupported === true;
  const appearanceMode: AppearanceMode =
    theme === "light" || theme === "dark" || theme === "system"
      ? theme
      : "system";

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await probeUpdate();
      setUpdateInfo(res);
      if (!res.available) toast.success("当前已是最新版本客户端");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="偏好设置与外观工作坊"
        badge={
          <Badge variant={kernel?.ready ? "success" : "warning"}>
            {kernel?.bundled ? "内嵌内核已集成" : "外部系统内核"}
          </Badge>
        }
        description="自由定制 8 款 OKLCH 感知均匀色彩主题、界面排版密度与卡片圆角风格，并管理内嵌内核组网服务与桌面常驻行为。"
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Palette className="size-4 text-primary" />
              <CardTitle>外观、8 款色彩主题与密度定制</CardTitle>
            </div>
            <SegmentedControl
              ariaLabel="明暗外观切换"
              value={appearanceMode}
              onChange={(m: AppearanceMode) => setTheme(m)}
              options={[
                {
                  value: "light",
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <Sun className="size-3" />
                      浅色
                    </span>
                  ),
                },
                {
                  value: "dark",
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <Moon className="size-3" />
                      深色
                    </span>
                  ),
                },
                {
                  value: "system",
                  label: (
                    <span className="inline-flex items-center gap-1">
                      <Monitor className="size-3" />
                      跟随系统
                    </span>
                  ),
                },
              ]}
            />
          </div>
          <CardDescription>
            8 套基于 OKLCH 色域调校的专业控制台主题，搭配 3 档信息密度与圆角曲率，零闪烁实时生效。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ThemePaletteGrid />
          <div className="border-t border-border/70 pt-3">
            <ThemeLayoutControls />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="size-4 text-primary" />
              <CardTitle>内嵌内核与组网服务</CardTitle>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="xs"
                variant={kernel?.ready ? "outline" : "default"}
                disabled={busy}
                onClick={onStartKernel}
              >
                <Play />
                {kernel?.ready ? "重新校验 / 修复服务" : "启动组网服务"}
              </Button>
              {kernel?.ready ? (
                <InlineConfirmButton
                  size="xs"
                  variant="ghost"
                  icon={<Square />}
                  label="停止组网服务"
                  confirmLabel="确认停止服务"
                  disabled={busy}
                  onConfirm={onStopKernel}
                />
              ) : null}
            </div>
          </div>
          <CardDescription>
            {kernel?.detail ||
              "安装包已内置 tailscaled.exe、tailscale.exe 与 wintun.dll，无需另行安装官方客户端。"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={kernel?.ready ? "success" : "warning"}>
              组网服务：{kernel?.ready ? "运行中" : "未就绪"}
            </Badge>
            <Badge variant={kernel?.serviceOurs ? "info" : "neutral"}>
              归属：{kernel?.serviceOurs ? "TailCN 内嵌内核" : "系统已有服务"}
            </Badge>
            {kernel?.wintunPresent !== undefined ? (
              <Badge variant={kernel.wintunPresent ? "success" : "destructive"}>
                Wintun 驱动：{kernel.wintunPresent ? "已随包就绪" : "缺失"}
              </Badge>
            ) : null}
            {kernel?.firewallReady !== undefined ? (
              <Badge variant={kernel.firewallReady ? "success" : "warning"}>
                UDP 41641 防火墙：{kernel.firewallReady ? "已放行直连" : "待放行"}
              </Badge>
            ) : null}
            <Badge variant={status?.source === "localapi" ? "success" : "neutral"}>
              IPC：{status?.source === "localapi" ? "Named Pipe 直连 (<2ms)" : "CLI 桥接"}
            </Badge>
          </div>

          <div className="grid gap-2 rounded-md border border-border bg-muted/30 p-3 font-mono text-[11px] text-muted-foreground @md/page:grid-cols-2">
            <Hint content={kernel?.daemonPath || "未检测到内嵌守护进程"}>
              <div className="truncate">守护进程：{kernel?.daemonPath || "—"}</div>
            </Hint>
            <Hint content={kernel?.cliPath || "未检测到控制命令行"}>
              <div className="truncate">控制程序：{kernel?.cliPath || "—"}</div>
            </Hint>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>本机标识</CardTitle>
          <CardDescription>
            设备名用于生成组网 DNS (MagicDNS) 域名；档案昵称用于区分本机保存的多套账号配置。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 @md/page:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pref-hostname" className="text-xs">
              本机设备名 (Hostname)
            </Label>
            <div className="flex gap-2">
              <Input
                id="pref-hostname"
                className="font-mono text-xs"
                placeholder="例如 office-win11"
                value={hostname}
                onChange={(e) => {
                  setHostname(e.target.value);
                  setHostDirty(true);
                }}
              />
              <Button
                size="sm"
                variant={hostDirty ? "default" : "outline"}
                disabled={busy || !hostDirty}
                onClick={() => {
                  onStringPref("hostname", hostname.trim());
                  setHostDirty(false);
                }}
              >
                保存
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pref-nickname" className="text-xs">
              当前账号档案昵称
            </Label>
            <div className="flex gap-2">
              <Input
                id="pref-nickname"
                className="text-xs"
                placeholder="例如 公司生产网 / 家庭实验室"
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  setNickDirty(true);
                }}
              />
              <Button
                size="sm"
                variant={nickDirty ? "default" : "outline"}
                disabled={busy || !nickDirty}
                onClick={() => {
                  onStringPref("nickname", nickname.trim());
                  setNickDirty(false);
                }}
              >
                保存
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>桌面端与组网运行开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <SettingRow
            label="开机自动启动 TailCN 界面"
            description="登录 Windows 桌面时自动在系统托盘常驻（底层组网服务本身已开机自启）。"
            checked={autostart}
            onChange={async (v: boolean) => {
              try {
                await setAutostart(v);
                setAutostartState(v);
                toast.success(v ? "已开启开机自启" : "已关闭开机自启");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          />

          <SettingRow
            label="系统通知提醒"
            description="组网连接状态变更或本机节点密钥即将到期时发送桌面通知。"
            checked={notifyOn}
            onChange={async (v: boolean) => {
              await setNotifyEnabled(v);
              setNotifyState(v);
            }}
          />

          <SettingRow
            label="全局唤醒快捷键 (Alt + Shift + T)"
            badge={<Badge variant="neutral">已持久化记忆</Badge>}
            description="在任意窗口按下 Alt+Shift+T 快速呼出或隐藏主控制台。"
            checked={hotkeyOn}
            onChange={async (v: boolean) => {
              try {
                const state = isTauriRuntime()
                  ? await tsApi.setShortcutEnabled(v)
                  : v;
                await setStoredShortcutEnabled(state);
                setHotkeyOn(state);
                toast.success(
                  state ? "已启用全局唤醒快捷键" : "已停用全局唤醒快捷键",
                );
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          />

          <SettingRow
            label="无人值守运行 (Unattended Mode)"
            description="注销 Windows 桌面用户或重启尚未登录桌面时保持组网在线（远程桌面 RDP 宿主机必开）。"
            checked={Boolean(prefs?.unattended)}
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("unattended", v)}
          />

          <SettingRow
            label="本机网页管理 (5252)"
            description="在组网 IP 的 5252 端口开启内置轻量网页管理端。"
            checked={Boolean(prefs?.webclient)}
            disabled={busy || !status}
            onChange={(v: boolean) => onPref("webclient", v)}
          />

          <SettingRow
            label="Tailscale SSH 服务端"
            badge={
              !sshSupported ? (
                <Badge variant="warning">
                  <Terminal />
                  Windows 仅支持作为 SSH 客户端
                </Badge>
              ) : undefined
            }
            description={
              sshSupported
                ? "接管本机 22 端口并通过组网身份免密认证 SSH 会话。"
                : "上游内核在 Windows 上仅支持作为 SSH 客户端连接其他节点；若需远程终端接入本机，请启用 Windows 官方 OpenSSH Server。"
            }
            checked={sshSupported ? Boolean(prefs?.runSsh) : false}
            disabled={busy || !status || !sshSupported}
            onChange={(v: boolean) => onPref("ssh", v)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <CardTitle>客户端与内嵌内核更新</CardTitle>
            </div>
            <Button
              size="sm"
              variant="outline"
              loading={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
            >
              <RefreshCw />
              检查安装包更新
            </Button>
          </div>
          <CardDescription>
            内嵌内核（基线 {kernel?.versionFile || status?.version || "v1.106.7"}）随安装包一体升级，支持 NSIS 签名热升级与 GitHub Release 双通道。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {updateInfo?.available ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary/35 bg-accent/40 px-3.5 py-2.5 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">
                  发现新版本 v{updateInfo.version}
                </p>
                {updateInfo.notes ? (
                  <p className="line-clamp-2 text-muted-foreground">{updateInfo.notes}</p>
                ) : null}
              </div>
              <Button
                size="sm"
                loading={installingUpdate}
                onClick={async () => {
                  if (!updateInfo.install) return;
                  setInstallingUpdate(true);
                  setDownloadPct(0);
                  try {
                    await updateInfo.install((pct) => setDownloadPct(pct));
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  } finally {
                    setInstallingUpdate(false);
                    setDownloadPct(null);
                  }
                }}
              >
                <Download />
                {updateInfo.channel === "tauri-signed"
                  ? downloadPct !== null
                    ? `下载中 ${downloadPct}%`
                    : "确认下载并重启更新"
                  : "前往下载 NSIS 安装包"}
              </Button>
            </div>
          ) : updateInfo && !updateInfo.available ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <CheckCircle2 className="size-3.5 text-success" />
              客户端与内嵌内核均处于最新状态。
            </div>
          ) : null}

          {autoUpdateSupported ? (
            <SettingRow
              label="内核自动安装更新"
              description="仅在使用系统独立安装的官方发行版内核时可用。"
              checked={Boolean(prefs?.autoUpdateApply)}
              disabled={busy || !status}
              onChange={(v: boolean) => onPref("auto-update", v)}
            />
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
