import { useState } from "react";
import { CheckCircle2, Download, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { SettingRow } from "@/components/console/SettingRow";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { probeUpdate, type UpdateCheckResult } from "@/lib/desktop";

export function ClientUpdateCard({
  kernelVersion,
  autoUpdateSupported,
  autoUpdateApply,
  busy,
  onToggleAutoUpdate,
}: {
  kernelVersion: string;
  autoUpdateSupported: boolean;
  autoUpdateApply: boolean;
  busy: boolean;
  onToggleAutoUpdate: (want: boolean) => void;
}) {
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await probeUpdate();
      setUpdateInfo(res);
      if (!res.available) toast.success("当前已是最新版本客户端");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <CardTitle>客户端与内嵌内核更新</CardTitle>
          </div>
          <Button
            size="sm"
            variant="outline"
            loading={checkingUpdate}
            onClick={() => void handleCheckUpdate()}
          >
            <RefreshCw />
            检查安装包更新
          </Button>
        </div>
        <CardDescription>
          内嵌内核（基线 {kernelVersion}）随安装包一体升级，支持 NSIS 签名热升级与 GitHub Release 双通道。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {updateInfo?.available ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary/35 bg-accent/40 px-3.5 py-2.5 text-xs">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-semibold text-foreground">
                发现新版本 v{updateInfo.version}
              </p>
              {updateInfo.notes ? (
                <p className="line-clamp-2 text-muted-foreground">
                  {updateInfo.notes}
                </p>
              ) : null}
            </div>
            <Button
              size="sm"
              loading={installingUpdate}
              onClick={async () => {
                if (!updateInfo.install) return;
                setInstallingUpdate(true);
                setDownloadPct(0);
                try {
                  await updateInfo.install((pct) => setDownloadPct(pct));
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                } finally {
                  setInstallingUpdate(false);
                  setDownloadPct(null);
                }
              }}
            >
              <Download />
              {updateInfo.channel === "tauri-signed"
                ? downloadPct !== null
                  ? `下载中 ${downloadPct}%`
                  : "确认下载并重启更新"
                : "前往下载 NSIS 安装包"}
            </Button>
          </div>
        ) : updateInfo && !updateInfo.available ? (
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <CheckCircle2 className="size-3.5 shrink-0 text-success" />
            客户端与内嵌内核均处于最新状态。
          </div>
        ) : null}

        {autoUpdateSupported ? (
          <SettingRow
            label="内核自动安装更新"
            description="仅在使用系统独立安装的官方发行版内核时可用。"
            checked={autoUpdateApply}
            disabled={busy}
            onChange={onToggleAutoUpdate}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
