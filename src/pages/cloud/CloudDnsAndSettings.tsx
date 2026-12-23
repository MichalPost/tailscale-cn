import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SegmentedControl } from "@/components/console/SegmentedControl";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  cloudApi,
  type CloudCreds,
  type DnsView,
  type TailnetSettingsView,
} from "@/lib/cloudApi";
import {
  DnsServerIpSchema,
  SplitDnsDomainSchema,
  validateField,
} from "@/lib/validators";

function parseSplitDnsJson(raw: string): Record<string, string[]> {
  const parsed = JSON.parse(raw || "{}") as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error('分流 DNS 必须是 JSON 对象，例如 {"corp.local": ["10.0.0.53"]}');
  }
  const out: Record<string, string[]> = {};
  for (const [domain, servers] of Object.entries(parsed)) {
    if (!Array.isArray(servers) || !servers.every((s) => typeof s === "string")) {
      throw new Error(`域名 "${domain}" 的服务器列表必须是字符串数组`);
    }
    out[domain] = servers.map((s) => s.trim()).filter(Boolean);
  }
  return out;
}

export function CloudDnsAndSettings({ creds }: { creds: CloudCreds }) {
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [dns, setDns] = useState<DnsView | null>(null);
  const [nsDraft, setNsDraft] = useState("");
  const [searchDraft, setSearchDraft] = useState("");

  const [splitRaw, setSplitRaw] = useState("");
  const [splitLoaded, setSplitLoaded] = useState(false);
  const [splitMode, setSplitMode] = useState<"visual" | "json">("visual");
  const [newDomain, setNewDomain] = useState("");
  const [newServers, setNewServers] = useState("");

  const [settings, setSettings] = useState<TailnetSettingsView | null>(null);
  const [keyDays, setKeyDays] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dnsRes, splitRes, setRes] = await Promise.all([
        cloudApi.getDns(creds),
        cloudApi.getSplitDns(creds).catch(() => null),
        cloudApi.getSettings(creds).catch(() => null),
      ]);
      setDns(dnsRes);
      setNsDraft(dnsRes.nameservers.join(", "));
      setSearchDraft(dnsRes.searchPaths.join(", "));

      if (splitRes !== null) {
        try {
          setSplitRaw(JSON.stringify(JSON.parse(splitRes), null, 2));
        } catch {
          setSplitRaw(splitRes || "{}");
        }
        setSplitLoaded(true);
      }

      if (setRes) {
        setSettings(setRes);
        setKeyDays(
          setRes.devicesKeyDurationDays != null
            ? String(setRes.devicesKeyDurationDays)
            : "",
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [creds]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const splitEntries = useMemo(() => {
    if (!splitLoaded) return [];
    try {
      return Object.entries(parseSplitDnsJson(splitRaw));
    } catch {
      return null;
    }
  }, [splitLoaded, splitRaw]);

  const handleAddSplitRow = () => {
    const cleanDom = newDomain.trim().replace(/^\*\./, "");
    const domErr = validateField(SplitDnsDomainSchema, cleanDom);
    if (domErr) {
      toast.error(domErr);
      return;
    }
    const servers = newServers
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (servers.length === 0) {
      toast.error("请至少填写 1 个上游 DNS 服务器地址");
      return;
    }
    for (const s of servers) {
      const ipErr = validateField(DnsServerIpSchema, s);
      if (ipErr) {
        toast.error(`${s}：${ipErr}`);
        return;
      }
    }
    try {
      const cur = parseSplitDnsJson(splitRaw);
      cur[cleanDom] = servers;
      setSplitRaw(JSON.stringify(cur, null, 2));
      setNewDomain("");
      setNewServers("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleRemoveSplitRow = (dom: string) => {
    try {
      const cur = parseSplitDnsJson(splitRaw);
      delete cur[dom];
      setSplitRaw(JSON.stringify(cur, null, 2));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const patchSetting = async (key: string, patch: Record<string, unknown>) => {
    setSavingKey(key);
    try {
      const next = await cloudApi.patchSettings(creds, patch);
      setSettings(next);
      toast.success("已更新组网全局策略");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>全局 DNS 与可视化分流解析 (Split DNS)</CardTitle>
              <CardDescription>
                统一管理 MagicDNS、上游递归 DNS 服务器、搜索域与按域名后缀定向的内网分流 DNS。
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void loadAll()}
            >
              <RefreshCw />
              重新加载
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3.5">
          <SettingRow
            label="全局启用 MagicDNS"
            description="为组网内所有设备自动注册主机名域名解析（100.100.100.100）。"
            checked={Boolean(dns?.magicDns)}
            disabled={!dns || savingKey !== null}
            onChange={async (v: boolean) => {
              setSavingKey("magic");
              try {
                setDns(await cloudApi.setMagicDns(creds, v));
                toast.success(v ? "已开启全局 MagicDNS" : "已关闭全局 MagicDNS");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              } finally {
                setSavingKey(null);
              }
            }}
          />

          <div className="grid gap-3 @md/page:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">全局上游 DNS 服务器（逗号分隔）</Label>
              <div className="flex gap-1.5">
                <Input
                  className="font-mono text-xs"
                  placeholder="223.5.5.5, 1.1.1.1"
                  value={nsDraft}
                  onChange={(e) => setNsDraft(e.target.value)}
                />
                <Button
                  size="sm"
                  loading={savingKey === "ns"}
                  onClick={async () => {
                    setSavingKey("ns");
                    try {
                      const list = nsDraft
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean);
                      setDns(await cloudApi.setDnsNameservers(creds, list));
                      toast.success("已更新全局 DNS 服务器");
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : String(e));
                    } finally {
                      setSavingKey(null);
                    }
                  }}
                >
                  保存
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">DNS 搜索域 Search Paths（逗号分隔）</Label>
              <div className="flex gap-1.5">
                <Input
                  className="font-mono text-xs"
                  placeholder="corp.internal, svc.local"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                />
                <Button
                  size="sm"
                  loading={savingKey === "search"}
                  onClick={async () => {
                    setSavingKey("search");
                    try {
                      const list = searchDraft
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean);
                      setDns(await cloudApi.setDnsSearchPaths(creds, list));
                      toast.success("已更新 DNS 搜索域");
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : String(e));
                    } finally {
                      setSavingKey(null);
                    }
                  }}
                >
                  保存
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border/70 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Label className="text-xs font-semibold">
                  分流 DNS 映射表 (Split DNS)
                </Label>
                <Badge variant={splitLoaded ? "success" : "warning"}>
                  {splitLoaded ? "已同步云端配置" : "防误覆盖锁定中"}
                </Badge>
              </div>
              <SegmentedControl
                ariaLabel="分流 DNS 编辑视图"
                value={splitMode}
                options={[
                  { value: "visual", label: "可视化规则表" },
                  { value: "json", label: "JSON 源码" },
                ]}
                onChange={setSplitMode}
              />
            </div>

            {splitMode === "visual" && splitEntries !== null ? (
              <div className="space-y-2.5">
                <div className="grid gap-2 @md/page:grid-cols-[1fr_1fr_auto]">
                  <Input
                    className="font-mono text-xs"
                    disabled={!splitLoaded}
                    placeholder="域名后缀（如 corp.internal）"
                    value={newDomain}
                    onChange={(e) => setNewDomain(e.target.value)}
                  />
                  <Input
                    className="font-mono text-xs"
                    disabled={!splitLoaded}
                    placeholder="内网 DNS IP（如 10.0.0.53, 10.0.0.54）"
                    value={newServers}
                    onChange={(e) => setNewServers(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!splitLoaded}
                    onClick={handleAddSplitRow}
                  >
                    <Plus />
                    添加分流域
                  </Button>
                </div>

                {splitEntries.length === 0 ? (
                  <p className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
                    当前暂无分流 DNS 规则。添加规则后点击右下角「保存到云端」生效。
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {splitEntries.map(([dom, srvs]) => (
                      <div
                        key={dom}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/25 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 font-mono">
                          <span className="font-semibold text-foreground">
                            *.{dom}
                          </span>
                          <span className="text-muted-foreground">→</span>
                          {srvs.map((ip) => (
                            <Badge key={ip} variant="info" className="font-mono">
                              {ip}
                            </Badge>
                          ))}
                        </div>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label="删除该分流域名"
                          onClick={() => handleRemoveSplitRow(dom)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Textarea
                className="min-h-28 font-mono text-xs"
                disabled={!splitLoaded}
                placeholder='{"corp.example.com": ["10.10.0.53"]}'
                value={splitRaw}
                onChange={(e) => setSplitRaw(e.target.value)}
              />
            )}

            <div className="flex justify-end">
              <Button
                size="sm"
                loading={savingKey === "split"}
                disabled={!splitLoaded || savingKey !== null}
                onClick={async () => {
                  setSavingKey("split");
                  try {
                    const validated = parseSplitDnsJson(splitRaw);
                    const res = await cloudApi.putSplitDns(creds, validated);
                    setSplitRaw(JSON.stringify(JSON.parse(res), null, 2));
                    toast.success("已安全更新云端分流 DNS 配置");
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : String(e));
                  } finally {
                    setSavingKey(null);
                  }
                }}
              >
                <Save />
                保存分流 DNS 到云端
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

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
              void patchSetting("dev-app", { devicesApprovalOn: v })
            }
          />
          <SettingRow
            label="新成员加入需管理员审批 (User Approval)"
            checked={Boolean(settings?.usersApprovalOn)}
            disabled={!settings || savingKey !== null}
            onChange={(v: boolean) =>
              void patchSetting("usr-app", { usersApprovalOn: v })
            }
          />
          <SettingRow
            label="启用组网 HTTPS 证书签发（Serve / Funnel 前置条件）"
            checked={Boolean(settings?.httpsEnabled)}
            disabled={!settings || savingKey !== null}
            onChange={(v: boolean) =>
              void patchSetting("https", { httpsEnabled: v })
            }
          />
          <SettingRow
            label="开启网络流审计日志 (Network Flow Logging)"
            checked={Boolean(settings?.networkFlowLoggingOn)}
            disabled={!settings || savingKey !== null}
            onChange={(v: boolean) =>
              void patchSetting("flow", { networkFlowLoggingOn: v })
            }
          />
          <SettingRow
            label="采集终端设备姿态标识 (Device Posture Identity)"
            checked={Boolean(settings?.postureIdentityCollectionOn)}
            disabled={!settings || savingKey !== null}
            onChange={(v: boolean) =>
              void patchSetting("posture", { postureIdentityCollectionOn: v })
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3.5 py-2.5">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-foreground">
                设备节点密钥默认有效期（天，1–180）
              </p>
              <p className="text-xs text-muted-foreground">
                到期后终端需重新完成身份认证，除非单台设备开启了「密钥永不过期」。
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                className="h-7 w-24 font-mono text-xs tabular-nums"
                value={keyDays}
                placeholder="180"
                onChange={(e) => setKeyDays(e.target.value)}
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
                  void patchSetting("days", { devicesKeyDurationDays: n });
                }}
              >
                应用周期
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
