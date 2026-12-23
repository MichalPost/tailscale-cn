import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageContainer({
  children,
  className,
  wide = false,
}: {
  children: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "@container/page mx-auto flex flex-col gap-[var(--page-gap)] pb-6 motion-safe:animate-fade-in",
        wide ? "max-w-6xl" : "max-w-5xl",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  badge,
  actions,
}: {
  title: string;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="relative flex flex-wrap items-start justify-between gap-3 border-b border-border/80 pb-3.5 before:absolute before:top-0.5 before:left-0 before:h-5 before:w-0.5 before:rounded-full before:bg-primary">
      <div className="min-w-0 flex-1 basis-56 space-y-1 pl-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="min-w-0 text-lg leading-snug font-semibold tracking-tight text-foreground @md/page:text-xl">
            {title}
          </h1>
          {badge}
        </div>
        {description ? (
          <div className="text-xs leading-relaxed text-muted-foreground text-pretty">
            {description}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
