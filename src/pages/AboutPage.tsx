import { useEffect, useState } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  GitCommitHorizontal,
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
import { InlineCode } from "@/components/ui/code";
import {
  getBuildMetadata,
  probeUpdate,
  safeOpenUrl,
  type UpdateCheckResult,
} from "@/lib/desktop";
import { copyText, redactDiagnosticText } from "@/lib/errorReport";
import type { BuildMetadataView, KernelInfo, StatusView } from "@/lib/tailscale";

export function AboutPage({
  status,
  kernel,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
}) {
  const [buildMeta, setBuildMeta] = useState<BuildMetadataView | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    void getBuildMetadata().then(setBuildMeta);
  }, []);

  const appVersion = buildMeta?.appVersion || "0.2.0";
  const repoSlug = buildMeta?.repoSlug || "MichalPost/tailscale-cn";
  const kernelBaseline =
    kernel?.versionFile || buildMeta?.bundledKernelVersion || "1.106.7";

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await probeUpdate();
      setUpdateInfo(res);
      if (!res.available) {
        toast.success(`当前已是最新客户端版本 (v${appVersion})`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const handleCopyEnv = async () => {
    const summary = redactDiagnosticText(
      [
        `TailCN 客户端版本: v${appVersion} (${buildMeta?.gitSha || "dev"} · ${buildMeta?.buildDate || "dev"})`,
        `构建目标架构: ${buildMeta?.targetTriple || "x86_64-pc-windows-msvc"}`,
        `内嵌内核基线: v${kernelBaseline} · Wintun ${buildMeta?.wintunVersion || "0.14.1"}`,
        `运行中组网服务版本: ${(status?.version || "未知").split("\n")[0]}`,
        `IPC 通信通道: ${status?.source || "未连接"}`,
        `内嵌内核状态: ${kernel?.bundled ? "已内嵌" : "外部"}`,
        `组网服务归属: ${kernel?.serviceOurs ? "TailCN 内嵌内核" : "系统已有服务"}`,
        `Wintun 驱动随包: ${String(kernel?.wintunPresent ?? "未知")}`,
        `UDP 41641 直连防火墙: ${String(kernel?.firewallReady ?? "未知")}`,
      ].join("\n"),
    );
    if (await copyText(summary)) {
      toast.success("已复制环境与构建溯源摘要");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="关于 TailCN"
        badge={
          <Badge variant="info" className="font-mono tabular-nums">
            v{appVersion}
          </Badge>
        }
        description="面向中文桌面深度打造的一体化零信任组网工作台：内置开源内嵌内核、组网拓扑雷达、共享网盘盘符挂载、9 项网络体检医生与无损注释访问控制策略工作台。"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleCopyEnv()}
            >
              <Copy />
              复制版本环境摘要
            </Button>
            <Button
              size="sm"
              loading={checking}
              onClick={() => void handleCheck()}
            >
              <RefreshCw />
              检查安装包更新
            </Button>
          </>
        }
      />

      {updateInfo?.available ? (
        <Card className="border-primary/40 bg-accent/35">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>发现新版本 v{updateInfo.version}</CardTitle>
                <Badge
                  variant={
                    updateInfo.channel === "tauri-signed" ? "success" : "info"
                  }
                >
                  {updateInfo.channel === "tauri-signed"
                    ? "NSIS 签名热更新通道"
                    : "GitHub Release 直链通道"}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {updateInfo.sha256Url ? (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      void safeOpenUrl(updateInfo.sha256Url!).catch((e) =>
                        toast.error(e instanceof Error ? e.message : String(e)),
                      )
                    }
                  >
                    <FileCheck2 />
                    SHA256 校验值
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  loading={installing}
                  onClick={async () => {
                    if (!updateInfo.install) return;
                    setInstalling(true);
                    setDownloadPct(0);
                    try {
                      await updateInfo.install((pct) => setDownloadPct(pct));
                      if (updateInfo.channel === "github-release") {
                        toast.success("已在浏览器打开最新 Windows NSIS 安装包下载链接");
                      }
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : String(e));
                    } finally {
                      setInstalling(false);
                      setDownloadPct(null);
                    }
                  }}
                >
                  <Download />
                  {updateInfo.channel === "tauri-signed"
                    ? downloadPct !== null
                      ? `正在下载 ${downloadPct}%`
                      : "立即下载并重启安装"
                    : "下载最新 NSIS 安装包 (.exe)"}
                </Button>
              </div>
            </div>
            {downloadPct !== null && updateInfo.channel === "tauri-signed" ? (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{ width: `${downloadPct}%` }}
                />
              </div>
            ) : null}
            {updateInfo.notes ? (
              <CardDescription className="whitespace-pre-line">
                {updateInfo.notes}
              </CardDescription>
            ) : null}
          </CardHeader>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="size-4 text-primary" />
              <CardTitle>构建溯源与技术栈基线</CardTitle>
            </div>
            {buildMeta?.gitSha ? (
              <Badge variant="neutral" className="font-mono tabular-nums">
                <GitCommitHorizontal className="size-3" />
                {buildMeta.gitSha} · {buildMeta.buildDate}
              </Badge>
            ) : null}
          </div>
          <CardDescription>
            前端渲染层与系统级虚拟网卡解耦，采用感知均匀 OKLCH 色彩空间、虚拟化设备列表与 Windows Named Pipe 高速 LocalAPI 通道。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2.5 rounded-md border border-border bg-muted/30 p-3 text-xs @md/page:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">桌面壳层与前端引擎</span>
              <span className="font-mono font-medium text-foreground tabular-nums">
                Tauri 2.12 · Rust 2024 · React 19.3
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">构建与设计系统</span>
              <span className="font-mono font-medium text-foreground tabular-nums">
                Vite 8.4 · Tailwind CSS 4.3 · Radix UI
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">增强引擎矩阵</span>
              <span className="font-mono font-medium text-foreground">
                cmdk · TanStack Virtual · jsonc-parser · Zod 4
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">内嵌内核与驱动基线</span>
              <span className="font-mono font-medium text-foreground tabular-nums">
                {(status?.version || `v${kernelBaseline}`).split("\n")[0]} · Wintun{" "}
                {buildMeta?.wintunVersion || "0.14.1"}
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
            本安装包随附的组网服务守护进程（<InlineCode>tailscaled.exe</InlineCode>）与命令行工具（
            <InlineCode>tailscale.exe</InlineCode>）基于上游{" "}
            <span className="font-medium text-foreground">tailscale/tailscale</span>{" "}
            开源仓库（<InlineCode>BSD-3-Clause</InlineCode>{" "}
            许可证）编译构建，完整许可证原文已随安装包分发于{" "}
            <InlineCode>resources/kernel/LICENSE-TAILSCALE.txt</InlineCode>。虚拟网卡驱动{" "}
            <InlineCode>wintun.dll</InlineCode> 由 WireGuard 项目官方预编译签名发布。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void safeOpenUrl(`https://github.com/${repoSlug}/releases`).catch(
                  (e) => toast.error(e instanceof Error ? e.message : String(e)),
                )
              }
            >
              <ExternalLink />
              TailCN 历史版本与 SHA256 校验单
            </Button>
            <Button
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
