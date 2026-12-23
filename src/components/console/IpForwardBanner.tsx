import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldAlert, Zap } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { tsApi, type IpForwardHint } from "@/lib/tailscale";

export function IpForwardBanner({ active }: { active: boolean }) {
  const [hint, setHint] = useState<IpForwardHint | null>(null);
  const [fixing, setFixing] = useState(false);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    tsApi
      .ipForwardHint()
      .then((res) => {
        if (alive) setHint(res);
      })
      .catch(() => {
        /* ignore probe errors */
      });
    return () => {
      alive = false;
    };
  }, [active]);

  if (!active || !hint) return null;

  const handleEnable = async () => {
    setFixing(true);
    try {
      const updated = await tsApi.enableIpForward();
      setHint(updated);
      toast.success("已开启 Windows IP 转发并写入 IPEnableRouter=1 注册表");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setFixing(false);
    }
  };

  if (hint.ok && hint.registryPersistent) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/35 bg-success-subtle/60 px-3.5 py-2 text-xs text-foreground">
        <span className="flex min-w-0 flex-1 items-center gap-2 leading-relaxed">
          <CheckCircle2 className="size-3.5 shrink-0 text-success" />
          <span className="min-w-0 break-words">{hint.detail}</span>
        </span>
        <Badge variant="success">跨网卡转发就绪</Badge>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-subtle/75 px-3.5 py-2.5 text-xs text-warning-subtle-foreground">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2 font-semibold">
          <ShieldAlert className="size-3.5 shrink-0 text-warning" />
          <span>
            {hint.ok ? "Windows IP 转发尚未持久化" : "需开启 Windows 系统 IP 转发"}
          </span>
        </div>
        <p className="leading-relaxed">{hint.detail}</p>
      </div>
      <Button
        size="xs"
        variant="default"
        disabled={fixing}
        onClick={() => void handleEnable()}
      >
        {fixing ? <Loader2 className="animate-spin" /> : <Zap />}
        一键开启 Windows IP 转发
      </Button>
    </div>
  );
}
