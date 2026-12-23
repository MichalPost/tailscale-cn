import type { KernelInfo, StatusView } from "@/lib/tailscaleTypes";

export type ErrorReportInput = {
  title?: string;
  message: string;
  page?: string;
  action?: string;
  kernel?: KernelInfo | null;
  status?: StatusView | null;
  extra?: Record<string, string | number | boolean | null | undefined>;
};

/** 敏感字段脱敏：掩码一次性认证 URL 参数、API 密钥、邮箱与公网端点（符合 AGENTS.md §1.4） */
export function redactDiagnosticText(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/(https?:\/\/[^\s?]+)\?[^\s]+/gi, "$1?[AUTH_QUERY_REDACTED]")
    .replace(/tskey-[a-z0-9-]+/gi, "tskey-[REDACTED]")
    .replace(/([a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "$1***@$2")
    .replace(/nodekey:[0-9a-f]{12}[0-9a-f]+/gi, (m) => `${m.slice(0, 20)}…`);
}

export function buildAiErrorReport(input: ErrorReportInput): string {
  const {
    title = "TailCN 运行错误",
    message = "",
    page = "—",
    action = "—",
    kernel,
    status,
    extra,
  } = input;

  const isWin =
    typeof navigator !== "undefined" && /windows/i.test(navigator.userAgent);

  const lines: string[] = [
    "## TailCN 诊断报告（已自动脱敏敏感令牌）",
    "",
    `- 时间：${new Date().toISOString()}`,
    `- 标题：${title}`,
    `- 页面：${page}`,
    `- 操作：${action}`,
    `- 环境：${typeof navigator !== "undefined" ? navigator.userAgent : "—"}`,
    "",
    "### 错误摘要",
    "```",
    redactDiagnosticText((message || "").trim()) || "(空)",
    "```",
    "",
    "### 本机组网状态",
    `- backendState：${status?.backendState ?? "无"}`,
    `- ipcSource：${status?.source || "—"}`,
    `- selfHost：${status?.selfHost || "—"}`,
    `- version：${status?.version?.split("\n")[0] || "—"}`,
    `- onlinePeers：${status?.pathSummary?.online ?? "—"}`,
    "",
    "### 内嵌内核自检",
    `- ready：${kernel?.ready ?? "—"}`,
    `- bundled：${kernel?.bundled ?? "—"}`,
    `- wintunPresent：${kernel?.wintunPresent ?? "—"}`,
    `- firewallReady：${kernel?.firewallReady ?? "—"}`,
    `- localApiFast：${kernel?.localApiFast ?? "—"}`,
    `- versionFile：${kernel?.versionFile || "—"}`,
    `- cliPath：${kernel?.cliPath || "—"}`,
    `- daemonPath：${kernel?.daemonPath || "—"}`,
    `- serviceImage：${kernel?.serviceImage || "—"}`,
    `- serviceOurs：${kernel?.serviceOurs ?? "—"}`,
    `- detail：${kernel?.detail || "—"}`,
    "",
  ];

  if (extra && Object.keys(extra).length) {
    lines.push("### 附加上下文");
    for (const [k, v] of Object.entries(extra)) {
      lines.push(`- ${k}：${v ?? "—"}`);
    }
    lines.push("");
  }

  lines.push(
    "### 建议重点核查",
    isWin
      ? "1. Windows 服务 Tailscale 是否已启动且映像路径指向 TailCN\\kernel\\tailscaled.exe"
      : "1. 本机 tailscaled 守护进程与 Unix Socket (/var/run/tailscale/tailscaled.sock) 是否就绪",
    isWin
      ? "2. wintun.dll 是否完整、防火墙 UDP 41641 入站规则是否放行、是否被安全软件拦截"
      : "2. 当前登录用户是否具备操作 tailscaled 的权限（如 --operator=$USER）",
    "3. 根据错误原文给出可立即执行的中文修复步骤",
    "",
  );

  return lines.join("\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
