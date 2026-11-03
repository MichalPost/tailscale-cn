import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  cloudApi,
  type ApiCatalogItem,
  type CloudCreds,
} from "@/lib/cloudApi";

function pretty(raw: string) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function JsonPanel({
  title,
  desc,
  busy,
  onLoad,
  value,
}: {
  title: string;
  desc?: string;
  busy: boolean;
  onLoad: () => void;
  value: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm">{title}</CardTitle>
            {desc ? <CardDescription>{desc}</CardDescription> : null}
          </div>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onLoad}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            刷新
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <pre className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] leading-relaxed whitespace-pre-wrap break-all">
          {value || "（空）"}
        </pre>
      </CardContent>
    </Card>
  );
}

export function InvitesPanel({
  creds,
  busy,
  wrap,
}: {
  creds: CloudCreds;
  busy: boolean;
  wrap: <T>(fn: () => Promise<T>, ok?: string) => Promise<T>;
}) {
  const [userInvites, setUserInvites] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [deviceId, setDeviceId] = useState("");
  const [deviceInvites, setDeviceInvites] = useState("");

  const loadUser = () =>
    void wrap(async () => {
      const r = await cloudApi.call(creds, {
        method: "GET",
        path: "/tailnet/{tailnet}/user-invites",
      });
      setUserInvites(pretty(r.body));
    });

  const loadDevice = () =>
    void wrap(async () => {
      if (!deviceId.trim()) throw new Error("请填写设备 ID");
      const r = await cloudApi.call(creds, {
        method: "GET",
        path: `/device/${deviceId.trim()}/device-invites`,
      });
      setDeviceInvites(pretty(r.body));
    });

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">用户邀请</CardTitle>
          <CardDescription>邀请成员加入组网</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-xs"
              placeholder="email@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              className="max-w-[10rem]"
              placeholder="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  await cloudApi.call(creds, {
                    method: "POST",
                    path: "/tailnet/{tailnet}/user-invites",
                    body: JSON.stringify({ email: email.trim(), role: role.trim() || "member" }),
                  });
                  await loadUser();
                }, "已发送用户邀请")
              }
            >
              邀请
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={loadUser}>
              刷新列表
            </Button>
          </div>
          <pre className="max-h-60 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
            {userInvites || "点击刷新加载"}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">设备分享邀请</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-sm"
              placeholder="设备 nodeId"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  if (!deviceId.trim()) throw new Error("请填写设备 ID");
                  await cloudApi.call(creds, {
                    method: "POST",
                    path: `/device/${deviceId.trim()}/device-invites`,
                    body: JSON.stringify({}),
                  });
                  await loadDevice();
                }, "已创建设备邀请")
              }
            >
              创建邀请
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={loadDevice}>
              刷新
            </Button>
          </div>
          <pre className="max-h-60 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
            {deviceInvites || "填写设备 ID 后刷新"}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

export function WebhooksPanel({
  creds,
  busy,
  wrap,
}: {
  creds: CloudCreds;
  busy: boolean;
  wrap: <T>(fn: () => Promise<T>, ok?: string) => Promise<T>;
}) {
  const [raw, setRaw] = useState("");
  const [endpoint, setEndpoint] = useState("https://example.com/hook");
  const [id, setId] = useState("");

  const load = () =>
    void wrap(async () => {
      const r = await cloudApi.call(creds, {
        method: "GET",
        path: "/tailnet/{tailnet}/webhooks",
      });
      setRaw(pretty(r.body));
    });

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Webhooks</CardTitle>
          <CardDescription>事件回调端点：创建、测试、轮换密钥、删除</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              className="min-w-[16rem] flex-1"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://…"
            />
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  await cloudApi.call(creds, {
                    method: "POST",
                    path: "/tailnet/{tailnet}/webhooks",
                    body: JSON.stringify({
                      endpointUrl: endpoint.trim(),
                      subscriptions: ["nodeCreated", "nodeDeleted", "userCreated"],
                    }),
                  });
                  await load();
                }, "已创建 webhook")
              }
            >
              创建
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={load}>
              刷新
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-xs"
              placeholder="endpointId"
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !id.trim()}
              onClick={() =>
                void wrap(async () => {
                  const r = await cloudApi.call(creds, {
                    method: "POST",
                    path: `/webhooks/${id.trim()}/test`,
                  });
                  toast.message(pretty(r.body).slice(0, 200));
                }, "已发送测试")
              }
            >
              测试
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !id.trim()}
              onClick={() =>
                void wrap(async () => {
                  const r = await cloudApi.call(creds, {
                    method: "POST",
                    path: `/webhooks/${id.trim()}/rotate`,
                  });
                  toast.message(pretty(r.body).slice(0, 280));
                  await load();
                }, "已轮换密钥")
              }
            >
              轮换密钥
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy || !id.trim()}
              onClick={() =>
                void wrap(async () => {
                  await cloudApi.call(creds, {
                    method: "DELETE",
                    path: `/webhooks/${id.trim()}`,
                  });
                  setId("");
                  await load();
                }, "已删除")
              }
            >
              删除
            </Button>
          </div>
          <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
            {raw || "点击刷新加载"}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

