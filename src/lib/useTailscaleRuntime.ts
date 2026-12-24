import { syncDynamicTrayIcon } from "@/lib/trayIconBadge";
import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { toast } from "sonner";
import type { PageId } from "@/components/AppShell";
import { PAGE_IDS } from "@/components/PageRouter";
import { getStoredShortcutEnabled, notify } from "@/lib/desktop";
import { redactDiagnosticText } from "@/lib/errorReport";
import {
  backendStateLabel,
  isTauriRuntime,
  keyExpiryLabel,
  structuralStatusSignature,
  tsApi,
  type KernelInfo,
  type StatusView,
} from "@/lib/tailscale";
import {
  TelemetryRollingBuffer,
  type TelemetrySnapshot,
} from "@/lib/telemetry";

function kernelSignature(k: KernelInfo | null): string {
  if (!k) return "null";
  return [
    k.bundled ? 1 : 0,
    k.ready ? 1 : 0,
    k.serviceOurs ? 1 : 0,
    k.wintunPresent ? 1 : 0,
    k.firewallReady ? 1 : 0,
    k.localApiFast ? 1 : 0,
    k.versionFile,
    k.serviceImage,
    k.detail,
  ].join("|");
}

const EMPTY_TELEMETRY: TelemetrySnapshot = {
  rxBps: 0,
  txBps: 0,
  totalRxBytes: 0,
  totalTxBytes: 0,
  peerRates: {},
  samples: [],
};

const KERNEL_POLL_INTERVAL_MS = 60_000;

