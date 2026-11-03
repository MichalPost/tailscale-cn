import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { StatusView } from "@/lib/tailscale";

export function AboutPage({ status }: { status: StatusView | null }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">关于</h1>
        <p className="text-sm text-muted-foreground">架构说明与版本</p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">TailCN</CardTitle>
          <CardDescription>开源中文壳 · 官方开源内核</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            Windows 官方 GUI 闭源。TailCN 用 React + Tauri
            重做中文界面，通过 CLI / LocalAPI 驱动本机{" "}
            <code className="font-mono text-xs">tailscaled</code>
            ，不反编译官方托盘。
          </p>
          <p>
            管理面（ACL、密钥、Webhook）可继续用 tieba-sign 的中文 Tailscale
            面板；本客户端专注「本机连接体验」。
          </p>
          <a
            className="inline-flex h-7 items-center rounded-lg border border-border bg-background px-2.5 text-[0.8rem] text-foreground hover:bg-muted"
            href="https://tailscale.com/download/windows"
            target="_blank"
            rel="noreferrer"
          >
            下载 / 更新官方内核
          </a>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机版本</CardTitle>
        </CardHeader>
        <CardContent className="font-mono text-xs whitespace-pre-wrap text-muted-foreground">
          {status?.version || "—"}
        </CardContent>
      </Card>
    </div>
  );
}
