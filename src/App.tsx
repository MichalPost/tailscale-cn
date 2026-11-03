import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { AppShell, type PageId } from "@/components/AppShell";
import { ErrorReportCard } from "@/components/ErrorReportCard";
import { KernelBanner } from "@/components/KernelBanner";
import { PageFallback } from "@/components/PageFallback";
import { Toaster } from "@/components/ui/sonner";
import { notify } from "@/lib/desktop";
import {
  backendStateLabel,
  keyExpiryLabel,
  tsApi,
  type KernelInfo,
  type StatusView,
} from "@/lib/tailscale";

const OverviewPage = lazy(() =>
  import("@/pages/OverviewPage").then((m) => ({ default: m.OverviewPage })),
);
const DevicesPage = lazy(() =>
  import("@/pages/DevicesPage").then((m) => ({ default: m.DevicesPage })),
);
const ExitPage = lazy(() =>
  import("@/pages/ExitPage").then((m) => ({ default: m.ExitPage })),
);
const NetworkPage = lazy(() =>
  import("@/pages/NetworkPage").then((m) => ({ default: m.NetworkPage })),
);
const PrefsPage = lazy(() =>
  import("@/pages/PrefsPage").then((m) => ({ default: m.PrefsPage })),
);
const FilesPage = lazy(() =>
  import("@/pages/FilesPage").then((m) => ({ default: m.FilesPage })),
);
const DrivePage = lazy(() =>
  import("@/pages/DrivePage").then((m) => ({ default: m.DrivePage })),
);
const ServePage = lazy(() =>
  import("@/pages/ServePage").then((m) => ({ default: m.ServePage })),
);
const ToolsPage = lazy(() =>
  import("@/pages/ToolsPage").then((m) => ({ default: m.ToolsPage })),
);
const ProfilesPage = lazy(() =>
  import("@/pages/ProfilesPage").then((m) => ({ default: m.ProfilesPage })),
);
const CloudPage = lazy(() =>
  import("@/pages/CloudPage").then((m) => ({ default: m.CloudPage })),
);
const AccountPage = lazy(() =>
  import("@/pages/AccountPage").then((m) => ({ default: m.AccountPage })),
);
const AboutPage = lazy(() =>
  import("@/pages/AboutPage").then((m) => ({ default: m.AboutPage })),
);

const PAGE_IDS: PageId[] = [
  "overview",
  "devices",
  "exit",
  "network",
  "prefs",
  "files",
  "drive",
  "serve",
  "tools",
  "profiles",
  "cloud",
  "account",
  "about",
];