export function useTailscaleRuntime(goPage: (next: PageId) => void) {
  const [status, setStatus] = useState<StatusView | null>(null);
  const [kernel, setKernel] = useState<KernelInfo | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(EMPTY_TELEMETRY);
  const [derpNames, setDerpNames] = useState<Record<string, string>>({});
  const [waitingFilesCount, setWaitingFilesCount] = useState(0);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [pendingAuthUrl, setPendingAuthUrl] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState("出错了");
  const [errorAction, setErrorAction] = useState<string>("—");

  const telemetryBuffer = useRef(new TelemetryRollingBuffer());
  const derpFetched = useRef(false);
  const lastBackend = useRef<string | null>(null);
  const lastStatusSig = useRef<string>("null");
  const lastKernelSig = useRef<string>("null");
  const lastKernelCheckAt = useRef<number>(0);
  const windowVisible = useRef<boolean>(true);
  const expiryNotified = useRef(false);
  const refreshSeq = useRef(0);
  const inFlightRefresh = useRef<Promise<void> | null>(null);
  const loginRunId = useRef(0);

  const reportError = useCallback(
    (message: string, opts?: { title?: string; action?: string }) => {
      setError(message);
      setErrorTitle(opts?.title || "操作失败");
      setErrorAction(opts?.action || "—");
    },
    [],
  );

  const dismissError = useCallback(() => setError(null), []);

  const refresh = useCallback(
    async (opts?: { silent?: boolean; forceKernel?: boolean }) => {
      const silent = opts?.silent ?? false;
      if (silent && inFlightRefresh.current) {
        return inFlightRefresh.current;
      }
      if (!silent) {
        setManualRefreshing(true);
        setError(null);
      }

      const seq = ++refreshSeq.current;
      const now = Date.now();
      const shouldPollKernel =
        !silent ||
        opts?.forceKernel === true ||
        lastKernelSig.current === "null" ||
        now - lastKernelCheckAt.current >= KERNEL_POLL_INTERVAL_MS;

      const job = (async () => {
        try {
          const [info, next, waiting] = await Promise.all([
            shouldPollKernel
              ? tsApi
                  .kernelInfo()
                  .then((k) => {
                    lastKernelCheckAt.current = Date.now();
                    return k;
                  })
                  .catch(() => null)
              : Promise.resolve<KernelInfo | null>(null),
            tsApi.status().catch(() => null),
            tsApi.waitingFiles().catch(() => []),
          ]);
          if (seq !== refreshSeq.current) return;

          setWaitingFilesCount((prev) =>
            prev === waiting.length ? prev : waiting.length,
          );

          if (info) {
            const kSig = kernelSignature(info);
            if (kSig !== lastKernelSig.current) {
              lastKernelSig.current = kSig;
              setKernel(info);
            }
          }

          if (!next) {
            if (!silent) {
              reportError(
                info?.detail ||
                  "暂未读取到本机组网状态。可点击顶栏「启动服务」拉起组网服务。",
                { title: "组网服务未就绪", action: "刷新状态" },
              );
            }
            lastStatusSig.current = "null";
            setStatus(null);
            setTelemetry(telemetryBuffer.current.reset());
            return;
          }

          setTelemetry(telemetryBuffer.current.ingest(next));
          void syncDynamicTrayIcon(next);
          if (next.backendState === "Running" && !next.prefs.loggedOut) {
            setPendingAuthUrl("");
          }

          if (!derpFetched.current && next.backendState === "Running") {
            derpFetched.current = true;
            tsApi
              .derpMap()
              .then((m) => {
                if (Object.keys(m).length > 0) setDerpNames(m);
              })
              .catch(() => {
                derpFetched.current = false;
              });
          }

          if (
            lastBackend.current &&
            lastBackend.current !== next.backendState
          ) {
            void notify(
              "TailCN",
              next.backendState === "Running"
                ? "已连接到组网"
                : `当前状态：${backendStateLabel(next.backendState)}`,
            );
          }
          lastBackend.current = next.backendState;

          const exp = keyExpiryLabel(next.selfKeyExpiry, next.selfExpired);
          if (exp && !expiryNotified.current) {
            expiryNotified.current = true;
            void notify("本机密钥提醒", exp);
          }

          const sig = structuralStatusSignature(next);
          if (sig !== lastStatusSig.current) {
            lastStatusSig.current = sig;
            setStatus(next);
          }
          if (!silent) setError(null);
        } catch (e) {
          if (seq !== refreshSeq.current) return;
          void syncDynamicTrayIcon(null);
          if (!silent) {
            const msg = e instanceof Error ? e.message : String(e);
            reportError(msg, { title: "无法读取组网状态", action: "刷新状态" });
          }
        } finally {
          if (!silent) setManualRefreshing(false);
        }
      })();

      inFlightRefresh.current = job;
      try {
        await job;
      } finally {
        if (inFlightRefresh.current === job) {
          inFlightRefresh.current = null;
        }
      }
    },
    [reportError],
  );

  // 可见性 + 托盘驻留双感知自适应轮询：关窗驻留托盘时 IPC 轮询降至 0 次/分钟！
  useEffect(() => {
    let disposed = false;
    let timer: number | null = null;

    const isActivelyVisible = () =>
      !disposed && !document.hidden && windowVisible.current;

    const schedule = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
      if (!isActivelyVisible()) return;
      timer = window.setInterval(() => {
        if (isActivelyVisible()) void refresh({ silent: true });
      }, 4000);
    };

    const onVisChange = () => {
      if (isActivelyVisible()) {
        void refresh({ silent: true });
      }
      schedule();
    };

    let unlistenWinVis: (() => void) | null = null;

    void (async () => {
      if (isTauriRuntime()) {
        unlistenWinVis = await listen<boolean>("window-visibility", (ev) => {
          windowVisible.current = ev.payload;
          onVisChange();
        });
        const wantShortcut = await getStoredShortcutEnabled();
        if (!wantShortcut) {
          await tsApi.setShortcutEnabled(false).catch(() => {});
        }
      }
      await tsApi.wakeKernel().catch(() => null);
      if (!disposed) {
        try {
          await refresh({ silent: !isTauriRuntime(), forceKernel: true });
        } finally {
          if (!disposed) setInitialized(true);
        }
        schedule();
      }
    })();

    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      disposed = true;
      loginRunId.current += 1;
      if (timer !== null) window.clearInterval(timer);
      if (unlistenWinVis) unlistenWinVis();
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let disposed = false;
    const unsubs: Array<() => void> = [];

    void (async () => {
      const u1 = await listen<string>("tray-navigate", (ev) => {
        windowVisible.current = true;
        if (PAGE_IDS.includes(ev.payload as PageId)) {
          goPage(ev.payload as PageId);
        }
      });
      if (disposed) {
        u1();
        return;
      }
      unsubs.push(u1);

      const u2 = await listen("tray-refresh", () => {
        if (windowVisible.current) {
          void refresh({ silent: true, forceKernel: true });
        }
      });
      if (disposed) {
        u2();
        return;
      }
      unsubs.push(u2);
    })();

    return () => {
      disposed = true;
      while (unsubs.length) {
        unsubs.pop()?.();
      }
    };
  }, [goPage, refresh]);

  const runAction = useCallback(
    async <T,>(
      key: string,
      fn: () => Promise<T>,
      opts?: { ok?: string; label?: string; rethrow?: boolean; forceKernel?: boolean },
    ): Promise<T | undefined> => {
      setPendingAction(key);
      setError(null);
      try {
        const out = await fn();
        if (opts?.ok) {
          toast.success(opts.ok);
        } else if (typeof out === "string" && out.trim()) {
          const msg = redactDiagnosticText(out.trim()).slice(0, 260);
          if (msg.startsWith("已连接") || msg.startsWith("已完成")) {
            toast.success(msg);
          } else {
            toast.message(msg);
          }
        }
        await refresh({ silent: true, forceKernel: opts?.forceKernel });
        return out;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        reportError(msg, {
          title: opts?.label ? `${opts.label}失败` : "操作失败",
          action: opts?.label || opts?.ok || key,
        });
        toast.error(redactDiagnosticText(msg).slice(0, 180));
        if (opts?.rethrow) throw e;
        return undefined;
      } finally {
        setPendingAction((cur) => (cur === key ? null : cur));
      }
    },
    [refresh, reportError],
  );

  const browserLogin = useCallback(
    (loginServer?: string) => {
      const runId = ++loginRunId.current;
      toast.message("正在向组网服务请求浏览器登录链接…");
      void (async () => {
        const res = await runAction(
          "auth-login",
          () => tsApi.login(loginServer),
          { label: "浏览器登录" },
        );
        if (!res || runId !== loginRunId.current) return;
        if (res.authUrl) {
          setPendingAuthUrl(res.authUrl);
        }
        if (res.alreadyLoggedIn) {
          setPendingAuthUrl("");
          toast.success(res.message);
          return;
        }
        if (res.browserOpened) {
          toast.success(res.message);
        } else {
          toast.warning(res.message);
        }

        for (let i = 0; i < 75; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          if (runId !== loginRunId.current) return;
          const s = await tsApi.status().catch(() => null);
          if (!s || runId !== loginRunId.current) continue;
          lastBackend.current = s.backendState;
          lastStatusSig.current = structuralStatusSignature(s);
          setStatus(s);
          if (s.backendState === "Running" && !s.prefs.loggedOut) {
            setPendingAuthUrl("");
            toast.success("登录验证完成，本机已加入组网");
            return;
          }
        }
      })();
    },
    [runAction],
  );

  const cancelLoginWatch = useCallback(() => {
    loginRunId.current += 1;
    setPendingAuthUrl("");
  }, []);

  return {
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
    actionBusy: pendingAction !== null,
    error,
    errorTitle,
    errorAction,
    dismissError,
    refresh,
    runAction,
    browserLogin,
    cancelLoginWatch,
  };
}
