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
            重做中文界面与系统托盘，通过 CLI 驱动本机{" "}
            <code className="font-mono text-xs">tailscaled</code>
            ，不反编译官方托盘。
          </p>
          <p>
            关闭主窗口会缩到右下角托盘；托盘可连接/断开、跳转设备与出口、打开管理后台。管理面
            ACL 仍用官方 Admin 或 tieba-sign 面板。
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
