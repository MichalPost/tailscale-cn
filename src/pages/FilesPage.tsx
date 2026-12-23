import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  FileArchive,
  FilePlus2,
  FolderPlus,
  Send,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { RemovableTag } from "@/components/console/ActionPrimitives";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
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
import { pathBaseName, pickFiles, pickSendFolder } from "@/lib/desktop";
import {
  formatBytes,
  isTauriRuntime,
  tsApi,
  type PathStatView,
  type PeerView,
  type StatusView,
  type WaitingFileView,
} from "@/lib/tailscale";
import { cn } from "@/lib/utils";
import {
  TaildropInboxCard,
  TransferHistoryCard,
  type ConflictStrategy,
  type TransferHistoryEntry,
} from "@/pages/files/InboxAndHistoryCards";

type QueuedItem = {
  path: string;
  isFolder: boolean;
  sizeBytes?: number;
  fileCount?: number;
};

const HISTORY_KEY = "tailcn-transfer-history-v2";

function loadHistory(): TransferHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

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
  const [dragActive, setDragActive] = useState(false);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [recvDir, setRecvDir] = useState("");
  const [conflict, setConflict] = useState<ConflictStrategy>("rename");
  const [waiting, setWaiting] = useState<WaitingFileView[]>([]);
  const [checkingInbox, setCheckingInbox] = useState(false);
  const [autoReceive, setAutoReceive] = useState(false);
  const [history, setHistory] = useState<TransferHistoryEntry[]>(loadHistory);

  const receivingLockRef = useRef(false);

  const pushHistory = useCallback(
    (entry: Omit<TransferHistoryEntry, "id" | "time">) => {
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes(),
      ).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
      setHistory((prev) => {
        const next = [
          { ...entry, id: `${Date.now()}-${Math.random()}`, time },
          ...prev,
        ].slice(0, 12);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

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

  const appendPathsWithStat = useCallback(async (rawPaths: string[]) => {
    const unique = Array.from(
      new Set(rawPaths.map((p) => p.trim()).filter(Boolean)),
    );
    if (unique.length === 0) return;

    let statsMap = new Map<string, PathStatView>();
    if (isTauriRuntime()) {
      const stats = await tsApi.statPaths(unique).catch(() => []);
      statsMap = new Map(stats.map((s) => [s.path, s]));
    }

    setItems((prev) => {
      const seen = new Set(prev.map((x) => x.path));
      const merged = [...prev];
      for (const p of unique) {
        const st = statsMap.get(p);
        const normPath = st?.path || p;
        if (!seen.has(normPath)) {
          seen.add(normPath);
          merged.push({
            path: normPath,
            isFolder: st?.isDir ?? false,
            sizeBytes: st?.sizeBytes,
            fileCount: st?.fileCount,
          });
        }
      }
      return merged;
    });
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
    if (!isTauriRuntime()) return;
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void getCurrentWebview()
      .onDragDropEvent((ev) => {
        if (disposed) return;
        const payload = ev.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragActive(true);
        } else if (payload.type === "leave") {
          setDragActive(false);
        } else if (payload.type === "drop") {
          setDragActive(false);
          if (payload.paths.length > 0) {
            void appendPathsWithStat(payload.paths);
            toast.success(`已拖入 ${payload.paths.length} 项待传内容`);
          }
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [appendPathsWithStat]);

  useEffect(() => {
    if (!autoReceive || !recvDir.trim()) return;
    const id = window.setInterval(() => {
      if (document.hidden || busy || receivingLockRef.current) return;
      void (async () => {
        receivingLockRef.current = true;
        try {
          const list = await loadWaiting();
          if (list.length > 0) {
            await onReceive(recvDir.trim(), conflict).catch(() => {});
            pushHistory({
              direction: "receive",
              peerOrDir: recvDir.trim(),
              summary: `自动收取 ${list.length} 个文件`,
            });
            await loadWaiting();
          }
        } finally {
          receivingLockRef.current = false;
        }
      })();
    }, 12000);
    return () => window.clearInterval(id);
  }, [autoReceive, busy, conflict, loadWaiting, onReceive, pushHistory, recvDir]);

  const totalQueuedBytes = useMemo(
    () => items.reduce((acc, i) => acc + (i.sizeBytes || 0), 0),
    [items],
  );

  const handleSendTo = async (target: string) => {
    if (!items.length || !target) return;
    setSendingTo(target);
    const snapshotSummary = `${items.length} 项 (${formatBytes(totalQueuedBytes)})`;
    try {
      await onSend(
        items.map((x) => x.path),
        target,
      );
      pushHistory({
        direction: "send",
        peerOrDir: target,
        summary: `已发送 ${snapshotSummary}`,
      });
      setItems([]);
    } catch {
      /* handled by runAction */
    } finally {
      setSendingTo(null);
    }
  };

  const handleReceiveNow = async () => {
    if (!recvDir.trim()) {
      toast.error("请先选择本机保存目录");
      return;
    }
    if (receivingLockRef.current) return;
    receivingLockRef.current = true;
    const countBefore = waiting.length;
    try {
      await onReceive(recvDir.trim(), conflict);
      pushHistory({
        direction: "receive",
        peerOrDir: recvDir.trim(),
        summary:
          countBefore > 0 ? `已落盘 ${countBefore} 个文件` : "已执行收件队列同步",
      });
      await loadWaiting();
    } catch {
      /* handled by runAction */
    } finally {
      receivingLockRef.current = false;
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="文件快传 (Taildrop)"
        badge={<Badge variant="info">原生拖拽 + 纯 Rust ZIP 流式归档</Badge>}
        description="直接将 Windows 文件或文件夹拖入窗口，客户端通过纯 Rust 流式压缩引擎自动打包文件夹并经 WireGuard 点对点直传对端设备。"
      />

      <Card
        className={cn(
          "transition-colors",
          dragActive && "border-primary bg-accent/35 ring-2 ring-primary/30",
        )}
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>第 1 步 · 拖入或选择待发文件 / 文件夹</CardTitle>
              <CardDescription>
                支持多文件与大目录混合投递；纯 Rust 流式归档无损保留 UTF-8 中文路径。
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  try {
                    const picked = await pickFiles();
                    if (picked.length) await appendPathsWithStat(picked);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  }
                }}
              >
                <FilePlus2 />
                选择文件
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  try {
                    const folder = await pickSendFolder();
                    if (folder) await appendPathsWithStat([folder]);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  }
                }}
              >
                <FolderPlus />
                选择文件夹 (.zip)
              </Button>
              {items.length > 0 ? (
                <Button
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
            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>已就绪队列：{items.length} 项</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  预估总大小：{formatBytes(totalQueuedBytes)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {items.map((item) => {
                  const sizeTag =
                    item.sizeBytes != null ? ` · ${formatBytes(item.sizeBytes)}` : "";
                  const dirTag = item.isFolder
                    ? ` (目录 ${item.fileCount ?? 0} 文件 → .zip)`
                    : "";
                  return (
                    <RemovableTag
                      key={item.path}
                      variant={item.isFolder ? "info" : "secondary"}
                      hint={item.path}
                      icon={
                        item.isFolder ? (
                          <FileArchive className="size-3 shrink-0" />
                        ) : undefined
                      }
                      label={`${pathBaseName(item.path)}${dirTag}${sizeTag}`}
                      disabled={busy || sendingTo !== null}
                      onRemove={() =>
                        setItems((cur) => cur.filter((x) => x.path !== item.path))
                      }
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              className={cn(
                "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors",
                dragActive
                  ? "border-primary bg-accent/50 text-foreground"
                  : "border-border bg-muted/20 text-muted-foreground",
              )}
            >
              <UploadCloud
                className={cn(
                  "size-7",
                  dragActive ? "text-primary animate-bounce" : "text-muted-foreground",
                )}
              />
              <div className="text-xs font-medium text-foreground">
                {dragActive
                  ? "松开鼠标即可加入 Taildrop 待传队列"
                  : "将文件或文件夹直接拖放到此窗口，或点击右上角按钮添加"}
              </div>
              <p className="text-[11px] text-muted-foreground">
                支持任意中文文件名与多级子目录自动流式打包
              </p>
            </div>
          )}

          <div className="space-y-2 border-t border-border/70 pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                第 2 步 · 点击目标在线设备立即投递
              </span>
              {sendingTo ? (
                <Badge variant="warning">
                  <Send className="size-3 animate-pulse" />
                  正在加密传输至 {sendingTo}…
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
                  ? "请先拖入或选择至少 1 个文件 / 文件夹，再点击下方在线设备卡片。"
                  : "点击任意可用在线个人设备即刻发起 WireGuard 端到端直传。"
              }
              onSelect={(p: PeerView) =>
                void handleSendTo(p.dnsName || p.hostname)
              }
            />
          </div>
        </CardContent>
      </Card>

      <TaildropInboxCard
        waiting={waiting}
        checkingInbox={checkingInbox}
        recvDir={recvDir}
        conflict={conflict}
        autoReceive={autoReceive}
        busy={busy}
        onRecvDirChange={setRecvDir}
        onConflictChange={setConflict}
        onAutoReceiveChange={setAutoReceive}
        onLoadWaiting={() => void loadWaiting()}
        onReceiveNow={() => void handleReceiveNow()}
      />

      <TransferHistoryCard
        history={history}
        onClear={() => {
          setHistory([]);
          try {
            localStorage.removeItem(HISTORY_KEY);
          } catch {
            /* ignore */
          }
        }}
      />
    </PageContainer>
  );
}
