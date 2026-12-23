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
import { Input } from "@/components/ui/input";
import type { TailnetSettingsView } from "@/lib/cloudApi";

export function CloudSecuritySettingsCard({
  settings,
  keyDays,
  savingKey,
  onKeyDaysChange,
  onPatchSetting,
}: {
  settings: TailnetSettingsView | null;
  keyDays: string;
  savingKey: string | null;
  onKeyDaysChange: (next: string) => void;
  onPatchSetting: (key: string, patch: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>组网安全与准入全局设置</CardTitle>
        <CardDescription>
          控制新设备/新成员人工审批、HTTPS 证书签发能力、网络流日志审计及默认密钥轮换周期。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5">
        <SettingRow
          label="新设备入网需管理员审批 (Device Approval)"
          checked={Boolean(settings?.devicesApprovalOn)}
          disabled={!settings || savingKey !== null}
          onChange={(v: boolean) =>
            void onPatchSetting("dev-app", { devicesApprovalOn: v })
          }
        />
        <SettingRow
          label="新成员加入需管理员审批 (User Approval)"
          checked={Boolean(settings?.usersApprovalOn)}
          disabled={!settings || savingKey !== null}
          onChange={(v: boolean) =>
            void onPatchSetting("usr-app", { usersApprovalOn: v })
          }
        />
        <SettingRow
          label="启用组网 HTTPS 证书签发（组网服务分享 / 公网暴露前置条件）"
          checked={Boolean(settings?.httpsEnabled)}
          disabled={!settings || savingKey !== null}
          onChange={(v: boolean) =>
            void onPatchSetting("https", { httpsEnabled: v })
          }
        />
        <SettingRow
          label="开启网络流审计日志 (Network Flow Logging)"
          checked={Boolean(settings?.networkFlowLoggingOn)}
          disabled={!settings || savingKey !== null}
          onChange={(v: boolean) =>
            void onPatchSetting("flow", { networkFlowLoggingOn: v })
          }
        />
        <SettingRow
          label="采集终端设备姿态标识 (Device Posture Identity)"
          checked={Boolean(settings?.postureIdentityCollectionOn)}
          disabled={!settings || savingKey !== null}
          onChange={(v: boolean) =>
            void onPatchSetting("posture", { postureIdentityCollectionOn: v })
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3.5 py-2.5">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-medium text-foreground">
              设备节点密钥默认有效期（天，1–180）
            </p>
            <p className="text-xs text-muted-foreground">
              到期后终端需重新完成身份认证，除非单台设备开启了「密钥永不过期」。
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Input
              className="w-24 font-mono text-xs tabular-nums"
              value={keyDays}
              placeholder="180"
              onChange={(e) => onKeyDaysChange(e.target.value)}
            />
            <Button
              size="xs"
              loading={savingKey === "days"}
              disabled={!settings || !keyDays.trim()}
              onClick={() => {
                const n = Number(keyDays.trim());
                if (!Number.isInteger(n) || n < 1 || n > 180) {
                  toast.error("密钥有效期须为 1 至 180 之间的整数天");
                  return;
                }
                void onPatchSetting("days", { devicesKeyDurationDays: n });
              }}
            >
              应用周期
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
