import type { ClassValue } from "clsx";
import { cn } from "@/lib/utils";

/** Shared selected/unselected styles for chip / segmented controls. */
export function segmentedClass(selected: boolean, ...className: ClassValue[]) {
  return cn(
    selected
      ? "ring-2 ring-primary/35 ring-offset-2 ring-offset-background"
      : "text-muted-foreground",
    ...className,
  );
}
