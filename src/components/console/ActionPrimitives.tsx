import type { ComponentProps, ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, PrimitiveButton } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Hint } from "@/components/ui/tooltip";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { cn } from "@/lib/utils";

/** 统一的可交互表面原语：供可点击卡片、设备瓦片、折叠标题栏与目录行复用 */
export function SurfaceAction({
  hint,
  hintSide,
  className,
  children,
  ...props
}: ComponentProps<typeof PrimitiveButton> & {
  hint?: ReactNode;
  hintSide?: "top" | "right" | "bottom" | "left";
}) {
  const btn = (
    <PrimitiveButton className={className} {...props}>
      {children}
    </PrimitiveButton>
  );
  return hint ? (
    <Hint content={hint} side={hintSide}>
      {btn}
    </Hint>
  ) : (
    btn
  );
}

/** 统一的可移除标签胶囊：供文件快传队列、ACL 策略条目与路由标签复用 */
export function RemovableTag({
  label,
  hint,
  icon,
  variant = "secondary",
  disabled,
  onRemove,
}: {
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  variant?: "secondary" | "info" | "neutral" | "outline";
  disabled?: boolean;
  onRemove: () => void;
}) {
  const inner = (
    <Badge variant={variant} className="max-w-full gap-1.5 py-1 pr-1 font-mono [&>svg]:shrink-0">
      {icon}
      <span className="min-w-0 flex-1 truncate text-[11px] leading-snug">{label}</span>
      <Button
        size="icon-xs"
        variant="ghost"
        disabled={disabled}
        aria-label="移除该条目"
        className="size-4 rounded-xs text-muted-foreground hover:bg-background/70 hover:text-foreground"
        onClick={onRemove}
      >
        <X className="size-3" />
      </Button>
    </Badge>
  );
  return hint ? <Hint content={hint}>{inner}</Hint> : inner;
}

/** 统一的仪表盘核心指标瓦片：支持等宽数字排版、悬浮说明与一键复制 */
export function MetricTile({
  label,
  value,
  subvalue,
  copyValue,
  hint,
  mono = true,
  accentTone = "default",
}: {
  label: string;
  value: string;
  subvalue?: ReactNode;
  copyValue?: string;
  hint?: ReactNode;
  mono?: boolean;
  accentTone?: "default" | "primary" | "success" | "warning";
}) {
  const { copiedKey, copyWithFeedback } = useCopyFeedback();
  const copied = copiedKey === "copied";

  return (
    <Card
      size="sm"
      className={cn(
        "relative overflow-hidden transition-colors",
        accentTone === "primary" && "border-primary/35",
        accentTone === "success" && "border-success/35",
        accentTone === "warning" && "border-warning/40",
      )}
    >
      <CardContent className="space-y-1.5">
        <div className="flex items-center justify-between gap-1.5 text-xs text-muted-foreground">
          <span className="min-w-0 truncate leading-snug">{label}</span>
          {copyValue ? (
            <Hint content={`复制 ${copyValue}`}>
              <Button
                size="xs"
                variant="ghost"
                className="h-5 px-1.5 text-[11px] text-primary"
                onClick={() =>
                  void copyWithFeedback(
                    copyValue,
                    "copied",
                    `已复制 ${copyValue}`,
                  )
                }
              >
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                {copied ? "已复制" : "复制"}
              </Button>
            </Hint>
          ) : null}
        </div>

        {hint ? (
          <Hint content={hint}>
            <div
              className={cn(
                "truncate text-sm leading-snug font-semibold tracking-tight text-foreground",
                mono && "font-mono tabular-nums",
              )}
            >
              {value}
            </div>
          </Hint>
        ) : (
          <div
            className={cn(
              "text-sm leading-snug font-semibold tracking-tight text-foreground whitespace-pre-wrap break-all",
              mono && "font-mono tabular-nums",
            )}
          >
            {value}
          </div>
        )}

        {subvalue ? (
          <div className="min-w-0 text-[11px] leading-snug text-muted-foreground break-words">{subvalue}</div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** 统一的空状态展示容器 */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-5 py-9 text-center">
      {icon ? (
        <span className="flex size-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
          {icon}
        </span>
      ) : null}
      <p className="text-xs font-medium text-foreground">{title}</p>
      {description ? (
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

/** 统一的状态呼吸指示点 */
export function StatusDot({
  tone,
  pulse = false,
}: {
  tone: "online" | "warning" | "info" | "offline";
  pulse?: boolean;
}) {
  const color =
    tone === "online"
      ? "bg-success"
      : tone === "warning"
        ? "bg-warning"
        : tone === "info"
          ? "bg-info"
          : "bg-muted-foreground/45";

  return (
    <span className="relative inline-flex size-2 shrink-0" aria-hidden>
      {pulse && tone === "online" ? (
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-55" />
      ) : null}
      <span className={cn("relative inline-flex size-2 rounded-full", color)} />
    </span>
  );
}
