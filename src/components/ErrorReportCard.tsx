import { useMemo, useState } from "react";
import { Bot, Check, Copy, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  buildAiErrorReport,
  copyText,
  type ErrorReportInput,
} from "@/lib/errorReport";
import { cn } from "@/lib/utils";

export function ErrorReportCard({
  title = "出错了",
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
  const [open, setOpen] = useState(true);

  const report = useMemo(
    () =>
      buildAiErrorReport({
        title,
        message,
        page,
        action,
        kernel,
        status,
        extra,
      }),
    [title, message, page, action, kernel, status, extra],
  );

  if (!message?.trim() || !open) return null;

  return (
    <Card
      className={cn(
        "mb-4 border-destructive/40 bg-destructive/5 shadow-sm",
        className,
      )}
      role="alert"
    >
      <CardContent className="space-y-3 py-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
            <TriangleAlert className="size-4" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-destructive">{title}</p>
              {onDismiss ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="关闭"
                  onClick={() => {
                    setOpen(false);
                    onDismiss();
                  }}
                >
                  <X />
                </Button>
              ) : null}
            </div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-destructive/20 bg-background/70 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
              {message.trim()}
            </pre>
            <p className="text-[11px] text-muted-foreground">
              点「复制给 AI」可带走完整诊断（版本、内核路径、状态），直接粘贴到对话里。
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pl-12">
          <Button
            type="button"
            size="sm"
            onClick={() =>
              void copyText(report).then((ok) => {
                if (ok) {
                  setCopied(true);
                  toast.success("已复制，可粘贴给 AI");
                  window.setTimeout(() => setCopied(false), 2000);
                } else {
                  toast.error("复制失败，请手动全选上方错误文本");
                }
              })
            }
          >
            {copied ? <Check /> : <Bot />}
            {copied ? "已复制" : "复制给 AI"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              void copyText(message.trim()).then((ok) => {
                if (ok) toast.success("已复制错误原文");
                else toast.error("复制失败");
              })
            }
          >
            <Copy />
            只复制原文
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
