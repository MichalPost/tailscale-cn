import { Badge } from "@/components/ui/badge";
import { pathKindLabel } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function PathBadge({
  kind,
  className,
}: {
  kind?: string;
  className?: string;
}) {
  const variant =
    kind === "direct"
      ? "success"
      : kind === "derp"
        ? "warning"
        : kind === "peer-relay"
          ? "info"
          : kind === "self"
            ? "secondary"
            : kind === "idle"
              ? "neutral"
              : "outline";

  const dotClass =
    kind === "direct"
      ? "bg-success"
      : kind === "derp"
        ? "bg-warning"
        : kind === "peer-relay"
          ? "bg-info"
          : kind === "self"
            ? "bg-primary"
            : "bg-muted-foreground/60";

  return (
    <Badge variant={variant} className={cn("gap-1.5", className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} aria-hidden />
      {pathKindLabel(kind)}
    </Badge>
  );
}
