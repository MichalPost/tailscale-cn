import { useCallback, useEffect, useState } from "react";
import {
  FolderKanban,
  FolderOpen,
  FolderPlus,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pathBaseName, pickDirectory } from "@/lib/desktop";
import { tsApi, type DriveShareView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

/**
 * Taildrive UI aligned with LocalSend's "pick folder → share" clarity.
 * Protocol remains `tailscale drive` (not LocalSend).
 */
export function DrivePage({ busy }: { busy: boolean }) {
  const [list, setList] = useState<DriveShareView[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [path, setPath] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setList(await tsApi.driveList());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pickAndFill = async () => {
    try {
      const d = await pickDirectory("选择要共享的本地文件夹");
      if (!d) return;
      setPath(d);
      if (!name.trim()) {
        const base = pathBaseName(d)
          .toLowerCase()
          .replace(/[^a-z0-9_ ()-]+/g, "_")
          .replace(/^_+|_+$/g, "");
        if (base) setName(base.slice(0, 40));
      }
    } catch (e) {
      toast.error(String(e));
    }
  };

  const doShare = async () => {
    try {
      await tsApi.driveShare(name.trim(), path.trim());
      toast.success("已共享文件夹");
      setName("");
      setPath("");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="@container/drive mx-auto max-w-4xl space-y-4 motion-safe:animate-fade-in">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">文件夹共享</h1>
          <p className="text-sm text-muted-foreground">
            把本机目录挂到组网里给别人用（Taildrive）。选目录 → 起个名字 →
            共享，风格对齐 LocalSend 的「选文件夹再发送」。
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading || busy}
          onClick={() => void refresh()}
        >
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          刷新
        </Button>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">新建共享</CardTitle>
          <CardDescription>
            共享名建议小写字母、数字与下划线；对方在资源管理器 / 挂载点里可见
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!path ? (
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void pickAndFill()}
              className={cn(
                "flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center transition-colors",
                "hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50",
              )}
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FolderPlus className="size-7" />
              </span>
              <span className="text-sm font-medium">选择要共享的文件夹</span>
              <span className="text-[11px] text-muted-foreground">
                点击打开系统目录选择器
              </span>
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-border bg-muted/15 p-4">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  <FolderOpen className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {pathBaseName(path)}
                  </div>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                    {path}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setPath("");
                    setName("");
                  }}
                >
                  重选
                </Button>
              </div>
              <div className="grid gap-3 @sm/drive:grid-cols-[1fr_auto] @sm/drive:items-end">
                <div className="space-y-1.5">
                  <Label>共享名</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="photos"
                  />
                </div>
                <Button
                  type="button"
                  disabled={busy || loading || !name.trim() || !path.trim()}
                  onClick={() => void doShare()}
                >
                  {busy || loading ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <FolderKanban />
                  )}
                  开始共享
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-sm">当前共享</CardTitle>
            <Badge variant="outline">{list.length} 个</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              还没有共享目录。上方选一个文件夹即可。
            </div>
          ) : (
            <div className="grid gap-2 @sm/drive:grid-cols-2">
              {list.map((s) => (
                <div
                  key={s.name}
                  className="flex items-start gap-3 rounded-xl border border-border bg-card px-3 py-3"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    <FolderKanban className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{s.name}</div>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                      {s.path}
                    </p>
                    {s.asUser ? (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        身份 {s.asUser}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy || loading}
                    onClick={() =>
                      void (async () => {
                        try {
                          await tsApi.driveUnshare(s.name);
                          toast.success("已取消共享");
                          await refresh();
                        } catch (e) {
                          toast.error(
                            e instanceof Error ? e.message : String(e),
                          );
                        }
                      })()
                    }
                  >
                    <Trash2 />
                    取消
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
