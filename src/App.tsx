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

const EMPTY_PEERS: PeerView[] = [];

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
    initialized,
    pendingAuthUrl,
    setPendingAuthUrl,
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

  const liveInspectedPeer = useMemo(() => {
    if (!inspectedPeer) return null;
    if (inspectedPeer.id === "__self__") return inspectedPeer;
    return (
      status?.peers.find((p) => p.id === inspectedPeer.id) || inspectedPeer
    );
  }, [inspectedPeer, status?.peers]);

  const handleManualRefresh = useCallback(() => {
    void refresh({ silent: false });
  }, [refresh]);

  const handleToggleRunning = useCallback(
    (want: boolean) =>
      runAction("toggle-running", () => tsApi.setRunning(want), {
        ok: want ? undefined : "已断开组网连接",
        label: want ? "连接组网" : "断开组网",
        rethrow: true,
      }),
    [runAction],
  );

  const handleConnect = useCallback(() => {
    void runAction("toggle-running", () => tsApi.setRunning(true), {
      label: "连接组网",
    });
  }, [runAction]);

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
      forceKernel: true,
    });
  }, [runAction]);

  const stopKernel = useCallback(() => {
    void runAction("kernel-stop", () => tsApi.stopKernel(), {
      ok: "组网服务已停止",
      label: "停止组网服务",
      forceKernel: true,
    });
  }, [runAction]);

  const handleLogout = useCallback(() => {
    cancelLoginWatch();
    void runAction("auth-logout", () => tsApi.logout(), {
      ok: "已登出当前账号",
      label: "登出账号",
    });
  }, [cancelLoginWatch, runAction]);

  const handleFixClashBypass = useCallback(() => {
    void runAction("fix-clash", () => tsApi.fixClashBypass(), {
      label: "修复 Clash 绕过",
    });
  }, [runAction]);

  const handleReauth = useCallback(
    (srv?: string) => {
      toast.message("正在发起重新验证请求…");
      void (async () => {
        const res = await runAction("auth-reauth", () => tsApi.forceReauth(srv), {
          label: "重新验证身份",
        });
        if (!res) return;
        if (res.authUrl) setPendingAuthUrl(res.authUrl);
        if (res.alreadyLoggedIn) {
          setPendingAuthUrl("");
          toast.success(res.message);
        } else if (res.browserOpened) {
          toast.success(res.message);
        } else {
          toast.warning(res.message);
        }
      })();
    },
    [runAction, setPendingAuthUrl],
  );

  const handleSetExit = useCallback(
    (t: string | null) => {
      void runAction("set-exit", () => tsApi.setExitNode(t), {
        ok: t
          ? t === "auto:any"
            ? "已切换为自动选择出口节点"
            : `已将出口节点设为 ${t}`
          : "已清除出口节点（恢复本机直出）",
        label: "切换出口节点",
      });
    },
    [runAction],
  );

  const handleUseExitFromDevices = useCallback(
    (t: string) => {
      void runAction("set-exit", () => tsApi.setExitNode(t), {
        ok: `已将出口节点切换为 ${t}`,
        label: "设置出口节点",
      });
    },
    [runAction],
  );

  const handleFileSend = useCallback(
    (paths: string[], target: string) =>
      runAction("file-send", () => tsApi.fileSend(paths, target), {
        label: "发送文件",
        rethrow: true,
      }),
    [runAction],
  );

  const handleFileReceive = useCallback(
    (dir: string, conflict: string) =>
      runAction("file-receive", () => tsApi.fileReceive(dir, conflict), {
        label: "收取文件",
        rethrow: true,
      }),
    [runAction],
  );

  const handleServeStatus = useCallback(() => tsApi.serveStatus(), []);

  const handleServePublish = useCallback(
    (
      target: string,
      path: string,
      funnel: boolean,
      listenPort?: string,
      protocol?: string,
    ) =>
      runAction(
        "serve-publish",
        () =>
          tsApi.servePublish(target, path, funnel, listenPort, protocol),
        {
          ok: funnel
            ? "已创建公网暴露 (Funnel) 映射"
            : "已创建组网服务分享 (Serve) 映射",
          label: "创建服务映射",
          rethrow: true,
        },
      ),
    [runAction],
  );

  const handleServeRemove = useCallback(
    (listenPort: string, protocol: string, path: string, funnel: boolean) =>
      runAction(
        "serve-remove",
        () => tsApi.serveRemove(listenPort, protocol, path, funnel),
        {
          ok: "已停用该条服务映射",
          label: "停用服务映射",
          rethrow: true,
        },
      ),
    [runAction],
  );

  const handleServeReset = useCallback(
    (funnel: boolean) =>
      runAction("serve-reset", () => tsApi.serveReset(funnel), {
        ok: funnel
          ? "已清空全部公网暴露 (Funnel) 映射"
          : "已清空全部组网服务分享 (Serve) 映射",
        label: "清空服务映射",
        rethrow: true,
      }),
    [runAction],
  );

  const openAdminConsole = useCallback(() => {
    const url = status?.adminUrl || "https://login.tailscale.com/admin/machines";
    void safeOpenUrl(url).catch((e) =>
      toast.error(e instanceof Error ? e.message : String(e)),
    );
  }, [status?.adminUrl]);

  const openCommand = useCallback(() => setCommandOpen(true), []);

  const isRunning = status?.backendState === "Running";
  const effectiveAuthUrl = status?.authUrl || pendingAuthUrl || "";
  const peerOnlineCount = useMemo(
    () => (status?.peers || []).filter((p) => p.online).length,
    [status?.peers],
  );
  const directPlusRelay =
    (status?.pathSummary.direct ?? 0) + (status?.pathSummary.peerRelay ?? 0);
  const derpCount = status?.pathSummary.derp ?? 0;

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
        onOpenCommand={openCommand}
        pending={navPending}
        rxBps={telemetry.rxBps}
        txBps={telemetry.txBps}
        connected={isRunning}
        directCount={directPlusRelay}
        derpCount={derpCount}
        peerOnlineCount={peerOnlineCount}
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
            onFixClash={handleFixClashBypass}
            fixingClash={pendingAction === "fix-clash"}
          />
        ) : null}

        <KernelBanner
          status={status}
          kernel={kernel}
          pendingAction={pendingAction}
          initializing={!initialized}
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
          initializing={!initialized}
          authUrl={effectiveAuthUrl}
          deviceFilterPreset={deviceFilterPreset}
          onFilterChange={setDeviceFilterPreset}
          onDrillDevices={drillDevices}
          onInspectPeer={setInspectedPeer}
          onNavigate={goPage}
          onRefresh={handleManualRefresh}
          onToggleRunning={handleToggleRunning}
          onConnect={handleConnect}
          onStartKernel={startKernel}
          onStopKernel={stopKernel}
          onLogin={browserLogin}
          onLogout={handleLogout}
          onReauth={handleReauth}
          onOpenAdmin={openAdminConsole}
          onSetExit={handleSetExit}
          onUseExitFromDevices={handleUseExitFromDevices}
          onPref={handleSetPref}
          onStringPref={handleSetStringPref}
          onFileSend={handleFileSend}
          onFileReceive={handleFileReceive}
          onServeStatus={handleServeStatus}
          onServePublish={handleServePublish}
          onServeRemove={handleServeRemove}
          onServeReset={handleServeReset}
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
        onUseExit={handleUseExitFromDevices}
        onNavigate={goPage}
        onRefresh={handleManualRefresh}
      />

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        running={isRunning}
        peers={status?.peers || EMPTY_PEERS}
        onNavigate={goPage}
        onInspectPeer={setInspectedPeer}
        onRefresh={handleManualRefresh}
        onToggleConnect={() =>
          void runAction(
            "toggle-running",
            () => tsApi.setRunning(!isRunning),
            {
              ok: !isRunning ? undefined : "已断开组网连接",
              label: !isRunning ? "连接组网" : "断开组网",
            },
          )
        }
      />

      <Toaster position="top-center" />
    </>
  );
}
