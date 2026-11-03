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
        <p className="text-sm text-muted-foreground">TailCN 简介与本机版本</p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">TailCN</CardTitle>
          <CardDescription>Tailscale 中文桌面客户端</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            用中文管理本机组网：查看设备、切换出口、调整常用开关。关掉窗口会留在右下角托盘，需要时再点开。
          </p>
          <p>
            请先安装 Tailscale 官方客户端；账号、设备授权等管理操作可在管理后台完成。
          </p>
          <a
            className="inline-flex h-7 items-center rounded-lg border border-border bg-background px-2.5 text-[0.8rem] text-foreground hover:bg-muted"
            href="https://tailscale.com/download/windows"
            target="_blank"
            rel="noreferrer"
          >
            下载 / 更新 Tailscale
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
