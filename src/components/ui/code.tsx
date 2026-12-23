import * as React from "react";
import { cn } from "@/lib/utils";

function InlineCode({ className, ...props }: React.ComponentProps<"code">) {
  return (
    <code
      data-slot="inline-code"
      className={cn(
        "rounded border border-border/60 bg-muted/80 px-1.5 py-0.5 font-mono text-[11px] leading-snug text-foreground break-all",
        className,
      )}
      {...props}
    />
  );
}

function CodeBlock({ className, ...props }: React.ComponentProps<"pre">) {
  return (
    <pre
      data-slot="code-block"
      className={cn(
        "font-mono text-xs leading-relaxed whitespace-pre-wrap break-words",
        className,
      )}
      {...props}
    />
  );
}

export { InlineCode, CodeBlock };
