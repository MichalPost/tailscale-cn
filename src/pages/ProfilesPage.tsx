import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { tsApi, type ProfileView } from "@/lib/tailscale";

export function ProfilesPage({
  busy,
  onAfterSwitch,
}: {
  busy: boolean;
  onAfterSwitch: () => void;
}) {
  const [list, setList] = useState<ProfileView[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setList(await tsApi.listProfiles());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 motion-safe:animate-fade-in">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">账号切换</h1>
          <p className="text-sm text-muted-foreground">
            本机可保存多个组网账号，快速切换（对应开源内核{" "}
            <code className="text-xs">tailscale switch</code>）
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={loading || busy} onClick={() => void refresh()}>
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          刷新
        </Button>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本地档案</CardTitle>
          <CardDescription>切换不会删除云端账号；移除仅清掉本机档案</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {list.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无档案。请先登录。</p>
          ) : (
            list.map((p) => (
              <div
                key={p.id}
                className={
                  p.selected
                    ? "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2.5 ring-1 ring-primary/20"
                    : "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5"
                }
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    {p.nickname || p.account || p.id}
                    {p.selected ? <Badge>当前</Badge> : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {p.account || "—"} · {p.tailnet || "—"} · id {p.id}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || loading || p.selected}
                    onClick={() =>
                      void (async () => {
                        try {
                          await tsApi.switchProfile(p.id);
                          toast.success("已切换账号");
                          await refresh();
                          onAfterSwitch();
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : String(e));
                        }
                      })()
                    }
                  >
                    切换
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy || loading || p.selected}
                    onClick={() =>
                      void (async () => {
                        try {
                          await tsApi.removeProfile(p.id);
                          toast.success("已移除本机档案");
                          await refresh();
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : String(e));
                        }
                      })()
                    }
                  >
                    <Trash2 />
                    移除
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
