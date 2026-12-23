import {
  Clock,
  ExternalLink,
  FolderOpen,
  Inbox,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { SettingRow } from "@/components/console/SettingRow";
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
import { pickDirectory } from "@/lib/desktop";
import { formatBytes, tsApi, type WaitingFileView } from "@/lib/tailscale";

export type ConflictStrategy = "rename" | "overwrite" | "skip";

export interface TransferHistoryEntry {
  id: string;
  time: string;
  direction: "send" | "receive";
  peerOrDir: string;
  summary: string;
}

const CONFLICT_OPTIONS: ReadonlyArray<{
  value: ConflictStrategy;
  label: string;
}> = [
  { value: "rename", label: "重命名保留" },
  { value: "overwrite", label: "覆盖同名" },
  { value: "skip", label: "跳过同名" },
];

export function TaildropInboxCard({
  waiting,
  checkingInbox,
  recvDir,
  conflict,
  autoReceive,
  busy,
  onRecvDirChange,
  onConflictChange,
  onAutoReceiveChange,
  onLoadWaiting,
  onReceiveNow,
}: {
  waiting: WaitingFileView[];
  checkingInbox: boolean;
  recvDir: string;
  conflict: ConflictStrategy;
  autoReceive: boolean;
  busy: boolean;
  onRecvDirChange: (v: string) => void;
  onConflictChange: (v: ConflictStrategy) => void;
  onAutoReceiveChange: (v: boolean) => void;
  onLoadWaiting: () => void;
  onReceiveNow: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>本机收件箱</CardTitle>
            <Badge variant={waiting.length > 0 ? "success" : "neutral"}>
              {waiting.length > 0 ? `${waiting.length} 个待收文件` : "暂无待收"}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {recvDir.trim() ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  tsApi
                    .quickConnect("explorer", recvDir.trim())
                    .catch((e) =>
                      toast.error(e instanceof Error ? e.message : String(e)),
                    );
                }}
              >
                <ExternalLink />
                打开保存目录
              </Button>
            ) : null}
            <Button
              size="xs"
              variant="outline"
              loading={checkingInbox}
              onClick={onLoadWaiting}
            >
              <RefreshCw />
              刷新队列
            </Button>
          </div>
        </div>
        <CardDescription>
          其他设备发往本机的文件暂存于组网服务队列中，可一键落盘或开启前台自动落盘收取。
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
                <span className="flex min-w-0 items-center gap-2 truncate font-mono font-medium">
                  <Inbox className="size-3.5 shrink-0 text-primary" />
                  <span className="truncate">{f.name}</span>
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
            onChange={(e) => onRecvDirChange(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                const d = await pickDirectory("选择 Taildrop 收件保存目录");
                if (d) onRecvDirChange(d);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            <FolderOpen />
            浏览目录
          </Button>
          <Button
            size="sm"
            disabled={busy || !recvDir.trim()}
            onClick={onReceiveNow}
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
            onChange={onConflictChange}
          />
        </div>

        <SettingRow
          label="窗口在前台时自动落盘收取"
          description="开启后每 12 秒检查待收队列（带防重入锁），自动将新到达的文件写入上方保存目录。"
          checked={autoReceive}
          disabled={!recvDir.trim()}
          onChange={onAutoReceiveChange}
        />
      </CardContent>
    </Card>
  );
}

export function TransferHistoryCard({
  history,
  onClear,
}: {
  history: ReadonlyArray<TransferHistoryEntry>;
  onClear: () => void;
}) {
  if (history.length === 0) return null;
  return (
    <Card size="sm">
      <CardHeader className="pb-1.5">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-1.5">
            <Clock className="size-3.5 text-primary" />
            最近传输记录
          </CardTitle>
          <Button size="xs" variant="ghost" onClick={onClear}>
            清空记录
          </Button>
        </div>
      </CardHeader>
      <CardContent className="divide-y divide-border/60 text-xs">
        {history.map((h) => (
          <div
            key={h.id}
            className="flex flex-wrap items-center justify-between gap-2 py-1.5"
          >
            <span className="flex flex-wrap items-center gap-2">
              <Badge
                variant={h.direction === "send" ? "info" : "success"}
                className="text-[10px]"
              >
                {h.direction === "send" ? "发送" : "接收"}
              </Badge>
              <span className="font-medium text-foreground">{h.summary}</span>
              <span className="font-mono text-muted-foreground">
                → {h.peerOrDir}
              </span>
            </span>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {h.time}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
