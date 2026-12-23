import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KeyRound } from "lucide-react";
import { cloudApi, type ApiDevice, type CloudCreds } from "@/lib/cloudApi";

export function CloudDeviceDetailForm({
  creds,
  device,
  busyRow,
  nameDraft,
  ipDraft,
  tagsDraft,
  routesDraft,
  onNameChange,
  onIpChange,
  onTagsChange,
  onRoutesChange,
  onRunOp,
}: {
  creds: CloudCreds;
  device: ApiDevice;
  busyRow: boolean;
  nameDraft: string;
  ipDraft: string;
  tagsDraft: string;
  routesDraft: string;
  onNameChange: (v: string) => void;
  onIpChange: (v: string) => void;
  onTagsChange: (v: string) => void;
  onRoutesChange: (v: string) => void;
  onRunOp: (id: string, okMsg: string, fn: () => Promise<unknown>) => Promise<void>;
}) {
  return (
    <div className="mt-3 space-y-3 border-t border-border/70 pt-3">
      <div className="grid gap-3 @2xl/page:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">云端设备名</Label>
          <div className="flex gap-1.5">
            <Input
              className="min-w-0 flex-1 font-mono text-xs"
              value={nameDraft}
              onChange={(e) => onNameChange(e.target.value)}
            />
            <Button
              size="xs"
              disabled={busyRow || !nameDraft.trim()}
              onClick={() =>
                void onRunOp(device.id, "已更新云端设备名", () =>
                  cloudApi.setDeviceName(creds, device.id, nameDraft.trim()),
                )
              }
            >
              保存
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs">指定组网 IPv4 (100.x)</Label>
          <div className="flex gap-1.5">
            <Input
              className="min-w-0 flex-1 font-mono text-xs"
              value={ipDraft}
              onChange={(e) => onIpChange(e.target.value)}
            />
            <Button
              size="xs"
              variant="outline"
              disabled={busyRow || !ipDraft.trim()}
              onClick={() =>
                void onRunOp(device.id, "已更新组网 IPv4", () =>
                  cloudApi.setDeviceIp(creds, device.id, ipDraft.trim()),
                )
              }
            >
              分配 IP
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs">访问控制标签（逗号分隔）</Label>
          <div className="flex gap-1.5">
            <Input
              className="min-w-0 flex-1 font-mono text-xs"
              placeholder="tag:server, tag:prod"
              value={tagsDraft}
              onChange={(e) => onTagsChange(e.target.value)}
            />
            <Button
              size="xs"
              variant="outline"
              disabled={busyRow}
              onClick={() => {
                const list = tagsDraft
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean)
                  .map((x) => (x.startsWith("tag:") ? x : `tag:${x}`));
                void onRunOp(device.id, "已更新设备标签", () =>
                  cloudApi.setDeviceTags(creds, device.id, list),
                );
              }}
            >
              应用标签
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <Label className="text-xs break-all">
            放行子网路由（已宣告：{device.advertisedRoutes.join(", ") || "无"}）
          </Label>
          <div className="flex gap-1.5">
            <Input
              className="min-w-0 flex-1 font-mono text-xs"
              placeholder="192.168.1.0/24, 0.0.0.0/0"
              value={routesDraft}
              onChange={(e) => onRoutesChange(e.target.value)}
            />
            <Button
              size="xs"
              variant="outline"
              disabled={busyRow}
              onClick={() => {
                const list = routesDraft
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean);
                void onRunOp(device.id, "已更新已启用子网路由列表", () =>
                  cloudApi.setDeviceRoutes(creds, device.id, list),
                );
              }}
            >
              保存路由
            </Button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          size="xs"
          variant="outline"
          disabled={busyRow}
          onClick={() =>
            void onRunOp(
              device.id,
              device.keyExpiryDisabled
                ? "已恢复密钥定期过期策略"
                : "已设为密钥永不过期",
              () =>
                cloudApi.setDeviceKeyExpiry(
                  creds,
                  device.id,
                  !device.keyExpiryDisabled,
                ),
            )
          }
        >
          <KeyRound />
          {device.keyExpiryDisabled ? "恢复密钥定期过期" : "设为密钥永不过期"}
        </Button>

        <InlineConfirmButton
          size="xs"
          variant="outline"
          label="立即使节点密钥失效"
          confirmLabel="确认强制重新登录"
          disabled={busyRow}
          onConfirm={() =>
            onRunOp(device.id, "已使该设备密钥立即过期", () =>
              cloudApi.expireDevice(creds, device.id),
            )
          }
        />
      </div>
    </div>
  );
}
