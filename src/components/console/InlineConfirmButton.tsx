import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function InlineConfirmButton({
  label,
  confirmLabel = "确认执行",
  icon,
  disabled,
  loading,
  size = "sm",
  variant = "destructive",
  onConfirm,
}: {
  label: ReactNode;
  confirmLabel?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  size?: "xs" | "sm" | "default";
  variant?: "destructive" | "outline" | "ghost";
  onConfirm: () => void | Promise<unknown>;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [armed]);

  return (
    <Button
      type="button"
      size={size}
      variant={armed ? "destructive-solid" : variant}
      disabled={disabled}
      loading={loading}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        void onConfirm();
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </Button>
  );
}