export function LoggingPanel({
  creds,
  busy,
  wrap,
}: {
  creds: CloudCreds;
  busy: boolean;
  wrap: <T>(fn: () => Promise<T>, ok?: string) => Promise<T>;
}) {
  const [config, setConfig] = useState("");
  const [network, setNetwork] = useState("");
  const [stream, setStream] = useState("");
  const [logType, setLogType] = useState("configuration");

  return (
    <div className="space-y-3">
      <JsonPanel
        title="配置审计日志"
        busy={busy}
        value={config}
        onLoad={() =>
          void wrap(async () => {
            const r = await cloudApi.call(creds, {
              method: "GET",
              path: "/tailnet/{tailnet}/logging/configuration",
            });
            setConfig(pretty(r.body));
          })
        }
      />
      <JsonPanel
        title="网络流量日志"
        busy={busy}
        value={network}
        onLoad={() =>
          void wrap(async () => {
            const r = await cloudApi.call(creds, {
              method: "GET",
              path: "/tailnet/{tailnet}/logging/network",
            });
            setNetwork(pretty(r.body));
          })
        }
      />
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">日志流配置</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-[12rem]"
              value={logType}
              onChange={(e) => setLogType(e.target.value)}
              placeholder="configuration | network"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  const r = await cloudApi.call(creds, {
                    method: "GET",
                    path: `/tailnet/{tailnet}/logging/${logType.trim()}/stream`,
                  });
                  setStream(pretty(r.body));
                })
              }
            >
              读取 stream
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  const r = await cloudApi.call(creds, {
                    method: "GET",
                    path: `/tailnet/{tailnet}/logging/${logType.trim()}/stream/status`,
                  });
                  setStream(pretty(r.body));
                })
              }
            >
              状态
            </Button>
          </div>
          <pre className="max-h-60 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
            {stream || "—"}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

export function ServicesPanel({
  creds,
  busy,
  wrap,
}: {
  creds: CloudCreds;
  busy: boolean;
  wrap: <T>(fn: () => Promise<T>, ok?: string) => Promise<T>;
}) {
  const [raw, setRaw] = useState("");
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");

  return (
    <div className="space-y-3">
      <JsonPanel
        title="Tailscale Services"
        desc="组网内服务列表"
        busy={busy}
        value={raw}
        onLoad={() =>
          void wrap(async () => {
            const r = await cloudApi.call(creds, {
              method: "GET",
              path: "/tailnet/{tailnet}/services",
            });
            setRaw(pretty(r.body));
          })
        }
      />
      <Card>
        <CardContent className="flex flex-wrap gap-2 py-3">
          <Input
            className="max-w-xs"
            placeholder="serviceName"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !name.trim()}
            onClick={() =>
              void wrap(async () => {
                const r = await cloudApi.call(creds, {
                  method: "GET",
                  path: `/tailnet/{tailnet}/services/${encodeURIComponent(name.trim())}`,
                });
                setDetail(pretty(r.body));
              })
            }
          >
            查看
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !name.trim()}
            onClick={() =>
              void wrap(async () => {
                const r = await cloudApi.call(creds, {
                  method: "GET",
                  path: `/tailnet/{tailnet}/services/${encodeURIComponent(name.trim())}/devices`,
                });
                setDetail(pretty(r.body));
              })
            }
          >
            设备
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={busy || !name.trim()}
            onClick={() =>
              void wrap(async () => {
                await cloudApi.call(creds, {
                  method: "DELETE",
                  path: `/tailnet/{tailnet}/services/${encodeURIComponent(name.trim())}`,
                });
                setDetail("");
              }, "已删除服务")
            }
          >
            删除
          </Button>
        </CardContent>
      </Card>
      {detail ? (
        <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
          {detail}
        </pre>
      ) : null}
    </div>
  );
}

