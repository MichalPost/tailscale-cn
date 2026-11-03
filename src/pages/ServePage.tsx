import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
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
import type { ServeStatusView } from "@/lib/tailscale";

export function ServePage({
  busy,
  onRefresh,
  onSet,
  onReset,
}: {
  busy: boolean;
  onRefresh: () => Promise<ServeStatusView>;
  onSet: (target: string, funnel: boolean) => void;
  onReset: (funnel: boolean) => void;
}) {
  const [target, setTarget] = useState("3000");
  const [status, setStatus] = useState<ServeStatusView | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    setErr(null);
    try {
      setStatus(await onRefresh());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Serve / Funnel</h1>
          <p className="text-sm text-muted-foreground">
            把本机端口暴露给尾网（Serve）或公网（Funnel）
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load()}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          刷新状态
        </Button>
      </header>

      {err ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {err}
        </div>
      ) : null}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">当前映射</CardTitle>
          <CardDescription>来自 tailscale serve status --json</CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
            {status?.summary || "暂无"}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">发布本地服务</CardTitle>
          <CardDescription>
            目标可以是端口（3000）或 URL（http://127.0.0.1:8080）
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>本地目标</Label>
            <Input value={target} onChange={(e) => setTarget(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => onSet(target, false)}
            >
              启用 Serve（仅尾网）
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onSet(target, true)}
            >
              启用 Funnel（公网）
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onReset(false)}
            >
              <Trash2 />
              重置 Serve
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onReset(true)}
            >
              <Trash2 />
              重置 Funnel
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Funnel 需在管理后台开启，并满足 HTTPS / ACL 要求。命令在后台运行（--bg）。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
