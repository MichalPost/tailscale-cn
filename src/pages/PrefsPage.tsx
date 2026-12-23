import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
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
import { Label } from "@/components/ui/label";
import {
  getAutostart,
  getNotifyEnabled,
  probeUpdate,
  setAutostart,
  setNotifyEnabled,
  type UpdateCheckResult,
} from "@/lib/desktop";
import {
  isTauriRuntime,
  tsApi,
  type KernelInfo,
  type StatusView,
} from "@/lib/tailscale";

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

  const [hostname, setHostname] = useState("");
  const [hostDirty, setHostDirty] = useState(false);
  const [nickname, setNickname] = useState("");
  const [nickDirty, setNickDirty] = useState(false);

  const [autostart, setAutostartState] = useState(false);
  const [notifyOn, setNotifyState] = useState(true);
  const [hotkeyOn, setHotkeyOn] = useState(true);

  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    if (!hostDirty) {
      setHostname(prefs?.hostname || status?.selfHost || "");
    }
  }, [hostDirty, prefs?.hostname, status?.selfHost]);

  useEffect(() => {
    if (!nickDirty) {
      setNickname(prefs?.nickname || "");
    }
  }, [nickDirty, prefs?.nickname]);

  useEffect(() => {
    void getAutostart().then(setAutostartState);
    void getNotifyEnabled().then(setNotifyState);
    if (isTauriRuntime()) {
      void tsApi
        .isShortcutEnabled()
        .then(setHotkeyOn)
        .catch(() => {});
    }
  }, []);

  const sshSupported = prefs?.sshServerSupported !== false;
  const autoUpdateSupported = prefs?.autoUpdateSupported === true;

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await probeUpdate();
      setUpdateInfo(res);
      if (!res.available) {
        toast.success("当前已是最新版本客户端");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="偏好设置"
        badge={
          <Badge variant={kernel?.ready ? "success" : "warning"}>
            {kernel?.bundled ? "内嵌内核已集成" : "外部系统内核"}
          </Badge>
        }
        description="管理本机内嵌 Tailscale 组网服务、Windows 防火墙状态、设备标识与桌面端运行偏好。"
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="size-4 text-primary" />
              <CardTitle>内嵌组网内核与系统服务</CardTitle>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="xs"
                variant={kernel?.ready ? "outline" : "default"}
                disabled={busy}
                onClick={onStartKernel}
              >
                <Play />
                {kernel?.ready ? "重新校验 / 修复服务" : "启动并修复服务"}
              </Button>
              {kernel?.ready ? (
                <InlineConfirmButton
                  size="xs"
                  variant="ghost"
                  icon={<Square />}
                  label="停止后台服务"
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
              服务状态：{kernel?.ready ? "运行中" : "未就绪"}
            </Badge>
            <Badge variant={kernel?.serviceOurs ? "info" : "neutral"}>
              归属：{kernel?.serviceOurs ? "TailCN 内嵌内核" : "系统已有服务"}
            </Badge>
            {kernel?.wintunPresent !== undefined ? (
              <Badge variant={kernel.wintunPresent ? "success" : "destructive"}>
                Wintun 网卡驱动：{kernel.wintunPresent ? "已随包就绪" : "缺失"}
              </Badge>
            ) : null}
            {kernel?.firewallReady !== undefined ? (
              <Badge variant={kernel.firewallReady ? "success" : "warning"}>
                UDP 41641 防火墙：{kernel.firewallReady ? "已放行直连" : "待放行（点击修复）"}
              </Badge>
            ) : null}
            <Badge variant={status?.source === "localapi" ? "success" : "neutral"}>
              IPC：{status?.source === "localapi" ? "Named Pipe 直连 (<2ms)" : "CLI 桥接"}
            </Badge>
          </div>

          <div className="grid gap-2 rounded-md border border-border bg-muted/30 p-3 font-mono text-[11px] text-muted-foreground @md/page:grid-cols-2">
            <div className="truncate" title={kernel?.daemonPath}>
              守护进程：{kernel?.daemonPath || "—"}
            </div>
            <div className="truncate" title={kernel?.cliPath}>
              控制程序：{kernel?.cliPath || "—"}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>本机标识</CardTitle>
          <CardDescription>
            设备名用于生成组网 MagicDNS 域名；档案昵称用于区分本机保存的多套账号配置。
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
                type="button"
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
                type="button"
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
          <CardDescription>
            针对 Windows 桌面使用习惯优化的常驻行为与平台能力边界。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <SettingRow
            label="开机自动启动 TailCN 界面"
            description="登录 Windows 桌面时自动在系统托盘常驻（底层 Tailscale 系统服务本身已配置为开机自启）。"
            checked={autostart}
            onChange={async (v) => {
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
            onChange={async (v) => {
              await setNotifyEnabled(v);
              setNotifyState(v);
            }}
          />

          <SettingRow
            label="全局唤醒快捷键 (Alt + Shift + T)"
            badge={<Badge variant="neutral">避让浏览器 Ctrl+Shift+T</Badge>}
            description="在任意窗口按下 Alt+Shift+T 快速呼出或前置 TailCN 主控制台；如与其他软件冲突可随时关闭。"
            checked={hotkeyOn}
            onChange={async (v) => {
              try {
                const state = await tsApi.setShortcutEnabled(v);
                setHotkeyOn(state);
                toast.success(state ? "已启用全局唤醒快捷键" : "已停用全局唤醒快捷键");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          />

          <SettingRow
            label="无人值守运行 (Unattended Mode)"
            description="注销 Windows 桌面用户或重启后尚未登录桌面时保持组网隧道在线（远程桌面 RDP 宿主机必开；注意开启后无活跃桌面会话时无法实时投递 Taildrop 文件）。"
            checked={Boolean(prefs?.unattended)}
            disabled={busy || !status}
            onChange={(v) => onPref("unattended", v)}
          />

          <SettingRow
            label="本机网页管理端口 (5252)"
            description="在组网 IP 的 5252 端口开启内置只读/轻量网页管理端。"
            checked={Boolean(prefs?.webclient)}
            disabled={busy || !status}
            onChange={(v) => onPref("webclient", v)}
          />

          <SettingRow
            label="Tailscale SSH 服务端"
            badge={
              !sshSupported ? (
                <Badge variant="warning">
                  <Terminal className="size-3" />
                  Windows 平台仅支持作为 SSH 客户端
                </Badge>
              ) : undefined
            }
            description={
              sshSupported
                ? "接管本机 22 端口并通过组网身份免密认证 SSH 会话。"
                : "上游 Tailscale 内核在 Windows 上暂未实现内置 SSH 服务端（仅 Linux/macOS/FreeBSD 支持）。如需远程终端接入本机，请启用 Windows 官方 OpenSSH Server 并通过组网 IP (100.x) 直接连接。"
            }
            checked={sshSupported ? Boolean(prefs?.runSsh) : false}
            disabled={busy || !status || !sshSupported}
            onChange={(v) => onPref("ssh", v)}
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
              type="button"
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
            内嵌开源编译版内核（当前打包基线 {kernel?.versionFile || status?.version || "v1.106.7"}）随 TailCN 安装包一体分发升级，禁用官方商业版 MSI 覆盖替换以防破坏中文定制集成。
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
                  <p className="text-muted-foreground">{updateInfo.notes}</p>
                ) : null}
              </div>
              <Button
                type="button"
                size="sm"
                loading={installingUpdate}
                onClick={async () => {
                  if (!updateInfo.install) return;
                  setInstallingUpdate(true);
                  try {
                    await updateInfo.install();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  } finally {
                    setInstallingUpdate(false);
                  }
                }}
              >
                <Download />
                确认下载并重启更新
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
              onChange={(v) => onPref("auto-update", v)}
            />
          ) : null}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
