import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Download,
  FilePlus2,
  FolderPlus,
  Loader2,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  pathBaseName,
  pickDirectory,
  pickFiles,
  pickSendFolder,
} from "@/lib/desktop";
import type { PeerView, StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

/**
 * Taildrop UI inspired by LocalSend (https://github.com/localsend/localsend):
 * pick files/folders first → tap a nearby (online) peer to send.
 * Transport remains Tailscale `file cp` / `file get`, not LocalSend protocol.
 */
export function FilesPage({
  status,
  busy,
  onSend,
  onReceive,
}: {
  status: StatusView | null;
  busy: boolean;
  onSend: (paths: string[], target: string) => void;
  onReceive: (dir: string, conflict: string) => void;
  onListTargets: () => Promise<string>;
}) {
  const [tab, setTab] = useState("send");
  const [paths, setPaths] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [recvDir, setRecvDir] = useState("");
  const [conflict, setConflict] = useState("rename");
  const [sendingTo, setSendingTo] = useState<string | null>(null);

  const peers = status?.peers || [];

  useEffect(() => {
    if (!target && peers.length) {
      const first = peers.find((p) => p.online);
      if (first) setTarget(first.hostname || first.dnsName);
    }
  }, [peers, target]);

  const selectionLabel = useMemo(() => {
    if (!paths.length) return null;
    const folders = paths.filter((p) => !/\.[^./\\]+$/.test(pathBaseName(p))).length;
    // Heuristic only for display; both files and dirs are valid Taildrop paths.
    return `${paths.length} 项${folders ? `（含文件夹）` : ""}`;
  }, [paths]);

  const addPaths = (next: string[]) => {
    if (!next.length) return;
    setPaths((prev) => {
      const set = new Set(prev);
      for (const p of next) set.add(p);
      return [...set];
    });
  };

  const sendToPeer = (peer: PeerView) => {
    const dest = peer.hostname || peer.dnsName;
    if (!paths.length) {
      toast.message("请先选择要发送的文件或文件夹");
      return;
    }
    setTarget(dest);
    setSendingTo(dest);
    try {
      onSend(paths, dest);
    } finally {
      window.setTimeout(() => setSendingTo(null), 800);
    }
  };

  return (
    <div className="@container/files mx-auto max-w-4xl space-y-4 motion-safe:animate-fade-in">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">文件传输</h1>
        <p className="text-sm text-muted-foreground">
          交互参考开源{" "}
          <span className="font-medium text-foreground">LocalSend</span>
          ：先选内容，再点组网内在线设备。底层仍是 Tailscale 文件投递（Taildrop）。
        </p>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="send">发送</TabsTrigger>
          <TabsTrigger value="receive">接收</TabsTrigger>
        </TabsList>

        <TabsContent value="send" className="space-y-4">
          {paths.length === 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">选择要发送的内容</CardTitle>
                <CardDescription>
                  像 LocalSend 一样先选文件或整个文件夹，再点下方设备
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 @sm/files:grid-cols-2">
                  <PickTile
                    icon={<FilePlus2 className="size-6" />}
                    title="选择文件"
                    desc="可多选任意类型"
                    disabled={busy}
                    onClick={() =>
                      void pickFiles()
                        .then(addPaths)
                        .catch((e) => toast.error(String(e)))
                    }
                  />
                  <PickTile
                    icon={<FolderPlus className="size-6" />}
                    title="选择文件夹"
                    desc="整夹发送，保留目录结构"
                    disabled={busy}
                    onClick={() =>
                      void pickSendFolder()
                        .then((d) => {
                          if (d) addPaths([d]);
                        })
                        .catch((e) => toast.error(String(e)))
                    }
                  />
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">已选内容</CardTitle>
                    <CardDescription>{selectionLabel}</CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setPaths([])}
                  >
                    <X />
                    清空
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="max-h-40 space-y-1.5 overflow-auto rounded-lg border border-border/80 bg-muted/20 p-2">
                  {paths.map((p) => (
                    <li
                      key={p}
                      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {pathBaseName(p)}
                      </span>
                      <span className="hidden max-w-[40%] truncate font-mono text-[10px] text-muted-foreground @md/files:inline">
                        {p}
                      </span>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label="移除"
                        onClick={() =>
                          setPaths((prev) => prev.filter((x) => x !== p))
                        }
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void pickFiles()
                        .then(addPaths)
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    <FilePlus2 />
                    添加文件
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void pickSendFolder()
                        .then((d) => {
                          if (d) addPaths([d]);
                        })
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    <FolderPlus />
                    添加文件夹
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-sm">附近设备</CardTitle>
                <Badge variant="outline">
                  {peers.filter((p) => p.online).length} 台在线
                </Badge>
              </div>
              <CardDescription>
                点设备即可发送（需双方 Tailscale 已登录且在线）
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <PeerDeviceGrid
                peers={peers}
                selected={target}
                onSelect={sendToPeer}
                actionHint={
                  paths.length
                    ? "点选一台设备开始发送"
                    : "先在上方选择文件或文件夹"
                }
              />
              <div className="flex flex-wrap items-end gap-2 border-t border-border/60 pt-3">
                <div className="min-w-[10rem] flex-1 space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    或手动填写目标
                  </Label>
                  <Input
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="主机名 / MagicDNS"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !paths.length || !target.trim()}
                  onClick={() => onSend(paths, target.trim())}
                >
                  {busy || sendingTo ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Send />
                  )}
                  发送到此设备
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receive" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">收取发到本机的文件</CardTitle>
              <CardDescription>
                对方用 Taildrop 发来后，点下方取回到本地目录（类似 LocalSend
                的接收保存位置）
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label>保存到</Label>
                <div className="flex flex-wrap gap-2">
                  <Input
                    className="min-w-[12rem] flex-1"
                    value={recvDir}
                    onChange={(e) => setRecvDir(e.target.value)}
                    placeholder="例如下载文件夹"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void pickDirectory("选择保存目录")
                        .then((d) => {
                          if (d) setRecvDir(d);
                        })
                        .catch((e) => toast.error(String(e)))
                    }
                  >
                    浏览
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>重名时</Label>
                <Select value={conflict} onValueChange={setConflict}>
                  <SelectTrigger className="w-full max-w-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rename">自动重命名（推荐）</SelectItem>
                    <SelectItem value="overwrite">覆盖</SelectItem>
                    <SelectItem value="skip">跳过</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                disabled={busy || !recvDir.trim()}
                onClick={() => onReceive(recvDir.trim(), conflict)}
              >
                {busy ? <Loader2 className="animate-spin" /> : <Download />}
                取回收件箱
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PickTile({
  icon,
  title,
  desc,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-5 text-left transition-colors",
        "hover:border-primary/50 hover:bg-primary/5 disabled:pointer-events-none disabled:opacity-50",
      )}
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
        {icon}
      </span>
      <span className="text-sm font-medium">{title}</span>
      <span className="text-[11px] text-muted-foreground">{desc}</span>
    </button>
  );
}