export default function App() {
  const [page, setPage] = useState<PageId>("overview");
  const [navPending, startNavTransition] = useTransition();
  const [status, setStatus] = useState<StatusView | null>(null);
  const [kernel, setKernel] = useState<KernelInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState("出错了");
  const [errorAction, setErrorAction] = useState<string>("—");
  const lastBackend = useRef<string | null>(null);
  const expiryNotified = useRef(false);

  const reportError = useCallback(
    (message: string, opts?: { title?: string; action?: string }) => {
      setError(message);
      setErrorTitle(opts?.title || "出错了");
      setErrorAction(opts?.action || "—");
    },
    [],
  );

  const goPage = useCallback((next: PageId) => {
    startNavTransition(() => {
      setPage(next);
    });
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const info = await tsApi.kernelInfo().catch(() => null);
      setKernel(info);
      const next = await tsApi.status().catch(() => null);
      // Do not auto-wake here: user may have clicked「停止」; start only via banner / 偏好 / 托盘.
      if (!next) {
        throw new Error(
          info?.detail ||
            "读不到组网状态。可在顶栏或「偏好」点「启动」组网服务。",
        );
      }
      if (lastBackend.current && lastBackend.current !== next.backendState) {
        void notify(
          "TailCN",
          next.backendState === "Running"
            ? "已连接到组网"
            : `状态：${backendStateLabel(next.backendState)}`,
        );
      }
      lastBackend.current = next.backendState;
      const exp = keyExpiryLabel(next.selfKeyExpiry, next.selfExpired);
      if (exp && !expiryNotified.current) {
        expiryNotified.current = true;
        void notify("本机密钥提醒", exp);
      }
      setStatus(next);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      reportError(msg, { title: "无法读取组网状态", action: "刷新状态" });
      setStatus(null);
      try {
        setKernel(await tsApi.kernelInfo());
      } catch {
        /* ignore */
      }
    } finally {
      setBusy(false);
    }
  }, [reportError]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Soft-start the shared Windows service before first status read.
      await tsApi.wakeKernel().catch(() => null);
      if (!cancelled) await refresh();
    })();
    const t = window.setInterval(() => void refresh(), 10000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [refresh]);

  useEffect(() => {
    let unsubs: Array<() => void> = [];
    void (async () => {
      unsubs.push(
        await listen<string>("tray-navigate", (ev) => {
          if (PAGE_IDS.includes(ev.payload as PageId)) {
            goPage(ev.payload as PageId);
          }
        }),
      );
      unsubs.push(
        await listen("tray-refresh", () => {
          void refresh();
        }),
      );
    })();
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [goPage, refresh]);

  const wrap = async (
    fn: () => Promise<unknown>,
    ok?: string,
    actionLabel?: string,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const out = await fn();
      if (ok) toast.success(ok);
      else if (typeof out === "string" && out.trim()) {
        toast.message(out.trim().slice(0, 280));
      }
      await refresh();
      return out;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      reportError(msg, {
        title: actionLabel ? `${actionLabel}失败` : "操作失败",
        action: actionLabel || ok || page,
      });
      toast.error(msg.slice(0, 160));
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const browserLogin = useCallback(() => {
    void (async () => {
      await wrap(() => tsApi.login());
      // After browser opens, poll quietly until auth completes (no busy lock).
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const s = await tsApi.status().catch(() => null);
        if (!s) continue;
        setStatus(s);
        if (s.backendState === "Running" && !s.prefs.loggedOut) {
          toast.success("登录成功，已加入组网");
          return;
        }
      }
    })();
  }, []);

  const accountHint = status?.account.loginName || status?.account.displayName;

  return (
    <>
      <AppShell
        page={page}
        onPage={goPage}
        pending={navPending}
        footer={
          accountHint ? (
            <p className="truncate text-[11px] text-muted-foreground" title={accountHint}>
              {accountHint}
            </p>
          ) : null
        }
      >
        {error ? (
          <ErrorReportCard
            title={errorTitle}
            message={error}
            page={page}
            action={errorAction}
            kernel={kernel}
            status={status}
            onDismiss={() => setError(null)}
          />
        ) : null}
        <KernelBanner
          status={status}
          kernel={kernel}
          error={null}
          busy={busy}
          onStartKernel={() =>
            void wrap(
              () => tsApi.ensureKernel(),
              "组网服务已启动。若显示「未连接」，请打开「连接」或浏览器登录",
              "启动组网服务",
            )
          }
          onStopKernel={() =>
            void wrap(() => tsApi.stopKernel(), "组网服务已停止", "停止组网服务")
          }
        />
        <Suspense fallback={<PageFallback />}>
          {page === "overview" ? (
            <OverviewPage
              status={status}
              busy={busy}
              error={error}
              kernel={kernel}
              onRefresh={() => refresh()}
              onToggle={(want) =>
                wrap(() => tsApi.setRunning(want), want ? "已连接" : "已断开")
              }
              onEnsureKernel={() =>
                void wrap(
                  () => tsApi.ensureKernel(),
                  "组网服务已启动。若显示「未连接」，请打开「连接」或浏览器登录",
                  "启动组网服务",
                )
              }
              onLogin={browserLogin}
            />
          ) : null}
          {page === "devices" ? (
            <DevicesPage
              status={status}
              busy={busy}
              onPing={(t) =>
                void wrap(async () => {
                  const out = await tsApi.ping(t);
                  toast.message(out.trim() || `已 ping ${t}`);
                })
              }
              onUseExit={(t) =>
                void wrap(() => tsApi.setExitNode(t), `已设置出口 ${t}`)
              }
              onOpenCloud={() => goPage("cloud")}
              onConnect={() =>
                void wrap(() => tsApi.setRunning(true), "已连接", "连接上线")
              }
              onLogin={browserLogin}
            />
          ) : null}
          {page === "exit" ? (
            <ExitPage
              status={status}
              busy={busy}
              onSetExit={(t) =>
                wrap(
                  () => tsApi.setExitNode(t),
                  t ? `已设置出口 ${t}` : "已清除出口",
                )
              }
              onLan={(v) =>
                void wrap(
                  () => tsApi.setPref("exit-node-allow-lan-access", v),
                  "已更新局域网访问",
                )
              }
              onSuggest={() =>
                void wrap(async () => {
                  const out = await tsApi.exitNodeSuggest();
                  toast.message(out.trim() || "已获取推荐");
                  return out;
                })
              }
              onAdvertise={(v) =>
                void wrap(
                  () => tsApi.setPref("advertise-exit-node", v),
                  v ? "已开启本机出口" : "已关闭本机出口",
                )
              }
            />
          ) : null}
          {page === "network" ? (
            <NetworkPage
              status={status}
              busy={busy}
              onPref={(flag, value) =>
                void wrap(() => tsApi.setPref(flag, value), `已设置 ${flag}`)
              }
              onStringPref={(flag, value) =>
                void wrap(() => tsApi.setStringPref(flag, value), `已保存 ${flag}`)
              }
            />
          ) : null}
          {page === "prefs" ? (
            <PrefsPage
              status={status}
              busy={busy}
              kernel={kernel}
              onPref={(flag, value) =>
                void wrap(() => tsApi.setPref(flag, value), `已设置 ${flag}`)
              }
              onStringPref={(flag, value) =>
                void wrap(() => tsApi.setStringPref(flag, value), `已保存 ${flag}`)
              }
              onStartKernel={() =>
                void wrap(
                  () => tsApi.ensureKernel(),
                  "组网服务已启动。若显示「未连接」，请打开「连接」或浏览器登录",
                  "启动组网服务",
                )
              }
              onStopKernel={() =>
                void wrap(
                  () => tsApi.stopKernel(),
                  "组网服务已停止",
                  "停止组网服务",
                )
              }
            />
          ) : null}
          {page === "files" ? (
            <FilesPage
              status={status}
              busy={busy}
              onSend={(paths, target) =>
                void wrap(() => tsApi.fileSend(paths, target), "已发送")
              }
              onReceive={(dir, conflict) =>
                void wrap(() => tsApi.fileReceive(dir, conflict), "已接收")
              }
              onListTargets={() => tsApi.fileTargets()}
            />
          ) : null}
          {page === "drive" ? <DrivePage busy={busy} /> : null}
          {page === "serve" ? (
            <ServePage
              status={status}
              busy={busy}
              onRefresh={() => tsApi.serveStatus()}
              onPublish={(target, path, funnel) =>
                wrap(() => tsApi.servePublish(target, path, funnel))
              }
              onReset={(funnel) =>
                wrap(
                  () => tsApi.serveReset(funnel),
                  funnel ? "已清除公网开放" : "已清除组网分享",
                )
              }
            />
          ) : null}
          {page === "tools" ? (
            <ToolsPage
              status={status}
              busy={busy}
              onPref={(flag, value) =>
                void wrap(() => tsApi.setPref(flag, value), `已设置 ${flag}`)
              }
              onStringPref={(flag, value) =>
                void wrap(() => tsApi.setStringPref(flag, value), `已保存 ${flag}`)
              }
              onNetcheck={async () => {
                setBusy(true);
                try {
                  const out = await tsApi.netcheck();
                  return out;
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : null}
          {page === "profiles" ? (
            <ProfilesPage
              busy={busy}
              onAfterSwitch={() => void refresh()}
            />
          ) : null}
          {page === "cloud" ? <CloudPage /> : null}
          {page === "account" ? (
            <AccountPage
              status={status}
              busy={busy}
              onLogin={browserLogin}
              onLogout={() => void wrap(() => tsApi.logout(), "已登出")}
              onReauth={() => void wrap(() => tsApi.forceReauth())}
              onOpenAdmin={() => {
                const url =
                  status?.adminUrl || "https://login.tailscale.com/admin/machines";
                void openUrl(url).catch((e) =>
                  toast.error(e instanceof Error ? e.message : String(e)),
                );
              }}
              onOpenCloud={() => goPage("cloud")}
            />
          ) : null}
          {page === "about" ? <AboutPage status={status} kernel={kernel} /> : null}
        </Suspense>
      </AppShell>
      <Toaster richColors position="top-center" />
    </>
  );
}
