import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export function SettingRow({
  label,
  description,
  badge,
  checked,
  disabled,
  onChange,
  className,
}: {
  label: string;
  description?: ReactNode;
  badge?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        "flex min-h-14 items-start justify-between gap-4 rounded-md border border-border bg-card px-3.5 py-2.5 transition-colors hover:bg-muted/30 sm:items-center",
        disabled && "opacity-65",
        className,
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={id} className="cursor-pointer text-xs font-medium text-foreground">
            {label}
          </Label>
          {badge}
        </div>
        {description ? (
          <p className="text-xs leading-relaxed text-muted-foreground text-pretty">
            {description}
          </p>
        ) : null}
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="shrink-0"
      />
    </div>
  );
}
