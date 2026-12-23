import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AppShell, type PageId } from "@/components/AppShell";
import { CommandPalette } from "@/components/CommandPalette";
import type { DeviceDrillFilter } from "@/components/ConclusionStrip";
import { PeerInspectorDrawer } from "@/components/devices/PeerInspectorDrawer";
import { ErrorReportCard } from "@/components/ErrorReportCard";
import { KernelBanner } from "@/components/KernelBanner";
import { PAGE_LOADERS, PageRouter } from "@/components/PageRouter";
import { Badge } from "@/components/ui/badge";
import { Toaster } from "@/components/ui/sonner";
import { Hint } from "@/components/ui/tooltip";
import { safeOpenUrl } from "@/lib/desktop";
import { PREF_LABELS, tsApi, type PeerView } from "@/lib/tailscale";
import { useTailscaleRuntime } from "@/lib/useTailscaleRuntime";

export default function App() {
  const [page, setPage] = useState<PageId>("overview");
  const [commandOpen, setCommandOpen] = useState(false);
  const [inspectedPeer, setInspectedPeer] = useState<PeerView | null>(null);
  const [deviceFilterPreset, setDeviceFilterPreset] =
    useState<DeviceDrillFilter>("all");
  const [navPending, startNavTransition] = useTransition();
  const prefetchedPages = useRef<Set<PageId>>(new Set(["overview"]));

  const goPage = useCallback((next: PageId) => {
    startNavTransition(() => {
      setPage(next);
    });
  }, []);

  const drillDevices = useCallback((filter: DeviceDrillFilter) => {
    setDeviceFilterPreset(filter);
    startNavTransition(() => {
      setPage("devices");
    });
  }, []);

  const prefetchPage = useCallback((id: PageId) => {
    if (prefetchedPages.current.has(id)) return;
    prefetchedPages.current.add(id);
    void PAGE_LOADERS[id]().catch(() => {
      prefetchedPages.current.delete(id);
    });
  }, []);

  const {
    status,
    kernel,
    telemetry,
    derpNames,
    waitingFilesCount,
    manualRefreshing,
    pendingAction,
    actionBusy,
    error,
    errorTitle,
    errorAction,
    dismissError,
    refresh,
    runAction,
    browserLogin,
    cancelLoginWatch,
  } = useTailscaleRuntime(goPage);

  // 保持已打开抽屉内的节点对象随最新状态自动刷新
  const liveInspectedPeer = useMemo(() => {
    if (!inspectedPeer) return null;
    if (inspectedPeer.id === "__self__") return inspectedPeer;
    return (
      status?.peers.find((p) => p.id === inspectedPeer.id) || inspectedPeer
    );
  }, [inspectedPeer, status?.peers]);

  const handleSetPref = useCallback(
    (flag: string, value: boolean) => {
      const label = PREF_LABELS[flag] || flag;
      void runAction(`pref:${flag}`, () => tsApi.setPref(flag, value), {
        ok: `${value ? "已开启" : "已关闭"}「${label}」`,
        label,
      });
    },
    [runAction],
  );

  const handleSetStringPref = useCallback(
    (flag: string, value: string) => {
      const label = PREF_LABELS[flag] || flag;
      void runAction(`spref:${flag}`, () => tsApi.setStringPref(flag, value), {
        ok: `已保存「${label}」`,
        label,
      });
    },
    [runAction],
  );

  const startKernel = useCallback(() => {
    void runAction("kernel-start", () => tsApi.ensureKernel(), {
      ok: "组网服务已就绪。若尚未上线，请打开「连接」或点击「浏览器登录」。",
      label: "启动组网服务",
    });
  }, [runAction]);

  const stopKernel = useCallback(() => {
    void runAction("kernel-stop", () => tsApi.stopKernel(), {
      ok: "组网服务已停止",
      label: "停止组网服务",
    });
  }, [runAction]);

  const handleLogout = useCallback(() => {
    cancelLoginWatch();
    void runAction("auth-logout", () => tsApi.logout(), {
      ok: "已登出当前账号",
      label: "登出账号",
    });
  }, [cancelLoginWatch, runAction]);

  const openAdminConsole = useCallback(() => {
    const url = status?.adminUrl || "https://login.tailscale.com/admin/machines";
    void safeOpenUrl(url).catch((e) =>
      toast.error(e instanceof Error ? e.message : String(e)),
    );
  }, [status?.adminUrl]);

  const isRunning = status?.backendState === "Running";
  const accountHint = status?.account.loginName || status?.account.displayName;
  const sidebarFooter = useMemo(
    () => (
      <div className="space-y-1">
        {accountHint ? (
          <Hint content={accountHint} side="right">
            <p className="truncate text-xs font-medium text-foreground">
              {accountHint}
            </p>
          </Hint>
        ) : (
          <p className="text-xs text-muted-foreground">未登录账号</p>
        )}
        {status?.source ? (
          <Badge variant="neutral" className="text-[10px]">
            通道：{status.source === "localapi" ? "LocalAPI 直连" : "CLI 桥接"}
          </Badge>
        ) : null}
      </div>
    ),
    [accountHint, status?.source],
  );

  return (
    <>
      <AppShell
        page={page}
        onPage={goPage}
        onPrefetch={prefetchPage}
        onOpenCommand={() => setCommandOpen(true)}
        pending={navPending}
        rxBps={telemetry.rxBps}
        txBps={telemetry.txBps}
        waitingFilesCount={waitingFilesCount}
        healthAlertsCount={status?.health?.length ?? 0}
        footer={sidebarFooter}
      >
        {error ? (
          <ErrorReportCard
            title={errorTitle}
            message={error}
            page={page}
            action={errorAction}
            kernel={kernel}
            status={status}
            onDismiss={dismissError}
          />
        ) : null}

        <KernelBanner
          status={status}
          kernel={kernel}
          pendingAction={pendingAction}
          onStartKernel={startKernel}
          onStopKernel={stopKernel}
        />

        <PageRouter
          page={page}
          status={status}
          kernel={kernel}
          telemetry={telemetry}
          derpNames={derpNames}
          actionBusy={actionBusy}
          manualRefreshing={manualRefreshing}
          pendingAction={pendingAction}
          deviceFilterPreset={deviceFilterPreset}
          onFilterChange={setDeviceFilterPreset}
          onDrillDevices={drillDevices}
          onInspectPeer={setInspectedPeer}
          onNavigate={goPage}
          onRefresh={() => void refresh({ silent: false })}
          onToggleRunning={(want: boolean) =>
            runAction("toggle-running", () => tsApi.setRunning(want), {
              ok: want ? "已连接到组网" : "已断开组网连接",
              label: want ? "连接组网" : "断开组网",
              rethrow: true,
            })
          }
          onConnect={() =>
            void runAction("toggle-running", () => tsApi.setRunning(true), {
              ok: "已连接到组网",
              label: "连接组网",
            })
          }
          onStartKernel={startKernel}
          onStopKernel={stopKernel}
          onLogin={browserLogin}
          onLogout={handleLogout}
          onReauth={(srv?: string) =>
            void runAction("auth-reauth", () => tsApi.forceReauth(srv), {
              label: "重新验证身份",
            })
          }
          onOpenAdmin={openAdminConsole}
          onSetExit={(t: string | null) =>
            void runAction("set-exit", () => tsApi.setExitNode(t), {
              ok: t
                ? t === "auto:any"
                  ? "已切换为自动选择出口节点"
                  : `已将出口节点设为 ${t}`
                : "已清除出口节点（恢复本机直出）",
              label: "切换出口节点",
            })
          }
          onUseExitFromDevices={(t: string) =>
            void runAction("set-exit", () => tsApi.setExitNode(t), {
              ok: `已将出口节点切换为 ${t}`,
              label: "设置出口节点",
            })
          }
          onPref={handleSetPref}
          onStringPref={handleSetStringPref}
          onFileSend={(paths: string[], target: string) =>
            runAction("file-send", () => tsApi.fileSend(paths, target), {
              label: "发送文件",
              rethrow: true,
            })
          }
          onFileReceive={(dir: string, conflict: string) =>
            runAction("file-receive", () => tsApi.fileReceive(dir, conflict), {
              label: "收取文件",
              rethrow: true,
            })
          }
          onServeStatus={() => tsApi.serveStatus()}
          onServePublish={(
            target: string,
            path: string,
            funnel: boolean,
            listenPort?: string,
            protocol?: string,
          ) =>
            runAction(
              "serve-publish",
              () =>
                tsApi.servePublish(
                  target,
                  path,
                  funnel,
                  listenPort,
                  protocol,
                ),
              {
                ok: funnel
                  ? "已创建公网暴露 (Funnel) 映射"
                  : "已创建组网服务分享 (Serve) 映射",
                label: "创建服务映射",
                rethrow: true,
              },
            )
          }
          onServeRemove={(
            listenPort: string,
            protocol: string,
            path: string,
            funnel: boolean,
          ) =>
            runAction(
              "serve-remove",
              () => tsApi.serveRemove(listenPort, protocol, path, funnel),
              {
                ok: "已停用该条服务映射",
                label: "停用服务映射",
                rethrow: true,
              },
            )
          }
          onServeReset={(funnel: boolean) =>
            runAction("serve-reset", () => tsApi.serveReset(funnel), {
              ok: funnel
                ? "已清空全部公网暴露 (Funnel) 映射"
                : "已清空全部仅组网 (Serve) 映射",
              label: "清空服务映射",
              rethrow: true,
            })
          }
        />
      </AppShell>

      <PeerInspectorDrawer
        peer={liveInspectedPeer}
        open={liveInspectedPeer !== null}
        derpNames={derpNames}
        rate={
          liveInspectedPeer ? telemetry.peerRates[liveInspectedPeer.id] : undefined
        }
        onOpenChange={(open) => {
          if (!open) setInspectedPeer(null);
        }}
        onUseExit={(t) =>
          void runAction("set-exit", () => tsApi.setExitNode(t), {
            ok: `已将出口节点切换为 ${t}`,
            label: "设置出口节点",
          })
        }
        onNavigate={goPage}
      />

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        running={isRunning}
        peers={status?.peers || []}
        onNavigate={goPage}
        onInspectPeer={setInspectedPeer}
        onRefresh={() => void refresh({ silent: false })}
        onToggleConnect={() =>
          void runAction(
            "toggle-running",
            () => tsApi.setRunning(!isRunning),
            {
              ok: !isRunning ? "已连接到组网" : "已断开组网连接",
              label: !isRunning ? "连接组网" : "断开组网",
            },
          )
        }
      />

      <Toaster position="top-center" />
    </>
  );
}
