import { useEffect, useState } from "react";
import { Download, FolderOpen, Loader2, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { pickDirectory, pickFiles } from "@/lib/desktop";
import { segmentedClass } from "@/lib/segmented";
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
import { Textarea } from "@/components/ui/textarea";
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
          把文件发到网内设备，或把别人发来的文件取到本地
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">发送文件</CardTitle>
          <CardDescription>选择目标设备和本地文件路径</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>目标设备</Label>
            <Input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="设备名称，例如 my-pc"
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
                    aria-pressed={target === p.hostname}
                    className={segmentedClass(target === p.hostname)}
                    onClick={() => setTarget(p.hostname || p.dnsName)}
                  >
                    {p.hostname}
                  </Button>
                ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>本地文件路径（每行一个）</Label>
            <Textarea
              className="min-h-24 font-mono text-xs"
              value={pathsText}
              onChange={(e) => setPathsText(e.target.value)}
              placeholder={"C:\\Users\\Public\\file.txt\nD:\\share\\photo.png"}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void pickFiles()
                  .then((files) => {
                    if (!files.length) return;
                    setPathsText((prev) =>
                      [...prev.split("\n").map((s) => s.trim()).filter(Boolean), ...files].join(
                        "\n",
                      ),
                    );
                  })
                  .catch((e) => toast.error(String(e)))
              }
            >
              <FolderOpen />
              浏览文件
            </Button>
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
          <CardDescription>把收件箱里的文件保存到指定文件夹</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>保存目录</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                className="min-w-[12rem] flex-1"
                value={recvDir}
                onChange={(e) => setRecvDir(e.target.value)}
                placeholder="C:\\Users\\Public\\Downloads"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void pickDirectory()
                    .then((d) => {
                      if (d) setRecvDir(d);
                    })
                    .catch((e) => toast.error(String(e)))
                }
              >
                <FolderOpen />
                浏览
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>重名冲突策略</Label>
            <Select value={conflict} onValueChange={setConflict}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择冲突策略" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rename">重命名（推荐）</SelectItem>
                <SelectItem value="overwrite">覆盖</SelectItem>
                <SelectItem value="skip">跳过</SelectItem>
              </SelectContent>
            </Select>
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
