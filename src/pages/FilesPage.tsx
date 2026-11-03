import { useEffect, useState } from "react";
import { Download, Loader2, Send, Users } from "lucide-react";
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
import type { StatusView } from "@/lib/tailscale";

export function FilesPage({
  status,
  busy,
  onSend,
  onReceive,
  onListTargets,
}: {
  status: StatusView | null;
  busy: boolean;
  onSend: (paths: string[], target: string) => void;
  onReceive: (dir: string, conflict: string) => void;
  onListTargets: () => Promise<string>;
}) {
  const [target, setTarget] = useState("");
  const [pathsText, setPathsText] = useState("");
  const [recvDir, setRecvDir] = useState("");
  const [targets, setTargets] = useState("");
  const [conflict, setConflict] = useState("rename");

  useEffect(() => {
    if (!target && status?.peers?.length) {
      const first = status.peers.find((p) => p.online);
      if (first) setTarget(first.hostname || first.dnsName);
    }
  }, [status, target]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">文件传输</h1>
        <p className="text-sm text-muted-foreground">
          Taildrop：发送到网内设备，或从收件箱取回文件
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">发送文件</CardTitle>
          <CardDescription>
            等价于 <code className="font-mono text-[11px]">tailscale file cp</code>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>目标设备</Label>
            <Input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="hostname 或 MagicDNS 名"
            />
            <div className="flex flex-wrap gap-1.5">
              {(status?.peers || [])
                .filter((p) => p.online)
                .slice(0, 8)
                .map((p) => (
                  <Button
                    key={p.id}
                    type="button"
                    size="xs"
                    variant={target === p.hostname ? "default" : "outline"}
                    onClick={() => setTarget(p.hostname || p.dnsName)}
                  >
                    {p.hostname}
                  </Button>
                ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>本地文件路径（每行一个）</Label>
            <textarea
              className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              value={pathsText}
              onChange={(e) => setPathsText(e.target.value)}
              placeholder={"C:\\Users\\Public\\file.txt\nD:\\share\\photo.png"}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => {
                const paths = pathsText
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean);
                onSend(paths, target);
              }}
            >
              {busy ? <Loader2 className="animate-spin" /> : <Send />}
              发送
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void onListTargets().then(setTargets).catch((e) => setTargets(String(e)))
              }
            >
              <Users />
              列出可接收设备
            </Button>
          </div>
          {targets ? (
            <pre className="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-2 font-mono text-[11px] whitespace-pre-wrap">
              {targets}
            </pre>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">接收文件</CardTitle>
          <CardDescription>
            从 Taildrop 收件箱取出到本地目录（
            <code className="font-mono text-[11px]">tailscale file get</code>）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>保存目录</Label>
            <Input
              value={recvDir}
              onChange={(e) => setRecvDir(e.target.value)}
              placeholder="C:\\Users\\Public\\Downloads"
            />
          </div>
          <div className="space-y-1.5">
            <Label>重名冲突策略</Label>
            <select
              className="h-8 w-full rounded-lg border border-border bg-background px-2 text-sm"
              value={conflict}
              onChange={(e) => setConflict(e.target.value)}
            >
              <option value="rename">重命名（推荐）</option>
              <option value="overwrite">覆盖</option>
              <option value="skip">跳过</option>
            </select>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => onReceive(recvDir, conflict)}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Download />}
            取回收件箱文件
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
