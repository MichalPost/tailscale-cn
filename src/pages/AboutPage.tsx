import { useState } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  Layers,
  RefreshCw,
  Scale,
} from "lucide-react";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  probeUpdate,
  safeOpenUrl,
  type UpdateCheckResult,
} from "@/lib/desktop";
import { copyText, redactDiagnosticText } from "@/lib/errorReport";
import type { KernelInfo, StatusView } from "@/lib/tailscale";

const CLIENT_VERSION = "0.1.0";

export function AboutPage({
  status,
  kernel,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
}) {
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await probeUpdate();
      setUpdateInfo(res);
      if (!res.available) toast.success("当前已是最新客户端版本");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const handleCopyEnv = async () => {
    const summary = redactDiagnosticText(
      [
        `TailCN 客户端版本: v${CLIENT_VERSION}`,
        `内嵌组网内核基线: ${kernel?.versionFile || "1.106.7"}`,
        `运行中内核版本: ${status?.version || "未知"}`,
        `IPC 通信通道: ${status?.source || "未连接"}`,
        `内核内嵌状态: ${kernel?.bundled ? "已内嵌" : "外部"}`,
        `系统服务归属: ${kernel?.serviceOurs ? "TailCN" : "系统已有"}`,
        `Wintun 驱动随包: ${String(kernel?.wintunPresent ?? "未知")}`,
        `UDP 41641 防火墙: ${String(kernel?.firewallReady ?? "未知")}`,
      ].join("\n"),
    );
    if (await copyText(summary)) {
      toast.success("已复制环境版本诊断摘要");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="关于 TailCN"
        badge={<Badge variant="info">v{CLIENT_VERSION}</Badge>}
        description="面向中文桌面用户重构的轻量级一体化 Tailscale 客户端，内置开源组网内核、LocalAPI 高速通道与全功能云端控制面工作台。"
        actions={
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleCopyEnv()}
            >
              <Copy />
              复制版本环境摘要
            </Button>
            <Button
              type="button"
              size="sm"
              loading={checking}
              onClick={() => void handleCheck()}
            >
              <RefreshCw />
              检查版本更新
            </Button>
          </>
        }
      />

      {updateInfo?.available ? (
        <Card className="border-primary/40 bg-accent/35">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>发现新版本 v{updateInfo.version}</CardTitle>
              <Button
                type="button"
                size="sm"
                loading={installing}
                onClick={async () => {
                  if (!updateInfo.install) return;
                  setInstalling(true);
                  try {
                    await updateInfo.install();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  } finally {
                    setInstalling(false);
                  }
                }}
              >
                <Download />
                立即下载并重启安装
              </Button>
            </div>
            {updateInfo.notes ? (
              <CardDescription>{updateInfo.notes}</CardDescription>
            ) : null}
          </CardHeader>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <CardTitle>技术架构与运行组件</CardTitle>
          </div>
          <CardDescription>
            开箱即用的一体化 Windows 服务架构：前端交互与系统级虚拟网卡完全解耦，关闭界面不影响组网在线。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2.5 rounded-md border border-border bg-muted/30 p-3 text-xs @md/page:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">桌面壳层与前端引擎</span>
              <span className="font-mono font-medium text-foreground">
                Tauri v2 · Rust · React 19
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">内嵌组网内核版本</span>
              <span className="font-mono font-medium text-foreground tabular-nums">
                {status?.version || kernel?.versionFile || "v1.106.7"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">虚拟网卡驱动层</span>
              <span className="font-mono font-medium text-foreground">
                Wintun 0.14.1 (WHQL 签名)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">当前本机通信通道</span>
              <span className="font-mono font-medium text-foreground">
                {status?.source === "localapi"
                  ? "Named Pipe LocalAPI 直连"
                  : status?.source === "cli"
                    ? "CLI 异步子进程桥接"
                    : "待连接"}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Scale className="size-4 text-primary" />
            <CardTitle>开源合规与商标声明</CardTitle>
          </div>
          <CardDescription>
            TailCN 为独立第三方开源中文桌面控制台，并非 Tailscale Inc. 官方出品。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs leading-relaxed text-muted-foreground">
          <p>
            本安装包随附的组网内核守护进程（<code className="font-mono text-foreground">tailscaled.exe</code>）与命令行工具（<code className="font-mono text-foreground">tailscale.exe</code>）基于上游{" "}
            <span className="font-medium text-foreground">tailscale/tailscale</span>{" "}
            开源仓库（<span className="font-mono text-foreground">BSD-3-Clause</span> 许可证）编译构建，完整许可证原文已随安装包分发于{" "}
            <code className="font-mono text-foreground">resources/kernel/LICENSE-TAILSCALE.txt</code>。虚拟网卡驱动{" "}
            <code className="font-mono text-foreground">wintun.dll</code> 由 WireGuard 项目官方预编译签名发布。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                void safeOpenUrl("https://github.com/tailscale/tailscale").catch(
                  (e) => toast.error(e instanceof Error ? e.message : String(e)),
                )
              }
            >
              <ExternalLink />
              上游 Tailscale 开源仓库 (BSD-3-Clause)
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                void safeOpenUrl("https://www.wintun.net/").catch((e) =>
                  toast.error(e instanceof Error ? e.message : String(e)),
                )
              }
            >
              <ExternalLink />
              Wintun 驱动官方主页
            </Button>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
