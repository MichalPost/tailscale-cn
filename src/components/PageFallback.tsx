import { Loader2 } from "lucide-react";

export function PageFallback() {
  return (
    <div
      className="flex min-h-48 flex-col items-center justify-center gap-2 text-sm text-muted-foreground motion-safe:animate-fade-in"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="size-5 animate-spin text-primary" />
      <span>正在加载…</span>
    </div>
  );
}
