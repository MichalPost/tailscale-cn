import { useState } from "react";
import { MailPlus, Plus, Share2 } from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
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
import { cloudApi, type CloudCreds } from "@/lib/cloudApi";

export function CloudInvitesPanel({ creds }: { creds: CloudCreds }) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [outTitle, setOutTitle] = useState("接口响应详情");
  const [outBody, setOutBody] = useState("");
  const [outErr, setOutErr] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [shareDeviceId, setShareDeviceId] = useState("");
  const [shareEmail, setShareEmail] = useState("");

  const execRaw = async (
    key: string,
    title: string,
    method: string,
    path: string,
    bodyObj?: unknown,
  ) => {
    setBusyKey(key);
    try {
      const res = await cloudApi.call(creds, {
        method,
        path,
        body: bodyObj !== undefined ? JSON.stringify(bodyObj) : null,
      });
      const ok = res.status >= 200 && res.status < 300;
      let pretty = res.body;
      try {
        pretty = JSON.stringify(JSON.parse(res.body), null, 2);
      } catch {
        /* keep raw */
      }
      setOutTitle(`${title} (HTTP ${res.status})`);
      setOutBody(pretty);
      setOutErr(!ok);
      if (ok) toast.success(`${title}执行成功`);
      else toast.error(`${title}返回 HTTP ${res.status}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setOutTitle(`${title}失败`);
      setOutBody(msg);
      setOutErr(true);
      toast.error(msg.slice(0, 160));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 @2xl/page:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <MailPlus className="size-4 text-primary" />
              <CardTitle>邀请新成员加入组网</CardTitle>
            </div>
            <CardDescription>
              调用{" "}
              <InlineCode>POST /tailnet/&#123;tailnet&#125;/user-invites</InlineCode>
              （标准数组载荷）发送邮件或生成专属邀请链接。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">受邀人邮箱（留空则仅生成通用邀请链接）</Label>
              <Input
                className="font-mono text-xs"
                placeholder="colleague@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">预设成员角色</Label>
              <Select value={inviteRole} onValueChange={setInviteRole}>
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">普通成员 (Member)</SelectItem>
                  <SelectItem value="admin">管理员 (Admin)</SelectItem>
                  <SelectItem value="it-admin">IT 管理员 (IT Admin)</SelectItem>
                  <SelectItem value="network-admin">网络管理员 (Network Admin)</SelectItem>
                  <SelectItem value="auditor">审计员 (Auditor)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="xs"
                loading={busyKey === "usr-inv"}
                onClick={() =>
                  void execRaw(
                    "usr-inv",
                    "创建成员邀请",
                    "POST",
                    "/tailnet/{tailnet}/user-invites",
                    [
                      {
                        role: inviteRole,
                        ...(inviteEmail.trim()
                          ? { email: inviteEmail.trim() }
                          : {}),
                      },
                    ],
                  )
                }
              >
                <Plus />
                发送 / 生成成员邀请
              </Button>
              <Button
                size="xs"
                variant="outline"
                loading={busyKey === "usr-inv-list"}
                onClick={() =>
                  void execRaw(
                    "usr-inv-list",
                    "查询已发出的成员邀请",
                    "GET",
                    "/tailnet/{tailnet}/user-invites",
                  )
                }
              >
                查看待接受邀请
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Share2 className="size-4 text-primary" />
              <CardTitle>跨组网外部设备共享 (Node Share)</CardTitle>
            </div>
            <CardDescription>
              调用{" "}
              <InlineCode>POST /device/&#123;id&#125;/device-invites</InlineCode>{" "}
              将单台设备点对点共享给外部账号。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">设备 ID（可在「设备与路由审批」中获取）</Label>
              <Input
                className="font-mono text-xs"
                placeholder="例如 123456789012345"
                value={shareDeviceId}
                onChange={(e) => setShareDeviceId(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">外部接收人邮箱（可选）</Label>
              <Input
                className="font-mono text-xs"
                placeholder="partner@external.com"
                value={shareEmail}
                onChange={(e) => setShareEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="xs"
                disabled={!shareDeviceId.trim()}
                loading={busyKey === "dev-inv"}
                onClick={() =>
                  void execRaw(
                    "dev-inv",
                    "创建设备外部共享邀请",
                    "POST",
                    `/device/${encodeURIComponent(shareDeviceId.trim())}/device-invites`,
                    [
                      {
                        allowExitNode: false,
                        ...(shareEmail.trim()
                          ? { email: shareEmail.trim() }
                          : {}),
                      },
                    ],
                  )
                }
              >
                <Plus />
                生成设备共享邀请
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={!shareDeviceId.trim()}
                loading={busyKey === "dev-inv-list"}
                onClick={() =>
                  void execRaw(
                    "dev-inv-list",
                    "查询该设备的共享邀请",
                    "GET",
                    `/device/${encodeURIComponent(shareDeviceId.trim())}/device-invites`,
                  )
                }
              >
                查询共享记录
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConsoleOutput
        title={outTitle}
        value={outBody}
        isError={outErr}
        onClear={() => setOutBody("")}
      />
    </div>
  );
}
