import { useState } from "react";
import { Copy, Play, Plus, Webhook } from "lucide-react";
import { toast } from "sonner";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cloudApi, type CloudCreds } from "@/lib/cloudApi";
import { copyText } from "@/lib/errorReport";
import { cn } from "@/lib/utils";

const WEBHOOK_EVENTS = [
  "nodeCreated",
  "nodeNeedsApproval",
  "nodeApproved",
  "nodeKeyExpiringInOneDay",
  "nodeDeleted",
  "policyUpdate",
  "userCreated",
  "userNeedsApproval",
] as const;

export function CloudOpsPanels({ creds }: { creds: CloudCreds }) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [outTitle, setOutTitle] = useState("接口响应详情");
  const [outBody, setOutBody] = useState("");
  const [outErr, setOutErr] = useState(false);

  const [hookUrl, setHookUrl] = useState("");
  const [hookEvents, setHookEvents] = useState<string[]>([
    "nodeCreated",
    "policyUpdate",
  ]);
  const [webhookSecret, setWebhookSecret] = useState<string | null>(null);
  const [logType, setLogType] = useState("configuration");
  const [contactType, setContactType] = useState("security");
  const [contactEmail, setContactEmail] = useState("");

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
      if (ok) {
        toast.success(`${title}执行成功`);
        try {
          const parsed = JSON.parse(res.body) as { secret?: string };
          if (key === "hook-create" && parsed?.secret) {
            setWebhookSecret(parsed.secret);
          }
        } catch {
          /* ignore */
        }
      } else {
        toast.error(`${title}返回 HTTP ${res.status}`);
      }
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
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Webhook className="size-4 text-primary" />
              <CardTitle>事件回调订阅 (Webhooks)</CardTitle>
            </div>
            <Button
              size="xs"
              variant="outline"
              loading={busyKey === "hook-list"}
              onClick={() =>
                void execRaw(
                  "hook-list",
                  "查询全部 Webhooks",
                  "GET",
                  "/tailnet/{tailnet}/webhooks",
                )
              }
            >
              读取现有订阅
            </Button>
          </div>
          <CardDescription>
            当发生设备入网、密钥临期或 ACL 变更时向指定 HTTPS 端点实时推送签名事件。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {webhookSecret ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/40 bg-accent/40 px-3 py-2 text-xs">
              <span className="font-mono break-all">
                Webhook 签名密钥：{webhookSecret}
              </span>
              <Button
                size="xs"
                onClick={async () => {
                  if (await copyText(webhookSecret)) {
                    toast.success("已复制 Webhook 签名密钥");
                  }
                }}
              >
                <Copy />
                复制签名密钥
              </Button>
            </div>
          ) : null}

          <Input
            className="font-mono text-xs"
            placeholder="接收回调的 HTTPS URL，如 https://hooks.example.com/tailscale"
            value={hookUrl}
            onChange={(e) => setHookUrl(e.target.value)}
          />

          <div className="flex flex-wrap gap-1.5">
            {WEBHOOK_EVENTS.map((ev) => {
              const active = hookEvents.includes(ev);
              return (
                <SurfaceAction
                  key={ev}
                  aria-pressed={active}
                  onClick={() =>
                    setHookEvents((cur) =>
                      cur.includes(ev)
                        ? cur.filter((x) => x !== ev)
                        : [...cur, ev],
                    )
                  }
                  className={cn(
                    "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                    active
                      ? "border-primary bg-accent font-medium text-accent-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {ev}
                </SurfaceAction>
              );
            })}
          </div>

          <div className="flex justify-end">
            <Button
              size="xs"
              disabled={!hookUrl.trim() || hookEvents.length === 0}
              loading={busyKey === "hook-create"}
              onClick={() =>
                void execRaw(
                  "hook-create",
                  "创建 Webhook 订阅",
                  "POST",
                  "/tailnet/{tailnet}/webhooks",
                  {
                    endpointUrl: hookUrl.trim(),
                    subscriptions: hookEvents,
                  },
                )
              }
            >
              <Plus />
              创建 Webhook
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 @2xl/page:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>云端审计日志流与发现服务</CardTitle>
            <CardDescription>
              查询配置审计/网络流日志配置、组网服务与终端姿态集成。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Select value={logType} onValueChange={setLogType}>
                <SelectTrigger className="flex-1 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="configuration">
                    配置变更审计日志 (configuration)
                  </SelectItem>
                  <SelectItem value="network">
                    网络流元数据日志 (network)
                  </SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="xs"
                loading={busyKey === "logs"}
                onClick={() =>
                  void execRaw(
                    "logs",
                    `查询日志流状态 (${logType})`,
                    "GET",
                    `/tailnet/{tailnet}/logging/${logType}/stream/status`,
                  )
                }
              >
                <Play />
                读取状态
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="xs"
                variant="outline"
                loading={busyKey === "svcs"}
                onClick={() =>
                  void execRaw(
                    "svcs",
                    "查询组网注册服务列表",
                    "GET",
                    "/tailnet/{tailnet}/services",
                  )
                }
              >
                查询组网服务 (Services)
              </Button>
              <Button
                size="xs"
                variant="outline"
                loading={busyKey === "posture"}
                onClick={() =>
                  void execRaw(
                    "posture",
                    "查询终端姿态集成",
                    "GET",
                    "/tailnet/{tailnet}/posture/integrations",
                  )
                }
              >
                查询设备姿态集成
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>官方告警联系人 (Contacts)</CardTitle>
            <CardDescription>管理安全告警、账单通知与技术支持联系邮箱。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Select value={contactType} onValueChange={setContactType}>
                <SelectTrigger className="w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="security">安全告警 (security)</SelectItem>
                  <SelectItem value="account">账户管理 (account)</SelectItem>
                  <SelectItem value="support">技术支持 (support)</SelectItem>
                </SelectContent>
              </Select>
              <Input
                className="flex-1 font-mono text-xs"
                placeholder="secops@example.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="xs"
                variant="outline"
                loading={busyKey === "ct-get"}
                onClick={() =>
                  void execRaw(
                    "ct-get",
                    "查询组网告警联系人",
                    "GET",
                    "/tailnet/{tailnet}/contacts",
                  )
                }
              >
                读取当前联系人
              </Button>
              <Button
                size="xs"
                disabled={!contactEmail.trim()}
                loading={busyKey === "ct-patch"}
                onClick={() =>
                  void execRaw(
                    "ct-patch",
                    `更新 ${contactType} 联系邮箱`,
                    "PATCH",
                    `/tailnet/{tailnet}/contacts/${contactType}`,
                    { email: contactEmail.trim() },
                  )
                }
              >
                更新邮箱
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
