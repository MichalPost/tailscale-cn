import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import { pickDirectory } from "@/lib/desktop";
import { tsApi, type DriveShareView } from "@/lib/tailscale";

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

  return (
    <div className="mx-auto max-w-3xl space-y-4 motion-safe:animate-fade-in">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">文件夹共享</h1>
          <p className="text-sm text-muted-foreground">
            Taildrive：把本机目录共享给组网内设备（开源内核{" "}
            <code className="text-xs">tailscale drive</code>）
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={loading || busy} onClick={() => void refresh()}>
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          刷新
        </Button>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">新建共享</CardTitle>
          <CardDescription>共享名仅限小写字母、下划线、括号与空格</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>共享名</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="photos" />
            </div>
            <div className="space-y-1.5">
              <Label>本地路径</Label>
              <div className="flex gap-1">
                <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder="D:\share" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void pickDirectory().then((d) => {
                      if (d) setPath(d);
                    })
                  }
                >
                  <FolderOpen />
                </Button>
              </div>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={busy || loading || !name.trim() || !path.trim()}
            onClick={() =>
              void (async () => {
                try {
                  await tsApi.driveShare(name.trim(), path.trim());
                  toast.success("已共享");
                  setName("");
                  setPath("");
                  await refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              })()
            }
          >
            共享
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">当前共享</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {list.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无共享目录。</p>
          ) : (
            list.map((s) => (
              <div
                key={s.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5"
              >
                <div>
                  <div className="font-medium">{s.name}</div>
                  <p className="font-mono text-[11px] text-muted-foreground break-all">
                    {s.path}
                    {s.asUser ? ` · as ${s.asUser}` : ""}
                  </p>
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
                        toast.error(e instanceof Error ? e.message : String(e));
                      }
                    })()
                  }
                >
                  <Trash2 />
                  取消
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