export function ContactsPostureOauthPanel({
  creds,
  busy,
  wrap,
}: {
  creds: CloudCreds;
  busy: boolean;
  wrap: <T>(fn: () => Promise<T>, ok?: string) => Promise<T>;
}) {
  const [contacts, setContacts] = useState("");
  const [posture, setPosture] = useState("");
  const [apps, setApps] = useState("");
  const [email, setEmail] = useState("");
  const [contactType, setContactType] = useState("account");

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">联系人</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-[8rem]"
              value={contactType}
              onChange={(e) => setContactType(e.target.value)}
              placeholder="account|support|security"
            />
            <Input
              className="max-w-xs"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email"
            />
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  await cloudApi.call(creds, {
                    method: "PATCH",
                    path: `/tailnet/{tailnet}/contacts/${contactType.trim()}`,
                    body: JSON.stringify({ email: email.trim() }),
                  });
                }, "已更新联系人")
              }
            >
              保存邮箱
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  const r = await cloudApi.call(creds, {
                    method: "GET",
                    path: "/tailnet/{tailnet}/contacts",
                  });
                  setContacts(pretty(r.body));
                })
              }
            >
              刷新
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void wrap(async () => {
                  await cloudApi.call(creds, {
                    method: "POST",
                    path: `/tailnet/{tailnet}/contacts/${contactType.trim()}/resend-verification-email`,
                  });
                }, "已重发验证邮件")
              }
            >
              重发验证
            </Button>
          </div>
          <pre className="max-h-48 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
            {contacts || "—"}
          </pre>
        </CardContent>
      </Card>

      <JsonPanel
        title="设备姿态集成"
        busy={busy}
        value={posture}
        onLoad={() =>
          void wrap(async () => {
            const r = await cloudApi.call(creds, {
              method: "GET",
              path: "/tailnet/{tailnet}/posture/integrations",
            });
            setPosture(pretty(r.body));
          })
        }
      />
      <JsonPanel
        title="OAuth Apps（设备预配等）"
        busy={busy}
        value={apps}
        onLoad={() =>
          void wrap(async () => {
            const r = await cloudApi.call(creds, {
              method: "GET",
              path: "/tailnet/{tailnet}/oauth-apps",
            });
            setApps(pretty(r.body));
          })
        }
      />
    </div>
  );
}

export function AdvancedApiPanel({
  creds,
  busy,
  wrap,
}: {
  creds: CloudCreds;
  busy: boolean;
  wrap: <T>(fn: () => Promise<T>, ok?: string) => Promise<T>;
}) {
  const [catalog, setCatalog] = useState<ApiCatalogItem[]>([]);
  const [method, setMethod] = useState("GET");
  const [path, setPath] = useState("/tailnet/{tailnet}/devices?fields=all");
  const [body, setBody] = useState("");
  const [result, setResult] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    void cloudApi.catalog().then(setCatalog).catch(() => setCatalog([]));
  }, []);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.group.toLowerCase().includes(q) ||
        c.method.toLowerCase().includes(q) ||
        c.path.toLowerCase().includes(q),
    );
  }, [catalog, filter]);

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">完整 API 控制台</CardTitle>
          <CardDescription>
            覆盖 OpenAPI 中的全部路径。{"{tailnet}"} 会自动替换为当前组网 ID。详见{" "}
            <a
              className="underline underline-offset-2"
              href="https://tailscale.com/api"
              target="_blank"
              rel="noreferrer"
            >
              tailscale.com/api
            </a>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            placeholder="筛选 catalog…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className="max-h-40 overflow-auto rounded-md border">
            {filtered.map((c) => (
              <Button
                key={`${c.method}:${c.path}`}
                type="button"
                variant="ghost"
                size="sm"
                className="h-auto w-full justify-start gap-2 rounded-none border-b px-2 py-1.5 text-left text-[11px] font-normal"
                onClick={() => {
                  setMethod(c.method);
                  setPath(c.path);
                }}
              >
                <span className="w-14 font-mono font-semibold">{c.method}</span>
                <span className="text-muted-foreground">[{c.group}]</span>
                <span className="font-mono break-all">{c.path}</span>
              </Button>
            ))}
          </div>
          <div className="grid gap-2 @md/cloud:grid-cols-[8rem_1fr]">
            <div className="space-y-1.5">
              <Label>方法</Label>
              <Input value={method} onChange={(e) => setMethod(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>路径</Label>
              <Input value={path} onChange={(e) => setPath(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>请求体（可选 JSON / HuJSON）</Label>
            <Textarea
              className="min-h-28 font-mono text-xs"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              spellCheck={false}
            />
          </div>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              void wrap(async () => {
                const r = await cloudApi.call(creds, {
                  method: method.trim().toUpperCase(),
                  path: path.trim(),
                  body: body.trim() || null,
                  contentType: path.includes("/acl")
                    ? "application/hujson"
                    : "application/json",
                  accept: path.includes("/acl") && method.toUpperCase() === "GET"
                    ? "application/hujson"
                    : "application/json",
                });
                setResult(`HTTP ${r.status}\n${pretty(r.body)}`);
              })
            }
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            发送请求
          </Button>
          <pre className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
            {result || "结果会显示在这里"}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
