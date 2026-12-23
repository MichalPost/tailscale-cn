import { useCallback, useEffect, useState } from "react";
import {
  FileArchive,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Inbox,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { SettingRow } from "@/components/console/SettingRow";
import { PeerDeviceGrid } from "@/components/PeerDeviceGrid";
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
import {
  pathBaseName,
  pickDirectory,
  pickFiles,
  pickSendFolder,
} from "@/lib/desktop";
import {
  formatBytes,
  tsApi,
  type StatusView,
  type WaitingFileView,
} from "@/lib/tailscale";

type QueuedItem = {
  path: string;
  isFolder: boolean;
};

type ConflictStrategy = "rename" | "overwrite" | "skip";

const CONFLICT_OPTIONS: ReadonlyArray<{
  value: ConflictStrategy;
  label: string;
}> = [
  { value: "rename", label: "重命名保留" },
  { value: "overwrite", label: "覆盖同名" },
  { value: "skip", label: "跳过同名" },
];

export function FilesPage({
  status,
  busy,
  onSend,
  onReceive,
}: {
  status: StatusView | null;
  busy: boolean;
  onSend: (paths: string[], target: string) => Promise<unknown>;
  onReceive: (dir: string, conflict: string) => Promise<unknown>;
}) {
  const [items, setItems] = useState<QueuedItem[]>([]);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [recvDir, setRecvDir] = useState("");
  const [conflict, setConflict] = useState<ConflictStrategy>("rename");
  const [waiting, setWaiting] = useState<WaitingFileView[]>([]);
  const [checkingInbox, setCheckingInbox] = useState(false);
  const [autoReceive, setAutoReceive] = useState(false);

  const loadWaiting = useCallback(async () => {
    setCheckingInbox(true);
    try {
      const list = await tsApi.waitingFiles();
      setWaiting(list);
      return list;
    } catch {
      return [];
    } finally {
      setCheckingInbox(false);
    }
  }, []);

  useEffect(() => {
    void tsApi
      .defaultDownloadDir()
      .then((dir) => {
        if (dir) setRecvDir((cur) => cur || dir);
      })
      .catch(() => {});
    void loadWaiting();
  }, [loadWaiting]);

  useEffect(() => {
    if (!autoReceive || !recvDir.trim()) return;
    const id = window.setInterval(() => {
      if (document.hidden || busy) return;
      void (async () => {
        const list = await loadWaiting();
        if (list.length > 0) {
          await onReceive(recvDir.trim(), conflict).catch(() => {});
          await loadWaiting();
        }
      })();
    }, 12000);
    return () => window.clearInterval(id);
  }, [autoReceive, busy, conflict, loadWaiting, onReceive, recvDir]);

  const appendItems = (next: QueuedItem[]) => {
    setItems((prev) => {
      const seen = new Set(prev.map((x) => x.path));
      const merged = [...prev];
      for (const item of next) {
        if (!seen.has(item.path)) {
          seen.add(item.path);
          merged.push(item);
        }
      }
      return merged;
    });
  };

  const handlePickFiles = async () => {
    try {
      const picked = await pickFiles();
      if (picked.length) {
        appendItems(picked.map((path) => ({ path, isFolder: false })));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handlePickFolder = async () => {
    try {
      const folder = await pickSendFolder();
      if (folder) {
        appendItems([{ path: folder, isFolder: true }]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSendTo = async (target: string) => {
    if (!items.length || !target) return;
    setSendingTo(target);
    try {
      await onSend(
        items.map((x) => x.path),
        target,
      );
      setItems([]);
    } catch {
      /* 错误已在全局 runAction 处理并展示 */
    } finally {
      setSendingTo(null);
    }
  };

  const handleReceiveNow = async () => {
    if (!recvDir.trim()) {
      toast.error("请先选择本机保存目录");
      return;
    }
    try {
      await onReceive(recvDir.trim(), conflict);
      await loadWaiting();
    } catch {
      /* handled by runAction */
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="文件快传"
        badge={<Badge variant="info">Taildrop 点对点加密传输</Badge>}
        description="向同一账号名下的在线个人设备直传文件；选择文件夹时将由客户端在本地自动打包为 .zip 后投递。"
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>第 1 步 · 选择待发文件或文件夹</CardTitle>
              <CardDescription>
                支持多文件合并投递；文件夹将在临时目录打包为无损 ZIP 后传输，突破原生 CLI 仅限单文件的限制。
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handlePickFiles()}
              >
                <FilePlus2 />
                添加文件
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handlePickFolder()}
              >
                <FolderPlus />
                添加文件夹 (.zip)
              </Button>
              {items.length > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setItems([])}
                >
                  清空 ({items.length})
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {items.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 rounded-md border border-border bg-muted/30 p-2.5">
              {items.map((item) => (
                <Badge
                  key={item.path}
                  variant={item.isFolder ? "info" : "secondary"}
                  className="max-w-full gap-1.5 py-1 pr-1"
                >
                  {item.isFolder ? (
                    <FileArchive className="size-3 shrink-0" />
                  ) : null}
                  <span className="truncate font-mono text-[11px]" title={item.path}>
                    {pathBaseName(item.path)}
                    {item.isFolder ? " (自动压缩 .zip)" : ""}
                  </span>
                  <button
                    type="button"
                    aria-label={`移除 ${pathBaseName(item.path)}`}
                    className="cursor-pointer rounded p-0.5 hover:bg-background/60"
                    onClick={() =>
                      setItems((cur) => cur.filter((x) => x.path !== item.path))
                    }
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-5 text-center text-xs text-muted-foreground">
              尚未选择待发送内容。点击右上角「添加文件」或「添加文件夹」开始准备。
            </div>
          )}

          <div className="space-y-2 border-t border-border/70 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                第 2 步 · 点击目标设备立即发送
              </span>
              {sendingTo ? (
                <Badge variant="warning">
                  <Send className="size-3 animate-pulse" />
                  正在投递至 {sendingTo}…
                </Badge>
              ) : null}
            </div>
            <PeerDeviceGrid
              peers={status?.peers || []}
              taildropOnly
              disabled={busy || items.length === 0 || sendingTo !== null}
              selected={sendingTo || undefined}
              actionHint={
                items.length === 0
                  ? "请先在上方添加至少 1 个文件或文件夹，再点击下方设备卡片发送。"
                  : "点击任意可用在线设备即刻发起加密传输（带标签的服务器节点与跨账号共享节点受 Tailscale 协议限制不可接收 Taildrop）。"
              }
              onSelect={(p) => void handleSendTo(p.dnsName || p.hostname)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CardTitle>本机收件箱</CardTitle>
              <Badge variant={waiting.length > 0 ? "success" : "neutral"}>
                {waiting.length > 0 ? `${waiting.length} 个待收文件` : "暂无待收"}
              </Badge>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              loading={checkingInbox}
              onClick={() => void loadWaiting()}
            >
              <RefreshCw />
              检查待收队列
            </Button>
          </div>
          <CardDescription>
            其他设备发往本机的文件会暂存在组网服务收件队列中，点击「立即落盘收取」或开启自动收取即可写入指定目录。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3.5">
          {waiting.length > 0 ? (
            <div className="divide-y divide-border rounded-md border border-border bg-muted/25">
              {waiting.map((f) => (
                <div
                  key={f.name}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 truncate font-mono font-medium">
                    <Inbox className="size-3.5 shrink-0 text-primary" />
                    {f.name}
                  </span>
                  <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                    {formatBytes(f.size)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-60 flex-1 font-mono text-xs"
              placeholder="选择接收文件的本机文件夹路径"
              value={recvDir}
              onChange={(e) => setRecvDir(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  const d = await pickDirectory("选择 Taildrop 收件保存目录");
                  if (d) setRecvDir(d);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              <FolderOpen />
              浏览目录
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy || !recvDir.trim()}
              onClick={() => void handleReceiveNow()}
            >
              立即落盘收取
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">同名文件冲突策略</span>
            <SegmentedControl
              ariaLabel="同名文件冲突策略"
              value={conflict}
              options={CONFLICT_OPTIONS}
              onChange={setConflict}
            />
          </div>

          <SettingRow
            label="窗口在前台时自动落盘收取"
            description="开启后每 12 秒检查一次待收队列，发现新文件自动写入上方保存目录。注意：若目标 Windows 开启了「无人值守运行」且当前无用户登录桌面，系统级 Session 0 服务会暂存文件直至用户会话提取。"
            checked={autoReceive}
            disabled={!recvDir.trim()}
            onChange={setAutoReceive}
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
