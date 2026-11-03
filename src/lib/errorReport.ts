import type { KernelInfo, StatusView } from "@/lib/tailscale";

export type ErrorReportInput = {
  title?: string;
  message: string;
  page?: string;
  action?: string;
  kernel?: KernelInfo | null;
  status?: StatusView | null;
  extra?: Record<string, string | number | boolean | null | undefined>;
};

/** Structured dump for pasting into ChatGPT / Cursor / etc. */
export function buildAiErrorReport(input: ErrorReportInput): string {
  const {
    title = "TailCN 运行错误",
    message,
    page = "—",
    action = "—",
    kernel,
    status,
    extra,
  } = input;

  const lines: string[] = [
    "## TailCN 报错（请整段复制给 AI）",
    "",
    `- 时间：${new Date().toISOString()}`,
    `- 标题：${title}`,
    `- 页面：${page}`,
    `- 操作：${action}`,
    `- 用户代理：${typeof navigator !== "undefined" ? navigator.userAgent : "—"}`,
    "",
    "### 错误原文",
    "```",
    message.trim() || "(空)",
    "```",
    "",
    "### 本机组网状态",
    `- backendState：${status?.backendState ?? "无"}`,
    `- selfHost：${status?.selfHost || "—"}`,
    `- version：${status?.version?.split("\n")[0] || "—"}`,
    `- onlinePeers：${status?.pathSummary?.online ?? "—"}`,
    "",
    "### 内嵌内核",
    `- ready：${kernel?.ready ?? "—"}`,
    `- bundled：${kernel?.bundled ?? "—"}`,
    `- versionFile：${kernel?.versionFile || "—"}`,
    `- cliPath：${kernel?.cliPath || "—"}`,
    `- daemonPath：${kernel?.daemonPath || "—"}`,
    `- serviceImage：${kernel?.serviceImage || "—"}`,
    `- serviceOurs：${kernel?.serviceOurs ?? "—"}`,
    `- detail：${kernel?.detail || "—"}`,
    "",
  ];

  if (extra && Object.keys(extra).length) {
    lines.push("### 附加信息");
    for (const [k, v] of Object.entries(extra)) {
      lines.push(`- ${k}：${v ?? "—"}`);
    }
    lines.push("");
  }

  lines.push(
    "### 请 AI 重点排查",
    "1. Windows 服务 Tailscale 是否安装/启动，映像路径是否指向 TailCN\\kernel\\tailscaled.exe",
    "2. 是否缺少 wintun.dll、权限/UAC、与官方客户端服务冲突",
    "3. 根据错误原文给出可执行的修复步骤（中文）",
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
