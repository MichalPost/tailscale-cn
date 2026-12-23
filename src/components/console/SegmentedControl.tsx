import type { ReactNode } from "react";
import { PrimitiveButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  disabled?: boolean;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: {
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-border/80 bg-muted/75 p-0.5",
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <PrimitiveButton
            key={opt.value}
            disabled={opt.disabled}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex min-h-7.5 min-w-0 max-w-full items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs leading-snug font-medium whitespace-nowrap transition-all",
              active
                ? "border border-border/70 bg-card text-foreground shadow-2xs"
                : "border border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {opt.label}
            {typeof opt.count === "number" ? (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[11px] leading-normal tabular-nums",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "bg-background/70 text-muted-foreground",
                )}
              >
                {opt.count}
              </span>
            ) : null}
          </PrimitiveButton>
        );
      })}
    </div>
  );
}
