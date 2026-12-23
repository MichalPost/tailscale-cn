import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "group/badge inline-flex min-h-5.5 w-fit max-w-full shrink-0 items-center justify-center gap-1 rounded-md border px-2 py-0.5 text-xs leading-snug font-medium whitespace-nowrap transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a]:hover:opacity-90",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground [a]:hover:bg-muted",
        destructive:
          "border-destructive/30 bg-destructive-subtle text-destructive [a]:hover:bg-destructive/15",
        success:
          "border-success/30 bg-success-subtle text-success [a]:hover:bg-success/15",
        warning:
          "border-warning/35 bg-warning-subtle text-warning [a]:hover:bg-warning/15",
        info: "border-info/30 bg-info-subtle text-info [a]:hover:bg-info/15",
        neutral:
          "border-border bg-muted/70 text-muted-foreground [a]:hover:text-foreground",
        outline:
          "border-border bg-card text-foreground [a]:hover:bg-muted [a]:hover:text-foreground",
        ghost:
          "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
        link: "border-transparent text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
