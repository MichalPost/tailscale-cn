import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { KernelInfo, StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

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

/** Windows 组网服务（daemon）启停；与「连接」开关（up/down）不是一回事。 */
export function KernelBanner({
  status,
  kernel,
  error,
  busy,
  onStartKernel,
  onStopKernel,
}: {
  status: StatusView | null;
  kernel: KernelInfo | null;
  error: string | null;
  busy: boolean;
  onStartKernel: () => void;
  onStopKernel: () => void;
}) {
  const down = needsKernelHelp(status, kernel);

  return (
    <Card
      className={cn(
        "mb-4",
        down
          ? "border-amber-500/40 bg-amber-500/5"
          : "border-border/70 bg-card/80",
      )}
    >
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="space-y-1 text-sm">
          <p className="font-medium">
            组网服务{down ? "未就绪" : "运行中"}
          </p>
          <p className="text-muted-foreground">
            {down
              ? error ||
                kernel?.detail ||
                "Windows 服务名 Tailscale。关掉官方客户端后常见停服——点「启动」用内嵌内核拉起；「停止」会关掉整套守护进程（不同于仅断开连接）。"
              : kernel?.detail ||
                "守护进程在跑。点「停止」可关闭 Windows 服务；仅想下线请用总览里的「连接」开关。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy || !down}
            onClick={onStartKernel}
          >
            {busy && down ? <Loader2 className="animate-spin" /> : null}
            启动
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || down}
            onClick={onStopKernel}
          >
            {busy && !down ? <Loader2 className="animate-spin" /> : null}
            停止
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
