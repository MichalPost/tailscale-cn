import { useMemo } from "react";
import { Bot, Check, Copy, TriangleAlert, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  buildAiErrorReport,
  redactDiagnosticText,
  type ErrorReportInput,
} from "@/lib/errorReport";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { cn } from "@/lib/utils";

export function ErrorReportCard({
  title = "操作遇到问题",
  message,
  page,
  action,
  kernel,
  status,
  extra,
  onDismiss,
  onFixClash,
  fixingClash = false,
  className,
}: ErrorReportInput & {
  onDismiss?: () => void;
  onFixClash?: () => void;
  fixingClash?: boolean;
  className?: string;
}) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"report" | "msg">();

  const backendState = status?.backendState;
  const selfHost = status?.selfHost;
  const version = status?.version;
  const onlinePeers = status?.pathSummary?.online;
  const ipcSource = status?.source;

  const report = useMemo(
    () =>
      buildAiErrorReport({
        title,
        message,
        page,
        action,
        kernel,
        status: status
          ? ({
              backendState,
              selfHost,
              version,
              source: ipcSource,
              pathSummary: { online: onlinePeers ?? 0 },
            } as ErrorReportInput["status"])
          : null,
        extra,
      }),
    [
      title,
      message,
      page,
      action,
      kernel,
      backendState,
      selfHost,
      version,
      onlinePeers,
      ipcSource,
      extra,
    ],
  );

  if (!message?.trim()) return null;

  const redactedMsg = redactDiagnosticText(message.trim());
  const isClashProxyIssue =
    /fake-ip|clash|mihomo|coordination server|controlplane\.tailscale\.com/i.test(
      message,
    );

  return (
    <div
      role="alert"
      className={cn(
        "mb-4 rounded-lg border border-destructive/35 bg-destructive-subtle/50 p-3.5",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-destructive/15 text-destructive">
          <TriangleAlert className="size-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-destructive">{title}</p>
            {onDismiss ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="关闭错误提示"
                onClick={onDismiss}
              >
                <X />
              </Button>
            ) : null}
          </div>

          <ScrollArea className="max-h-36 rounded-md border border-destructive/20 bg-card">
            <CodeBlock className="p-2.5 text-foreground">
              {redactedMsg}
            </CodeBlock>
          </ScrollArea>

          <div className="flex flex-wrap items-center gap-2">
            {isClashProxyIssue && onFixClash ? (
              <Button
                size="xs"
                variant="secondary"
                loading={fixingClash}
                onClick={onFixClash}
              >
                {!fixingClash ? <Wrench /> : null}
                一键修复 Clash 绕过
              </Button>
            ) : null}
            <Button
              size="xs"
              onClick={() =>
                void copyWithFeedback(
                  report,
                  "report",
                  "已复制脱敏诊断报告",
                )
              }
            >
              {copiedKey === "report" ? <Check /> : <Bot />}
              {copiedKey === "report" ? "已复制诊断报告" : "复制脱敏诊断"}
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void copyWithFeedback(redactedMsg, "msg", "已复制错误摘要")
              }
            >
              {copiedKey === "msg" ? <Check /> : <Copy />}
              复制错误摘要
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
