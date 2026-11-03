import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { KernelInfo, StatusView } from "@/lib/tailscale";

export function AboutPage({
  status,
  kernel,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">关于</h1>
        <p className="text-sm text-muted-foreground">TailCN 简介与本机版本</p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">TailCN</CardTitle>
          <CardDescription>中文桌面客户端（安装包已含组网服务）</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            安装本程序后即可使用：查看设备、登录账号、切换出口、调整常用开关。关掉窗口会留在右下角托盘。
          </p>
          <p>
            安装时如弹出管理员权限，请允许——这是为了安装组网服务。关掉官方客户端后若断连，在顶栏或「偏好」里启动服务即可；也可在同处停止服务。不必再开官方窗口。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机组件</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Row
            label="组网服务"
            value={
              kernel?.ready
                ? `正常${kernel.versionFile ? ` · ${kernel.versionFile}` : ""}`
                : kernel?.detail || "未就绪"
            }
          />
          <Row
            label="安装包内置"
            value={kernel?.bundled ? "是" : "否（可能使用了系统已有服务）"}
          />
          <div className="rounded-lg border border-border/80 px-3 py-2 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
            {status?.version || "—"}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">更新说明</CardTitle>
          <CardDescription>
            组网内核 ≠ TailCN 界面，请分别更新
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            <span className="font-medium text-foreground">组网内核：</span>
            偏好里的「组网侧检查/自动安装」，或安装带新内核的 TailCN 完整包；诊断页也可跑内核更新检查。
          </p>
          <p>
            <span className="font-medium text-foreground">TailCN 桌面：</span>
            偏好 / 关于中的「检查 TailCN 更新」（需发布签名）。只升级界面不会自动换成新内核。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-border/80 px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-right text-sm font-medium">{value}</div>
    </div>
  );
}
