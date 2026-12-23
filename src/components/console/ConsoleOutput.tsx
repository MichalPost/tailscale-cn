import { Check, Copy, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code";
import { ScrollArea } from "@/components/ui/scroll-area";
import { redactDiagnosticText } from "@/lib/errorReport";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { cn } from "@/lib/utils";

export function ConsoleOutput({
  title,
  value,
  onClear,
  isError = false,
  maxHeightClass = "max-h-72",
  emptyText,
}: {
  title: string;
  value: string;
  onClear?: () => void;
  isError?: boolean;
  maxHeightClass?: string;
  emptyText?: string;
}) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback<"raw" | "redacted">();

  if (!value.trim() && !emptyText) return null;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-md border",
        isError
          ? "border-destructive/35 bg-destructive-subtle/40"
          : "border-border bg-muted/35",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-card/85 px-3 py-1.5">
        <span
          className={cn(
            "min-w-0 text-xs leading-snug font-medium break-words",
            isError ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {title}
        </span>
        {value.trim() ? (
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                void copyWithFeedback(
                  redactDiagnosticText(value.trim()),
                  "redacted",
                  "已脱敏复制（敏感令牌已自动掩码）",
                )
              }
            >
              {copiedKey === "redacted" ? <Check /> : <ShieldCheck />}
              脱敏复制
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                void copyWithFeedback(
                  value.trim(),
                  "raw",
                  "已复制完整原文",
                )
              }
            >
              {copiedKey === "raw" ? <Check /> : <Copy />}
              复制原文
            </Button>
            {onClear ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="清空输出"
                onClick={onClear}
              >
                <X />
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <ScrollArea className={cn("w-full", maxHeightClass)}>
        <CodeBlock
          className={cn(
            "p-3",
            isError ? "text-destructive" : "text-foreground",
          )}
        >
          {value.trim() || emptyText}
        </CodeBlock>
      </ScrollArea>
    </div>
  );
}
