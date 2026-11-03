import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { segmentedClass } from "@/lib/segmented";
import {
  clearCloudCreds,
  cloudApi,
  credsReady,
  emptyCreds,
  getCloudCreds,
  setCloudCreds,
  type ApiDevice,
  type ApiKeyInfo,
  type ApiUser,
  type AuthMode,
  type CloudCreds,
  type DnsView,
  type TailnetSettingsView,
} from "@/lib/cloudApi";
import { cn } from "@/lib/utils";
import { AclVisualEditor } from "@/pages/cloud/AclVisualEditor";
import {
  AdvancedApiPanel,
  ContactsPostureOauthPanel,
  InvitesPanel,
  LoggingPanel,
  ServicesPanel,
  WebhooksPanel,
} from "@/pages/cloud/ExtraPanels";

export function CloudPage() {
  const [creds, setCreds] = useState<CloudCreds>(emptyCreds());
  const [mode, setMode] = useState<AuthMode>("token");
  const [tokenDraft, setTokenDraft] = useState("");
  const [clientIdDraft, setClientIdDraft] = useState("");
  const [clientSecretDraft, setClientSecretDraft] = useState("");
  const [scopesDraft, setScopesDraft] = useState("");
  const [tagsDraft, setTagsDraft] = useState("");
  const [tailnetDraft, setTailnetDraft] = useState("-");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [devices, setDevices] = useState<ApiDevice[]>([]);
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [dns, setDns] = useState<DnsView | null>(null);
  const [settings, setSettings] = useState<TailnetSettingsView | null>(null);
  const [acl, setAcl] = useState("");
  const [etag, setEtag] = useState<string | null>(null);
  const [nsDraft, setNsDraft] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [keyDesc, setKeyDesc] = useState("TailCN 授权密钥");
  const [keyReusable, setKeyReusable] = useState(true);
  const [keyEphemeral, setKeyEphemeral] = useState(false);
  const [keyPreauth, setKeyPreauth] = useState(true);
  const [keyTags, setKeyTags] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [deviceQ, setDeviceQ] = useState("");
  const [splitDnsDraft, setSplitDnsDraft] = useState("{\n}\n");
  const [previewFor, setPreviewFor] = useState("");
  const [previewOut, setPreviewOut] = useState("");
  const [aclMode, setAclMode] = useState<"visual" | "source">("visual");

  useEffect(() => {
    void getCloudCreds().then((c) => {
      setCreds(c);
      setMode(c.mode);
      setTokenDraft(c.token);
      setClientIdDraft(c.clientId);
      setClientSecretDraft(c.clientSecret);
      setScopesDraft(c.scopes);
      setTagsDraft(c.tags);
      setTailnetDraft(c.tailnet || "-");
      setReady(credsReady(c));
    });
  }, []);

  const wrap = useCallback(async <T,>(fn: () => Promise<T>, ok?: string) => {
    setBusy(true);
    try {
      const out = await fn();
      if (ok) toast.success(ok);
      return out;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshAll = useCallback(
    async (c: CloudCreds = creds) => {
      if (!credsReady(c)) return;
      setBusy(true);
      try {
        const [devs, us, ks, d, s, aclPair] = await Promise.all([
          cloudApi.listDevices(c),
          cloudApi.listUsers(c).catch(() => [] as ApiUser[]),
          cloudApi.listKeys(c).catch(() => [] as ApiKeyInfo[]),
          cloudApi.getDns(c).catch(() => null),
          cloudApi.getSettings(c).catch(() => null),
          cloudApi.getAcl(c).catch(() => null),
        ]);
        setDevices(devs);
        setUsers(us);
        setKeys(ks);
        setDns(d);
        if (d) {
          setNsDraft(d.nameservers.join("\n"));
          setSearchDraft(d.searchPaths.join("\n"));
        }
        setSettings(s);
        if (aclPair) {
          setAcl(aclPair[0]);
          setEtag(aclPair[1]);
        }
        setReady(true);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        setReady(false);
      } finally {
        setBusy(false);
      }
    },
    [creds],
  );

  const filteredDevices = useMemo(() => {
    const q = deviceQ.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter((d) =>
      `${d.hostname} ${d.name} ${d.user} ${d.addresses.join(" ")} ${d.tags.join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [devices, deviceQ]);

  const draftCreds = (): CloudCreds => ({
    mode,
    token: tokenDraft.trim(),
    clientId: clientIdDraft.trim(),
    clientSecret: clientSecretDraft.trim(),
    tailnet: tailnetDraft.trim() || "-",
    scopes: scopesDraft.trim(),
    tags: tagsDraft.trim(),
  });

  const saveCreds = async () => {
    const next = draftCreds();
    await setCloudCreds(next);
    setCreds(next);
    const msg = await wrap(() => cloudApi.test(next), "凭证已保存并验证");
    toast.message(msg);
    await refreshAll(next);
  };

  const clearCreds = async () => {
    await clearCloudCreds();
    const empty = emptyCreds();
    setCreds(empty);
    setMode("token");
    setTokenDraft("");
    setClientIdDraft("");
    setClientSecretDraft("");
    setScopesDraft("");
    setTagsDraft("");
    setTailnetDraft("-");
    setReady(false);
    setDevices([]);
    setUsers([]);
    setKeys([]);
    setDns(null);
    setSettings(null);
    setAcl("");
    toast.message("已清除本地保存的云端凭证");
  };

  const canSave =
    mode === "oauth"
      ? !!clientIdDraft.trim() && !!clientSecretDraft.trim()
      : !!tokenDraft.trim();

  return (
    <div className="@container/cloud mx-auto max-w-5xl space-y-4 motion-safe:animate-fade-in">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">云端管理</h1>
        <p className="text-sm text-muted-foreground text-pretty">
          这里对应官方{" "}
          <button
            type="button"
            className="font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => void openUrl("https://tailscale.com/api")}
          >
            Tailscale API
          </button>
          （控制面），不是总览里的本机 CLI。下方先保存 API 访问令牌或 OAuth
          客户端，才会出现设备 / DNS / 访问策略 / 用户 / 密钥 / Webhooks / 日志 /
          Services / 姿态集成等页签；「全部 API」可点选目录里任意路径试用。
        </p>
        {!ready ? (
          <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-100">
            尚未配置云端凭证，所以其它页签不会出现——请先在本卡片保存令牌或 OAuth。令牌可在
            admin 后台 → Settings → Keys 创建。
          </p>
        ) : null}
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">云端凭证</CardTitle>
          <CardDescription>
            推荐长期自动化用 OAuth 客户端（可限定 scopes）；临时管理可用 API 访问令牌。组网 ID
            填「-」表示凭证默认组网。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["token", "API 访问令牌"],
                ["oauth", "OAuth 客户端"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={mode === id ? "default" : "outline"}
                aria-pressed={mode === id}
                className={segmentedClass(mode === id)}
                onClick={() => setMode(id)}
              >
                {label}
              </Button>
            ))}
          </div>

          {mode === "token" ? (
            <div className="grid gap-3 @md/cloud:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="api-token">API 访问令牌</Label>
                <Input
                  id="api-token"
                  type="password"
                  autoComplete="off"
                  placeholder="tskey-api-…"
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="api-tailnet">组网 ID</Label>
                <Input
                  id="api-tailnet"
                  placeholder="-"
                  value={tailnetDraft}
                  onChange={(e) => setTailnetDraft(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 @md/cloud:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="oauth-id">客户端 ID</Label>
                  <Input
                    id="oauth-id"
                    autoComplete="off"
                    placeholder="k…CNTRL 或客户端 ID"
                    value={clientIdDraft}
                    onChange={(e) => setClientIdDraft(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="oauth-secret">客户端密钥</Label>
                  <Input
                    id="oauth-secret"
                    type="password"
                    autoComplete="off"
                    placeholder="tskey-client-…"
                    value={clientSecretDraft}
                    onChange={(e) => setClientSecretDraft(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-3 @md/cloud:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="oauth-scopes">Scopes（可选，空格分隔）</Label>
                  <Input
                    id="oauth-scopes"
                    placeholder="devices:core dns policy_file …"
                    value={scopesDraft}
                    onChange={(e) => setScopesDraft(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="oauth-tags">Tags（可选，空格分隔）</Label>
                  <Input
                    id="oauth-tags"
                    placeholder="tag:server"
                    value={tagsDraft}
                    onChange={(e) => setTagsDraft(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="oauth-tailnet">组网 ID</Label>
                  <Input
                    id="oauth-tailnet"
                    placeholder="-"
                    value={tailnetDraft}
                    onChange={(e) => setTailnetDraft(e.target.value)}
                  />
                </div>
              </div>
              <p className={cn("text-[11px] text-muted-foreground")}>
                软件会向{" "}
                <code className="text-[10px]">/api/v2/oauth/token</code>{" "}
                换取 1 小时短期令牌并自动续期。创建 OAuth 时请在后台勾选对应 scopes；含{" "}
                <code className="text-[10px]">devices:core</code> /{" "}
                <code className="text-[10px]">auth_keys</code>{" "}
                时通常还要选 tags。
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || !canSave}
              onClick={() => void saveCreds()}
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              保存并验证
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !ready}
              onClick={() => void refreshAll()}
            >
              <RefreshCw />
              刷新数据
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void clearCreds()}
            >
              清除凭证
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void openUrl(
                  mode === "oauth"
                    ? "https://login.tailscale.com/admin/settings/trust-credentials"
                    : "https://login.tailscale.com/admin/settings/keys",
                ).catch((e) => toast.error(String(e)))
              }
            >
              <ExternalLink />
              {mode === "oauth" ? "打开信任凭证" : "打开密钥页"}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {ready
              ? `已就绪 · ${creds.mode === "oauth" ? "OAuth 客户端" : "API 令牌"} · 组网 ${creds.tailnet || "-"} · 仅保存在本机`
              : "尚未配置有效凭证"}
          </p>
        </CardContent>
      </Card>

      {!ready ? (
        <Card>
          <CardContent className="space-y-2 py-6 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">三种方式怎么选？</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <span className="font-medium text-foreground">本机登录：</span>
                只让这台设备入网，不能管全网。
              </li>
              <li>
                <span className="font-medium text-foreground">API 访问令牌：</span>
                个人密钥，权限等同签发者，最长约 90 天。
              </li>
              <li>
                <span className="font-medium text-foreground">OAuth / 信任凭证：</span>
                客户端 ID+密钥换短期令牌，可按 scopes 最小授权，适合长期放在 TailCN
                里。                详见{" "}
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  className="h-auto px-0"
                  onClick={() =>
                    void openUrl(
                      "https://tailscale.com/docs/features/oauth-clients",
                    ).catch(() => {})
                  }
                >
                  OAuth 客户端
                </Button>
                、
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  className="h-auto px-0"
                  onClick={() =>
                    void openUrl(
                      "https://tailscale.com/docs/reference/trust-credentials",
                    ).catch(() => {})
                  }
                >
                  信任凭证
                </Button>
                。
              </li>
            </ul>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="devices" className="space-y-3">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="devices">设备</TabsTrigger>
            <TabsTrigger value="dns">DNS</TabsTrigger>
            <TabsTrigger value="acl">访问策略</TabsTrigger>
            <TabsTrigger value="users">用户</TabsTrigger>
            <TabsTrigger value="invites">邀请</TabsTrigger>
            <TabsTrigger value="keys">密钥</TabsTrigger>
            <TabsTrigger value="settings">组网设置</TabsTrigger>
            <TabsTrigger value="webhooks">Webhooks</TabsTrigger>
            <TabsTrigger value="logging">日志</TabsTrigger>
            <TabsTrigger value="services">服务</TabsTrigger>
            <TabsTrigger value="more">联系人/姿态</TabsTrigger>
            <TabsTrigger value="advanced">全部 API</TabsTrigger>
          </TabsList>

          <TabsContent value="devices" className="space-y-3">
            <Input
              placeholder="搜索主机名、用户、IP、标签…"
              value={deviceQ}
              onChange={(e) => setDeviceQ(e.target.value)}
            />
            <div className="space-y-2">
              {filteredDevices.length === 0 ? (
                <p className="text-sm text-muted-foreground">没有设备。</p>
              ) : (
                filteredDevices.map((d) => (
                  <DeviceCard
                    key={d.nodeId || d.id}
                    device={d}
                    busy={busy}
                    onAuthorize={(authorized) =>
                      void wrap(async () => {
                        await cloudApi.authorizeDevice(creds, d.nodeId || d.id, authorized);
                        await refreshAll();
                      }, authorized ? "已授权" : "已取消授权")
                    }
                    onExpire={() =>
                      void wrap(async () => {
                        await cloudApi.expireDevice(creds, d.nodeId || d.id);
                        await refreshAll();
                      }, "已强制密钥过期")
                    }
                    onToggleExpiry={(disabled) =>
                      void wrap(async () => {
                        await cloudApi.setDeviceKeyExpiry(creds, d.nodeId || d.id, disabled);
                        await refreshAll();
                      }, disabled ? "已关闭密钥过期" : "已开启密钥过期")
                    }
                    onRename={(name) =>
                      void wrap(async () => {
                        await cloudApi.setDeviceName(creds, d.nodeId || d.id, name);
                        await refreshAll();
                      }, "已重命名")
                    }
                    onTags={(tags) =>
                      void wrap(async () => {
                        await cloudApi.setDeviceTags(creds, d.nodeId || d.id, tags);
                        await refreshAll();
                      }, "已更新标签")
                    }
                    onEnableRoutes={(routes) =>
                      void wrap(async () => {
                        await cloudApi.setDeviceRoutes(creds, d.nodeId || d.id, routes);
                        await refreshAll();
                      }, "已更新启用路由")
                    }
                    onSetIp={(ipv4) =>
                      void wrap(async () => {
                        await cloudApi.setDeviceIp(creds, d.nodeId || d.id, ipv4);
                        await refreshAll();
                      }, "已设置 IPv4")
                    }
                    onDelete={() =>
                      void wrap(async () => {
                        await cloudApi.deleteDevice(creds, d.nodeId || d.id);
                        await refreshAll();
                      }, "已从组网移除")
                    }
                  />
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="dns" className="space-y-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">DNS</CardTitle>
                <CardDescription>全局解析、MagicDNS 与搜索域</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                  <div>
                    <Label>MagicDNS</Label>
                    <p className="text-[11px] text-muted-foreground">用名字互相访问设备</p>
                  </div>
                  <Switch
                    checked={!!dns?.magicDns}
                    disabled={busy || !dns}
                    onCheckedChange={(v) =>
                      void wrap(async () => {
                        const next = await cloudApi.setMagicDns(creds, v);
                        setDns(next);
                      }, v ? "已开启 MagicDNS" : "已关闭 MagicDNS")
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>全局 DNS（每行一个）</Label>
                  <Textarea
                    className="min-h-24"
                    value={nsDraft}
                    onChange={(e) => setNsDraft(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void wrap(async () => {
                        const list = nsDraft
                          .split(/[\n,]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const next = await cloudApi.setDnsNameservers(creds, list);
                        setDns(next);
                        setNsDraft(next.nameservers.join("\n"));
                      }, "已保存 DNS")
                    }
                  >
                    保存 DNS
                  </Button>
                </div>
                <div className="space-y-1.5">
                  <Label>搜索域（每行一个）</Label>
                  <Textarea
                    className="min-h-20"
                    value={searchDraft}
                    onChange={(e) => setSearchDraft(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void wrap(async () => {
                        const list = searchDraft
                          .split(/[\n,]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const next = await cloudApi.setDnsSearchPaths(creds, list);
                        setDns(next);
                        setSearchDraft(next.searchPaths.join("\n"));
                      }, "已保存搜索域")
                    }
                  >
                    保存搜索域
                  </Button>
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label>Split DNS（JSON：域名 → nameserver 数组）</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void wrap(async () => {
                          const raw = await cloudApi.getSplitDns(creds);
                          try {
                            setSplitDnsDraft(JSON.stringify(JSON.parse(raw), null, 2));
                          } catch {
                            setSplitDnsDraft(raw);
                          }
                        })
                      }
                    >
                      加载
                    </Button>
                  </div>
                  <Textarea
                    className="min-h-28 font-mono text-xs"
                    value={splitDnsDraft}
                    onChange={(e) => setSplitDnsDraft(e.target.value)}
                    spellCheck={false}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void wrap(async () => {
                        const obj = JSON.parse(splitDnsDraft) as Record<string, string[]>;
                        const raw = await cloudApi.putSplitDns(creds, obj);
                        setSplitDnsDraft(JSON.stringify(JSON.parse(raw), null, 2));
                      }, "已保存 Split DNS")
                    }
                  >
                    保存 Split DNS
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="acl" className="space-y-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">访问策略</CardTitle>
                <CardDescription>
                  用中文图形界面配置谁能访问谁；也可切换源码（HuJSON）。保存时带版本校验，避免互相覆盖。
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={aclMode === "visual" ? "default" : "outline"}
                    aria-pressed={aclMode === "visual"}
                    className={segmentedClass(aclMode === "visual")}
                    onClick={() => setAclMode("visual")}
                  >
                    图形编辑
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={aclMode === "source" ? "default" : "outline"}
                    aria-pressed={aclMode === "source"}
                    className={segmentedClass(aclMode === "source")}
                    onClick={() => setAclMode("source")}
                  >
                    源码
                  </Button>
                </div>

                {aclMode === "visual" ? (
                  <AclVisualEditor
                    text={acl}
                    disabled={busy}
                    onChange={setAcl}
                  />
                ) : (
                  <Textarea
                    className="min-h-[22rem] font-mono text-xs leading-relaxed"
                    value={acl}
                    onChange={(e) => setAcl(e.target.value)}
                    spellCheck={false}
                  />
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void wrap(async () => {
                        const [text, tag] = await cloudApi.setAcl(creds, acl, etag);
                        setAcl(text);
                        setEtag(tag);
                      }, "策略已保存")
                    }
                  >
                    保存策略
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void wrap(async () => {
                        const [text, tag] = await cloudApi.getAcl(creds);
                        setAcl(text);
                        setEtag(tag);
                      }, "已重新加载")
                    }
                  >
                    重新加载
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void wrap(async () => {
                        const out = await cloudApi.validateAcl(creds, acl);
                        setPreviewOut(out);
                        toast.message("校验完成，见下方输出");
                      })
                    }
                  >
                    校验
                  </Button>
                  {etag ? (
                    <span className="text-[11px] text-muted-foreground">ETag {etag}</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    className="max-w-sm"
                    placeholder="预览对象：user@… 或 tag:…"
                    value={previewFor}
                    onChange={(e) => setPreviewFor(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy || !previewFor.trim()}
                    onClick={() =>
                      void wrap(async () => {
                        const out = await cloudApi.previewAcl(
                          creds,
                          previewFor.includes("tag:") ? "tag" : "user",
                          previewFor.trim(),
                        );
                        setPreviewOut(out);
                      })
                    }
                  >
                    预览权限
                  </Button>
                </div>
                {previewOut ? (
                  <pre className="max-h-48 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] whitespace-pre-wrap break-all">
                    {previewOut}
                  </pre>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="users" className="space-y-2">
            {users.length === 0 ? (
              <p className="text-sm text-muted-foreground">没有用户，或当前令牌无权读取用户。</p>
            ) : (
              users.map((u) => (
                <Card key={u.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <div className="font-medium">{u.displayName || u.loginName}</div>
                      <div className="text-xs text-muted-foreground">{u.loginName}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{u.role || "—"}</Badge>
                      <Badge variant={u.status === "active" ? "default" : "secondary"}>
                        {u.status || "—"}
                      </Badge>
                      <Select
                        defaultValue={u.role || "member"}
                        disabled={busy}
                        onValueChange={(role) =>
                          void wrap(async () => {
                            await cloudApi.setUserRole(creds, u.id, role);
                            setUsers(await cloudApi.listUsers(creds));
                          }, "已更新角色")
                        }
                      >
                        <SelectTrigger className="min-w-[8rem]" size="sm">
                          <SelectValue placeholder="角色" />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            "owner",
                            "admin",
                            "it-admin",
                            "network-admin",
                            "billing-admin",
                            "auditor",
                            "member",
                          ].map((r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void wrap(async () => {
                            await cloudApi.userAction(creds, u.id, "approve");
                            setUsers(await cloudApi.listUsers(creds));
                          }, "已批准")
                        }
                      >
                        批准
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void wrap(async () => {
                            await cloudApi.userAction(creds, u.id, "suspend");
                            setUsers(await cloudApi.listUsers(creds));
                          }, "已挂起")
                        }
                      >
                        挂起
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void wrap(async () => {
                            await cloudApi.userAction(creds, u.id, "restore");
                            setUsers(await cloudApi.listUsers(creds));
                          }, "已恢复")
                        }
                      >
                        恢复
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() =>
                          void wrap(async () => {
                            await cloudApi.userAction(creds, u.id, "delete");
                            setUsers(await cloudApi.listUsers(creds));
                          }, "已删除用户")
                        }
                      >
                        删除
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="invites">
            <InvitesPanel creds={creds} busy={busy} wrap={wrap} />
          </TabsContent>

          <TabsContent value="keys" className="space-y-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">创建设备授权密钥</CardTitle>
                <CardDescription>
                  新建后只会显示一次完整密钥，请立刻复制保存。
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 @md/cloud:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>说明</Label>
                    <Input value={keyDesc} onChange={(e) => setKeyDesc(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>标签（逗号分隔，可选）</Label>
                    <Input
                      placeholder="tag:server,tag:ci"
                      value={keyTags}
                      onChange={(e) => setKeyTags(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={keyReusable} onCheckedChange={setKeyReusable} />
                    可重复使用
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={keyEphemeral} onCheckedChange={setKeyEphemeral} />
                    临时设备
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={keyPreauth} onCheckedChange={setKeyPreauth} />
                    预授权
                  </label>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void wrap(async () => {
                      const created = await cloudApi.createAuthKey(creds, {
                        description: keyDesc.trim() || "TailCN",
                        reusable: keyReusable,
                        ephemeral: keyEphemeral,
                        preauthorized: keyPreauth,
                        tags: keyTags
                          .split(/[,\s]+/)
                          .map((t) => t.trim())
                          .filter(Boolean),
                        expirySeconds: 90 * 24 * 3600,
                      });
                      setCreatedKey(created.key || null);
                      setKeys(await cloudApi.listKeys(creds));
                    }, "已创建授权密钥")
                  }
                >
                  创建
                </Button>
                {createdKey ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    <p className="mb-1 font-medium">请立即复制（仅显示一次）</p>
                    <code className="break-all text-xs">{createdKey}</code>
                    <div className="mt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(createdKey)
                            .then(() => toast.success("已复制"))
                        }
                      >
                        复制
                      </Button>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <div className="space-y-2">
              {keys.map((k) => (
                <Card key={k.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{k.description || k.id}</span>
                        <Badge variant="outline">{k.keyType}</Badge>
                        {k.invalid ? <Badge variant="destructive">无效</Badge> : null}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {k.id}
                        {k.expires ? ` · 过期 ${k.expires}` : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() =>
                        void wrap(async () => {
                          await cloudApi.deleteKey(creds, k.id);
                          setKeys(await cloudApi.listKeys(creds));
                        }, "已吊销")
                      }
                    >
                      <Trash2 />
                      吊销
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="settings" className="space-y-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">组网设置</CardTitle>
                <CardDescription>设备审批、自动更新、HTTPS 等</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <SettingRow
                  label="设备需审批"
                  checked={!!settings?.devicesApprovalOn}
                  disabled={busy || !settings}
                  onChange={(v) =>
                    void wrap(async () => {
                      setSettings(
                        await cloudApi.patchSettings(creds, { devicesApprovalOn: v }),
                      );
                    })
                  }
                />
                <SettingRow
                  label="设备自动更新"
                  checked={!!settings?.devicesAutoUpdatesOn}
                  disabled={busy || !settings}
                  onChange={(v) =>
                    void wrap(async () => {
                      setSettings(
                        await cloudApi.patchSettings(creds, { devicesAutoUpdatesOn: v }),
                      );
                    })
                  }
                />
                <SettingRow
                  label="用户需审批"
                  checked={!!settings?.usersApprovalOn}
                  disabled={busy || !settings}
                  onChange={(v) =>
                    void wrap(async () => {
                      setSettings(
                        await cloudApi.patchSettings(creds, { usersApprovalOn: v }),
                      );
                    })
                  }
                />
                <SettingRow
                  label="启用 HTTPS 证书"
                  checked={!!settings?.httpsEnabled}
                  disabled={busy || !settings}
                  onChange={(v) =>
                    void wrap(async () => {
                      setSettings(
                        await cloudApi.patchSettings(creds, { httpsEnabled: v }),
                      );
                    })
                  }
                />
                <SettingRow
                  label="网络流量日志"
                  checked={!!settings?.networkFlowLoggingOn}
                  disabled={busy || !settings}
                  onChange={(v) =>
                    void wrap(async () => {
                      setSettings(
                        await cloudApi.patchSettings(creds, { networkFlowLoggingOn: v }),
                      );
                    })
                  }
                />
                {settings?.devicesKeyDurationDays != null ? (
                  <p className="pt-1 text-xs text-muted-foreground">
                    设备密钥有效期：{settings.devicesKeyDurationDays} 天
                    {settings.routeSelection
                      ? ` · 路由选择：${settings.routeSelection}`
                      : ""}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="webhooks">
            <WebhooksPanel creds={creds} busy={busy} wrap={wrap} />
          </TabsContent>
          <TabsContent value="logging">
            <LoggingPanel creds={creds} busy={busy} wrap={wrap} />
          </TabsContent>
          <TabsContent value="services">
            <ServicesPanel creds={creds} busy={busy} wrap={wrap} />
          </TabsContent>
          <TabsContent value="more">
            <ContactsPostureOauthPanel creds={creds} busy={busy} wrap={wrap} />
          </TabsContent>
          <TabsContent value="advanced">
            <AdvancedApiPanel creds={creds} busy={busy} wrap={wrap} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function SettingRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
      <Label className="text-sm">{label}</Label>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function DeviceCard({
  device,
  busy,
  onAuthorize,
  onExpire,
  onToggleExpiry,
  onRename,
  onTags,
  onEnableRoutes,
  onSetIp,
  onDelete,
}: {
  device: ApiDevice;
  busy: boolean;
  onAuthorize: (authorized: boolean) => void;
  onExpire: () => void;
  onToggleExpiry: (disabled: boolean) => void;
  onRename: (name: string) => void;
  onTags: (tags: string[]) => void;
  onEnableRoutes: (routes: string[]) => void;
  onSetIp: (ipv4: string) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(device.hostname || "");
  const [tags, setTags] = useState(device.tags.join(", "));
  const [routes, setRoutes] = useState(
    (device.enabledRoutes.length ? device.enabledRoutes : device.advertisedRoutes).join(
      ", ",
    ),
  );
  const [ipv4, setIpv4] = useState(
    device.addresses.find((a) => a.includes(".")) || "",
  );

  useEffect(() => {
    setName(device.hostname || "");
    setTags(device.tags.join(", "));
    setRoutes(
      (device.enabledRoutes.length ? device.enabledRoutes : device.advertisedRoutes).join(
        ", ",
      ),
    );
    setIpv4(device.addresses.find((a) => a.includes(".")) || "");
  }, [device]);

  return (
    <Card>
      <CardContent className="space-y-3 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{device.hostname || device.name || "未命名"}</span>
              {device.connectedToControl ? (
                <Badge>在线</Badge>
              ) : (
                <Badge variant="outline">离线</Badge>
              )}
              {device.authorized ? (
                <Badge variant="secondary">已授权</Badge>
              ) : (
                <Badge variant="destructive">待授权</Badge>
              )}
              {device.updateAvailable ? <Badge variant="outline">有更新</Badge> : null}
              {device.isExternal ? <Badge variant="outline">共享接入</Badge> : null}
              {device.keyExpiryDisabled ? (
                <Badge variant="outline">密钥不过期</Badge>
              ) : device.expires ? (
                <Badge variant="secondary">
                  {(() => {
                    const t = Date.parse(device.expires);
                    if (Number.isNaN(t)) return "有到期";
                    const days = Math.ceil((t - Date.now()) / 86400000);
                    if (days < 0) return "密钥已过期";
                    if (days <= 14) return `密钥 ${days} 天后到期`;
                    return `到期 ${device.expires.slice(0, 10)}`;
                  })()}
                </Badge>
              ) : null}
            </div>
            {(device.tags || []).length ? (
              <div className="flex flex-wrap gap-1">
                {device.tags.map((t) => (
                  <Badge key={t} variant="outline" className="font-mono text-[10px]">
                    {t}
                  </Badge>
                ))}
              </div>
            ) : null}
            <p className="text-[11px] text-muted-foreground">
              {device.user || "—"} · {device.os || "—"} ·{" "}
              {device.addresses.filter((a) => a.includes(".")).join(", ") || "无 IP"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              版本 {device.clientVersion || "—"}
              {device.lastSeen ? ` · 上次见到 ${device.lastSeen}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onAuthorize(!device.authorized)}
            >
              {device.authorized ? "取消授权" : "授权"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onToggleExpiry(!device.keyExpiryDisabled)}
            >
              {device.keyExpiryDisabled ? "启用过期" : "禁用过期"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onExpire}>
              强制过期
            </Button>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={onDelete}>
              <Trash2 />
              移除
            </Button>
          </div>
        </div>

        <div className="grid gap-2 @md/cloud:grid-cols-2 @3xl/cloud:grid-cols-4">
          <div className="flex gap-1">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="设备名" />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onRename(name.trim())}
            >
              改名
            </Button>
          </div>
          <div className="flex gap-1">
            <Input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="tag:server"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                onTags(
                  tags
                    .split(/[,\s]+/)
                    .map((t) => t.trim())
                    .filter(Boolean),
                )
              }
            >
              标签
            </Button>
          </div>
          <div className="flex gap-1">
            <Input
              value={routes}
              onChange={(e) => setRoutes(e.target.value)}
              placeholder="启用路由 0.0.0.0/0,…"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                onEnableRoutes(
                  routes
                    .split(/[,\s]+/)
                    .map((t) => t.trim())
                    .filter(Boolean),
                )
              }
            >
              路由
            </Button>
          </div>
          <div className="flex gap-1">
            <Input
              value={ipv4}
              onChange={(e) => setIpv4(e.target.value)}
              placeholder="100.x.y.z"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onSetIp(ipv4.trim())}
            >
              IP
            </Button>
          </div>
        </div>
        {device.advertisedRoutes.length > 0 ? (
          <p className="text-[11px] text-muted-foreground">
            已宣告：{device.advertisedRoutes.join(", ")} · 已启用：
            {device.enabledRoutes.join(", ") || "无"}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
