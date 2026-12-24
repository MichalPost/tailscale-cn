import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Cloud,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Users,
} from "lucide-react";
import { TrayExitTab, TrayQuickControlTab } from "@/components/tray/TrayExitAndToggles";
import { TrayHeroHeader } from "@/components/tray/TrayHeroHeader";
import { TrayPeersTab } from "@/components/tray/TrayPeersTab";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PageId } from "@/lib/pages";
import { isTauriRuntime, ts } from "@/lib/tailscale";
import type {
  BoolPrefFlag,
  PeerView,
  QuickConnectKind,
  StatusView,
} from "@/lib/tailscaleTypes";
import { TelemetryRollingBuffer, type TelemetrySnapshot } from "@/lib/telemetry";
import { syncDynamicTrayIcon } from "@/lib/trayIconBadge";
import { cn } from "@/lib/utils";

type TrayTabId = "peers" | "exit" | "quick";

const EMPTY_TELEMETRY: TelemetrySnapshot = {
  rxBps: 0,
  txBps: 0,
  totalRxBytes: 0,
  totalTxBytes: 0,
  peerRates: {},
  samples: [],
};

export function TrayFlyoutApp() {
  const [status, setStatus] = useState<StatusView | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(EMPTY_TELEMETRY);
  const [tab, setTab] = useState<TrayTabId>("peers");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [busyPeerId, setBusyPeerId] = useState<string | null>(null);
  const [punchFeedback, setPunchFeedback] = useState<string | null>(null);
  const [loginAuthUrl, setLoginAuthUrl] = useState("");
  const [peerFeedback, setPeerFeedback] = useState<Record<string, string>>({});
  const [confirmQuit, setConfirmQuit] = useState(false);

  const visibleRef = useRef<boolean>(!isTauriRuntime() && !document.hidden);
  const telemetryBuf = useRef(new TelemetryRollingBuffer());

  const fetchStatus = useCallback(async (showSpinner = false) => {
    if (!isTauriRuntime()) return;
    if (showSpinner) setBusyKey("refresh");
    try {
      const next = await ts.status();
      setStatus(next);
      setTelemetry(telemetryBuf.current.ingest(next));
      void syncDynamicTrayIcon(next);
      if (next.backendState === "Running" && !next.prefs.loggedOut) {
        setLoginAuthUrl("");
      }
    } catch {
      setStatus(null);
      void syncDynamicTrayIcon(null);
    } finally {
      if (showSpinner) setBusyKey(null);
    }
  }, []);

  // 仅在托盘浮窗展开可见时启动 3.5s 轻量轮询；收起隐藏时彻底休眠至 0 次/分 IPC
  useEffect(() => {
    let disposed = false;
    let timer: number | null = null;

    const reschedule = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
      if (!disposed && visibleRef.current && !document.hidden) {
        timer = window.setInterval(() => {
          if (visibleRef.current && !document.hidden) {
            void fetchStatus(false);
          }
        }, 3500);
      }
    };

    const unsubs: Array<() => void> = [];
    void (async () => {
      if (visibleRef.current) {
        await fetchStatus(false);
      }
      if (!isTauriRuntime() || disposed) return;

      const uVis = await listen<boolean>("tray-visibility", (ev) => {
        visibleRef.current = ev.payload;
        setConfirmQuit(false);
        if (ev.payload) {
          void fetchStatus(false);
        }
        reschedule();
      });
      unsubs.push(uVis);

      const uRef = await listen("tray-refresh", () => {
        if (visibleRef.current) {
          void fetchStatus(false);
        }
      });
      unsubs.push(uRef);
      reschedule();
    })();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isTauriRuntime()) {
        void ts.trayHide();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      disposed = true;
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown);
      while (unsubs.length > 0) {
        unsubs.pop()?.();
      }
    };
  }, [fetchStatus]);

  const runTask = useCallback(
    async (key: string, fn: () => Promise<unknown>) => {
      setBusyKey(key);
      try {
        await fn();
        await fetchStatus(false);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setPunchFeedback(msg.slice(0, 72));
      } finally {
        setBusyKey(null);
      }
    },
    [fetchStatus],
  );

  const handleLogin = useCallback(async () => {
    setBusyKey("login");
    setPunchFeedback("正在获取登录链接…");
    try {
      const res = await ts.login();
      if (res.authUrl) setLoginAuthUrl(res.authUrl);
      if (res.alreadyLoggedIn) setLoginAuthUrl("");
      setPunchFeedback(res.message);
      await fetchStatus(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setPunchFeedback(msg.slice(0, 120));
    } finally {
      setBusyKey(null);
    }
  }, [fetchStatus]);

  const handleOpenPage = useCallback((page?: PageId | null) => {
    if (!isTauriRuntime()) return;
    void ts.trayNavigate(page ?? "overview");
  }, []);

  const handleBatchDirect = useCallback(async () => {
    setBusyKey("batch-direct");
    setPunchFeedback("正在并发发起 Disco 打洞握手…");
    try {
      const rep = await ts.batchUpgradeDirect();
      setPunchFeedback(
        rep.upgradedCount > 0
          ? `已成功将 ${rep.upgradedCount}/${rep.totalAttempted} 台节点升级为直连`
          : `已尝试 ${rep.totalAttempted} 台节点打洞，建议打开直连攻坚查看 NAT 破局方案`,
      );
      await fetchStatus(false);
    } catch (e) {
      setPunchFeedback(
        (e instanceof Error ? e.message : String(e)).slice(0, 68),
      );
    } finally {
      setBusyKey(null);
    }
  }, [fetchStatus]);

  const handleUpgradePeer = useCallback(
    async (peer: PeerView) => {
      const ip = peer.ips[0];
      if (!ip) return;
      setBusyPeerId(peer.id);
      try {
        const res = await ts.upgradePeerDirect(ip);
        setPeerFeedback((prev) => ({
          ...prev,
          [peer.id]: res.upgradedToDirect
            ? res.bestLatencyMs != null
              ? `已切直连 (${res.bestLatencyMs.toFixed(1)}ms)`
              : "已切直连"
            : res.afterPath === "peer-relay"
              ? "走节点中继"
              : "仍受限于对称 NAT",
        }));
        await fetchStatus(false);
      } catch {
        setPeerFeedback((prev) => ({ ...prev, [peer.id]: "打洞超时" }));
      } finally {
        setBusyPeerId(null);
      }
    },
    [fetchStatus],
  );

  const handlePingPeer = useCallback(async (peer: PeerView) => {
    const ip = peer.ips[0];
    if (!ip) return;
    setBusyPeerId(peer.id);
    try {
      const res = await ts.pingDetailed(ip);
      setPeerFeedback((prev) => ({
        ...prev,
        [peer.id]:
          res.latencyMs != null && res.latencyMs > 0
            ? `${res.latencyMs.toFixed(1)} ms`
            : "已响应",
      }));
    } catch {
      setPeerFeedback((prev) => ({ ...prev, [peer.id]: "探测超时" }));
    } finally {
      setBusyPeerId(null);
    }
  }, []);

  const handleQuickConnect = useCallback(
    (kind: QuickConnectKind, target: string) => {
      void ts.quickConnect(kind, target).catch((e) => {
        setPunchFeedback(
          (e instanceof Error ? e.message : String(e)).slice(0, 64),
        );
      });
    },
    [],
  );

  const onlineCount = (status?.peers ?? []).filter((p) => p.online).length;
  const activeExit = Boolean(
    status?.prefs.exitNodeId ||
      status?.prefs.exitNodeIp ||
      status?.peers.some((p) => p.exitNode),
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden border border-border/90 bg-background text-foreground select-none">
      <TrayHeroHeader
        status={status}
        telemetry={telemetry}
        busyKey={busyKey}
        punchFeedback={punchFeedback}
        authUrl={loginAuthUrl || status?.authUrl || ""}
        onToggleRunning={(want) =>
          void runTask("toggle", () => ts.setRunning(want))
        }
        onWakeService={() =>
          void runTask("wake", async () => {
            await ts.ensureKernel();
          })
        }
        onLogin={() => void handleLogin()}
        onRefresh={() => void fetchStatus(true)}
        onBatchDirect={() => void handleBatchDirect()}
        onOpenPage={handleOpenPage}
      />

      {/* 三段式胶囊导航栏 */}
      <div className="shrink-0 border-b border-border/75 bg-muted/35 px-3.5 py-1.5">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-0.5">
          {(
            [
              { id: "peers", label: `在线节点 (${onlineCount})` },
              { id: "exit", label: activeExit ? "出口分流 · 开" : "出口分流" },
              { id: "quick", label: "快捷控制" },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              variant={tab === item.id ? "secondary" : "ghost"}
              size="xs"
              onClick={() => setTab(item.id)}
              className={cn(
                "h-6 rounded-md text-[11.5px] font-medium",
                tab === item.id &&
                  "bg-card text-foreground shadow-xs hover:bg-card",
              )}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      {/* 主交互视图区 */}
      {tab === "peers" && (
        <TrayPeersTab
          peers={status?.peers ?? []}
          running={status?.backendState === "Running"}
          busyPeerId={busyPeerId}
          peerFeedback={peerFeedback}
          onUpgradeDirect={(p) => void handleUpgradePeer(p)}
          onPingPeer={(p) => void handlePingPeer(p)}
          onQuickConnect={handleQuickConnect}
          onOpenPage={(p) => handleOpenPage(p)}
        />
      )}

      {tab === "exit" && (
        <TrayExitTab
          status={status}
          busyKey={busyKey}
          onSelectExitNode={(target) =>
            void runTask("exit", () => ts.setExitNode(target))
          }
          onAutoExitNode={() =>
            void runTask("exit-auto", () =>
              ts.setStringPref("exit-node", "auto:any"),
            )
          }
          onTogglePref={(flag: BoolPrefFlag, next: boolean) =>
            void runTask(`pref-${flag}`, () => ts.setPref(flag, next))
          }
          onOpenPage={(p) => handleOpenPage(p)}
        />
      )}

      {tab === "quick" && (
        <TrayQuickControlTab
          status={status}
          busyKey={busyKey}
          onTogglePref={(flag: BoolPrefFlag, next: boolean) =>
            void runTask(`pref-${flag}`, () => ts.setPref(flag, next))
          }
          onWakeService={() =>
            void runTask("wake", () => ts.ensureKernel())
          }
          onStopService={() =>
            void runTask("stop-svc", () => ts.stopKernel())
          }
          onOpenPage={(p) => handleOpenPage(p)}
        />
      )}

      {/* 底部常驻动作底座 */}
      <footer className="flex shrink-0 items-center justify-between gap-1.5 border-t border-border/80 bg-card/75 px-3.5 py-2">
        <Button
          variant="outline"
          size="xs"
          onClick={() => handleOpenPage("overview")}
          className="gap-1.5 px-2.5"
        >
          <LayoutDashboard className="size-3.5 text-primary" />
          <span>打开主控制台</span>
          <Kbd className="ml-0.5">Alt+Shift+T</Kbd>
        </Button>

        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => handleOpenPage("profiles")}
                aria-label="多账号身份切换"
              >
                <Users className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>多账号身份切换</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => handleOpenPage("cloud")}
                aria-label="云端管理工作台"
              >
                <Cloud className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>云端治理工作台</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() =>
                  void openUrl(
                    status?.adminUrl ||
                      "https://login.tailscale.com/admin/machines",
                  )
                }
                aria-label="打开网页管理后台"
              >
                <ExternalLink className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>打开网页管理后台</TooltipContent>
          </Tooltip>

          {confirmQuit ? (
            <Button
              variant="destructive"
              size="xs"
              onClick={() => void ts.trayQuit()}
              className="ml-0.5 h-6 px-2 text-[11px]"
            >
              确认退出
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setConfirmQuit(true)}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="退出 TailCN"
                >
                  <LogOut className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>退出 TailCN 客户端</TooltipContent>
            </Tooltip>
          )}
        </div>
      </footer>
    </div>
  );
}
