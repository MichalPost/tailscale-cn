import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { KernelInfo, StatusView } from "@/lib/tailscale";

export function needsKernelHelp(
  status: StatusView | null,
  kernel: KernelInfo | null,
) {
  const backend = status?.backendState;
  // Stopped = user/IPN intentionally down (daemon still up). NoState / missing status = service problem.
  return (
    !status ||
    (kernel != null && !kernel.ready) ||
    backend === "NoState"
  );
}

export function KernelBanner({
  status,
  kernel,
  error,
  busy,
  onEnsureKernel,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
  error: string | null;
  busy: boolean;
  onEnsureKernel: () => void;
}) {
  if (!needsKernelHelp(status, kernel)) return null;

  return (
    <Card className="mb-4 border-amber-500/40 bg-amber-500/5">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="space-y-1 text-sm">
          <p className="font-medium">组网服务未就绪</p>
          <p className="text-muted-foreground">
            {error ||
              kernel?.detail ||
              "与官方共用 Windows 服务名 Tailscale。关掉官方窗口后服务可能停掉——点右侧用内嵌内核拉起，不必再开官方客户端。"}
          </p>
        </div>
        <Button type="button" size="sm" disabled={busy} onClick={onEnsureKernel}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          启动组网服务
        </Button>
      </CardContent>
    </Card>
  );
}
