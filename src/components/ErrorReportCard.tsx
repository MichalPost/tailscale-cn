import { useMemo, useState } from "react";
import { Bot, Check, Copy, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  buildAiErrorReport,
  copyText,
  redactDiagnosticText,
  type ErrorReportInput,
} from "@/lib/errorReport";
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
  className,
}: ErrorReportInput & {
  onDismiss?: () => void;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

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
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="关闭错误提示"
                onClick={onDismiss}
              >
                <X />
              </Button>
            ) : null}
          </div>

          <pre className="max-h-36 overflow-auto rounded-md border border-destructive/20 bg-card p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-foreground">
            {redactDiagnosticText(message.trim())}
          </pre>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="xs"
              onClick={() =>
                void copyText(report).then((ok) => {
                  if (ok) {
                    setCopied(true);
                    toast.success("已复制脱敏诊断报告");
                    window.setTimeout(() => setCopied(false), 2000);
                  } else {
                    toast.error("复制失败");
                  }
                })
              }
            >
              {copied ? <Check /> : <Bot />}
              {copied ? "已复制诊断报告" : "复制脱敏诊断"}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                void copyText(redactDiagnosticText(message.trim())).then((ok) => {
                  if (ok) toast.success("已复制错误摘要");
                  else toast.error("复制失败");
                })
              }
            >
              <Copy />
              复制错误摘要
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
