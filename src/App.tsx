import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell, type PageId } from "@/components/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { AboutPage } from "@/pages/AboutPage";
import { AccountPage } from "@/pages/AccountPage";
import { DevicesPage } from "@/pages/DevicesPage";
import { ExitPage } from "@/pages/ExitPage";
import { NetworkPage } from "@/pages/NetworkPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { PrefsPage } from "@/pages/PrefsPage";
import { tsApi, type StatusView } from "@/lib/tailscale";

export default function App() {
  const [page, setPage] = useState<PageId>("overview");
  const [status, setStatus] = useState<StatusView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await tsApi.status());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 10000);
    return () => window.clearInterval(t);
  }, [refresh]);

  const wrap = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const accountHint = status?.account.loginName || status?.account.displayName;

  return (
    <>
      <AppShell
        page={page}
        onPage={setPage}
        footer={
          accountHint ? (
            <p className="truncate text-[11px] text-muted-foreground" title={accountHint}>
              {accountHint}
            </p>
          ) : null
        }
      >
        {page === "overview" ? (
          <OverviewPage
            status={status}
            busy={busy}
            error={error}
            onRefresh={() => void refresh()}
            onToggle={(want) =>
              void wrap(() => tsApi.setRunning(want), want ? "已连接" : "已断开")
            }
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
          />
        ) : null}
        {page === "exit" ? (
          <ExitPage
            status={status}
            busy={busy}
            onSetExit={(t) =>
              void wrap(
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
          />
        ) : null}
        {page === "network" ? (
          <NetworkPage
            status={status}
            busy={busy}
            onPref={(flag, value) =>
              void wrap(() => tsApi.setPref(flag, value), `已设置 ${flag}`)
            }
          />
        ) : null}
        {page === "prefs" ? (
          <PrefsPage
            status={status}
            busy={busy}
            onPref={(flag, value) =>
              void wrap(() => tsApi.setPref(flag, value), `已设置 ${flag}`)
            }
          />
        ) : null}
        {page === "account" ? (
          <AccountPage
            status={status}
            busy={busy}
            onLogin={() => void wrap(() => tsApi.login(), "已发起登录")}
            onLogout={() => void wrap(() => tsApi.logout(), "已登出")}
          />
        ) : null}
        {page === "about" ? <AboutPage status={status} /> : null}
      </AppShell>
      <Toaster richColors position="top-center" />
    </>
  );
}
