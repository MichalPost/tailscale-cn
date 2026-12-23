import { useState } from "react";
import { Disc, ExternalLink, HardDrive, Unplug, Wrench } from "lucide-react";
import { toast } from "sonner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { SettingRow } from "@/components/console/SettingRow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InlineCode } from "@/components/ui/code";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  tsApi,
  type DriveMountsOverview,
  type WebClientStatus,
} from "@/lib/tailscale";

export function DriveMountCard({
  tailnetSegment,
  webclient,
  mountsInfo,
  busy,
  onReload,
}: {
  tailnetSegment: string;
  webclient: WebClientStatus | null;
  mountsInfo: DriveMountsOverview | null;
  busy: boolean;
  onReload: () => Promise<void>;
}) {
  const [mountLetter, setMountLetter] = useState(
    mountsInfo?.availableLetters[0] || "Z:",
  );
  const [mountSubpath, setMountSubpath] = useState("");
  const [mountPersistent, setMountPersistent] = useState(true);
  const [mounting, setMounting] = useState(false);
  const [fixingWc, setFixingWc] = useState(false);

  const wcHealthy =
    webclient && webclient.running && webclient.basicAuthLevel >= 2;
  const effectiveLetter =
    mountsInfo?.availableLetters.length &&
    !mountsInfo.availableLetters.includes(mountLetter)
      ? mountsInfo.availableLetters[0]
      : mountLetter;

  const handleFixWebClient = async () => {
    setFixingWc(true);
    try {
      await tsApi.ensureWebclient();
      toast.success("已配置 BasicAuthLevel=2 并启动 Windows WebClient 服务");
      await onReload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setFixingWc(false);
    }
  };

  const handleMountLetter = async () => {
    setMounting(true);
    try {
      const msg = await tsApi.driveMountLetter(
        effectiveLetter,
        mountSubpath.trim() || null,
        mountPersistent,
      );
      toast.success(msg);
      await onReload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setMounting(false);
    }
  };

  const handleUnmountLetter = async (letter: string) => {
    setMounting(true);
    try {
      const msg = await tsApi.driveUnmountLetter(letter);
      toast.success(msg);
      await onReload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setMounting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Disc className="size-4 text-primary" />
              Windows 网络驱动器一键映射中心
            </CardTitle>
            <CardDescription>
              自动使用原生 <InlineCode>\\100.100.100.100@8080\DavWWWRoot</InlineCode>{" "}
              高速挂载组网全网共享盘，可在资源管理器中像本地硬盘一样直接读写。
            </CardDescription>
          </div>
          {webclient ? (
            <Badge variant={wcHealthy ? "success" : "warning"}>
              WebClient：{wcHealthy ? "就绪 (BasicAuth=2)" : "待一键修复"}
            </Badge>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3.5">
        {webclient && !wcHealthy && webclient.supported ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-subtle/70 px-3.5 py-2.5 text-xs text-warning-subtle-foreground">
            <p className="min-w-0 flex-1 leading-relaxed">{webclient.detail}</p>
            <Button
              size="xs"
              loading={fixingWc}
              onClick={() => void handleFixWebClient()}
            >
              <Wrench />
              一键修复并启动 WebClient
            </Button>
          </div>
        ) : null}

        <div className="grid gap-3 @md/page:grid-cols-[130px_1fr_auto]">
          <div className="space-y-1.5">
            <Label className="text-xs">空闲盘符</Label>
            <Select value={effectiveLetter} onValueChange={setMountLetter}>
              <SelectTrigger className="w-full font-mono text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(mountsInfo?.availableLetters.length
                  ? mountsInfo.availableLetters
                  : ["Z:", "Y:", "X:", "W:", "V:"]
                ).map((l) => (
                  <SelectItem key={l} value={l} className="font-mono">
                    {l} 驱动器
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mount-subpath" className="text-xs">
              可选子路径（留空直接挂载全网根目录）
            </Label>
            <Input
              id="mount-subpath"
              className="font-mono text-xs"
              placeholder={`例如 ${tailnetSegment}/nas-home/media`}
              value={mountSubpath}
              onChange={(e) => setMountSubpath(e.target.value)}
            />
          </div>

          <div className="flex items-end">
            <Button
              size="default"
              loading={mounting}
              disabled={busy}
              onClick={() => void handleMountLetter()}
            >
              <HardDrive />
              挂载至 {effectiveLetter}
            </Button>
          </div>
        </div>

        <SettingRow
          label="重启 Windows 后自动重连此网络盘符"
          description="对应 net use /persistent:yes；开机登录桌面且组网连通后自动恢复该盘符。"
          checked={mountPersistent}
          onChange={setMountPersistent}
        />

        {mountsInfo && mountsInfo.mounted.length > 0 ? (
          <div className="space-y-2 border-t border-border/70 pt-3">
            <div className="text-xs font-semibold text-foreground">
              当前已挂载的 Taildrive 盘符 ({mountsInfo.mounted.length})
            </div>
            {mountsInfo.mounted.map((m) => (
              <div
                key={m.letter}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Badge variant="success" className="font-mono">
                    {m.letter}
                  </Badge>
                  <span className="truncate font-mono text-muted-foreground">
                    {m.remoteUrl}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      tsApi
                        .quickConnect("explorer", `${m.letter}\\`)
                        .catch((e) =>
                          toast.error(e instanceof Error ? e.message : String(e)),
                        );
                    }}
                  >
                    <ExternalLink />
                    打开盘符
                  </Button>
                  <InlineConfirmButton
                    size="xs"
                    variant="ghost"
                    icon={<Unplug />}
                    label="卸载"
                    confirmLabel="确认断开"
                    disabled={mounting}
                    onConfirm={() => handleUnmountLetter(m.letter)}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
