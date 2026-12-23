import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Plus, RefreshCw, Trash2, Users } from "lucide-react";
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
import { CodeBlock, InlineCode } from "@/components/ui/code";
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
  cloudApi,
  type ApiKeyInfo,
  type ApiUser,
  type CloudCreds,
} from "@/lib/cloudApi";
import { copyText } from "@/lib/errorReport";

const USER_ROLES = [
  { value: "owner", label: "所有者 (Owner)" },
  { value: "admin", label: "管理员 (Admin)" },
  { value: "network-admin", label: "网络管理员 (Network Admin)" },
  { value: "it-admin", label: "IT 管理员 (IT Admin)" },
  { value: "auditor", label: "审计员 (Auditor)" },
  { value: "billing-admin", label: "账单管理员 (Billing Admin)" },
  { value: "member", label: "普通成员 (Member)" },
] as const;

const EXPIRY_DAYS = [
  { value: "1", label: "1 天" },
  { value: "7", label: "7 天" },
  { value: "30", label: "30 天" },
  { value: "90", label: "90 天（推荐）" },
  { value: "180", label: "180 天" },
] as const;

export function CloudUsersAndKeys({ creds }: { creds: CloudCreds }) {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);

  const [desc, setDesc] = useState("");
  const [days, setDays] = useState("90");
  const [tagsRaw, setTagsRaw] = useState("");
  const [reusable, setReusable] = useState(false);
  const [ephemeral, setEphemeral] = useState(false);
  const [preauthorized, setPreauthorized] = useState(true);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [u, k] = await Promise.all([
        cloudApi.listUsers(creds).catch(() => []),
        cloudApi.listKeys(creds).catch(() => []),
      ]);
      setUsers(u);
      setKeys(k);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [creds]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateKey = async () => {
    setCreatingKey(true);
    try {
      const tags = tagsRaw
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => (x.startsWith("tag:") ? x : `tag:${x}`));
      const expirySeconds = Number(days) * 86400;
      const res = await cloudApi.createAuthKey(creds, {
        description: desc.trim() || "TailCN 生成节点授权密钥",
        reusable,
        ephemeral,
        preauthorized,
        tags,
        expirySeconds,
      });
      setCreatedSecret(res.key || null);
      setDesc("");
      toast.success("已签发新的节点授权密钥（明文仅展示一次，请立即复制）");
      await loadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCreatingKey(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" />
              <CardTitle>无人值守入网授权密钥 (Auth Keys)</CardTitle>
              <Badge variant="neutral">{keys.length} 枚</Badge>
            </div>
            <Button
              size="xs"
              variant="outline"
              loading={loading}
              onClick={() => void loadAll()}
            >
              <RefreshCw />
              刷新
            </Button>
          </div>
          <CardDescription>
            用于服务器、Docker 容器或批量脚本通过{" "}
            <InlineCode>tailscale up --auth-key=...</InlineCode> 免浏览器自动入网。
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3.5">
          {createdSecret ? (
            <div className="space-y-2 rounded-md border border-primary/40 bg-accent/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  新签发密钥明文（仅显示一次，关闭页面后无法再次查看）
                </span>
                <Button
                  size="xs"
                  onClick={async () => {
                    if (await copyText(createdSecret)) {
                      toast.success("已复制节点授权密钥");
                    }
                  }}
                >
                  <Copy />
                  复制密钥
                </Button>
              </div>
              <CodeBlock className="rounded border border-border bg-card px-2.5 py-1.5 text-foreground break-all">
                {createdSecret}
              </CodeBlock>
            </div>
          ) : null}

          <div className="grid gap-3 @2xl/page:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">用途备注</Label>
              <Input
                className="text-xs"
                placeholder="如 k8s-worker 批量部署"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">密钥有效期</Label>
              <Select value={days} onValueChange={setDays}>
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPIRY_DAYS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">自动打标 Tags（可选，逗号分隔）</Label>
              <Input
                className="font-mono text-xs"
                placeholder="tag:server, tag:ci"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-2 @2xl/page:grid-cols-3">
            <SettingRow
              label="可重复使用 (Reusable)"
              description="允许多台设备共用此密钥注册"
              checked={reusable}
              onChange={setReusable}
            />
            <SettingRow
              label="临时节点 (Ephemeral)"
              description="容器下线后自动从设备列表清理"
              checked={ephemeral}
              onChange={setEphemeral}
            />
            <SettingRow
              label="预先批准 (Pre-authorized)"
              description="跳过人工设备准入审批直接放行"
              checked={preauthorized}
              onChange={setPreauthorized}
            />
          </div>

          <div className="flex justify-end">
            <Button
              size="sm"
              loading={creatingKey}
              onClick={() => void handleCreateKey()}
            >
              <Plus />
              签发节点授权密钥
            </Button>
          </div>

          <div className="space-y-2 border-t border-border/70 pt-3">
            {keys.length === 0 ? (
              <p className="text-xs text-muted-foreground">暂无已创建的密钥记录。</p>
            ) : (
              keys.map((k) => (
                <div
                  key={k.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold">{k.id}</span>
                      <Badge variant="neutral">{k.keyType || "auth"}</Badge>
                      {k.revoked || k.invalid ? (
                        <Badge variant="destructive">已吊销/失效</Badge>
                      ) : null}
                      {k.tags.map((t) => (
                        <Badge key={t} variant="info" className="font-mono">
                          {t}
                        </Badge>
                      ))}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {k.description || "无备注"} · 到期：
                      {k.expires ? k.expires.slice(0, 10) : "—"}
                    </p>
                  </div>
                  <InlineConfirmButton
                    size="xs"
                    variant="ghost"
                    icon={<Trash2 />}
                    label="吊销"
                    confirmLabel="确认吊销密钥"
                    onConfirm={async () => {
                      try {
                        await cloudApi.deleteKey(creds, k.id);
                        toast.success(`已吊销密钥 ${k.id}`);
                        await loadAll();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : String(e));
                      }
                    }}
                  />
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <CardTitle>组网成员与角色治理</CardTitle>
            <Badge variant="neutral">{users.length} 人</Badge>
          </div>
          <CardDescription>
            分配角色权限、批准待审成员、临时冻结或移除离职账号。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {users.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              暂无成员列表或当前令牌缺少 users:read 权限。
            </p>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {u.displayName || u.loginName}
                    </span>
                    <Badge
                      variant={
                        u.status === "active"
                          ? "success"
                          : u.status === "suspended"
                            ? "destructive"
                            : "warning"
                      }
                    >
                      {u.status}
                    </Badge>
                  </div>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {u.loginName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Select
                    value={u.role}
                    onValueChange={async (role: string) => {
                      try {
                        await cloudApi.setUserRole(creds, u.id, role);
                        toast.success(`已将 ${u.loginName} 角色设为 ${role}`);
                        await loadAll();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : String(e));
                      }
                    }}
                  >
                    <SelectTrigger className="h-7 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {USER_ROLES.map((r) => (
                        <SelectItem key={r.value} value={r.value}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {u.status === "needs-approval" ? (
                    <Button
                      size="xs"
                      onClick={async () => {
                        await cloudApi.userAction(creds, u.id, "approve");
                        toast.success("已批准成员加入");
                        await loadAll();
                      }}
                    >
                      批准
                    </Button>
                  ) : null}

                  {u.status === "suspended" ? (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={async () => {
                        await cloudApi.userAction(creds, u.id, "restore");
                        toast.success("已恢复成员访问权限");
                        await loadAll();
                      }}
                    >
                      恢复
                    </Button>
                  ) : (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={async () => {
                        await cloudApi.userAction(creds, u.id, "suspend");
                        toast.success("已冻结该成员");
                        await loadAll();
                      }}
                    >
                      冻结
                    </Button>
                  )}

                  <InlineConfirmButton
                    size="xs"
                    variant="ghost"
                    icon={<Trash2 />}
                    label="移除"
                    confirmLabel="确认移除成员"
                    onConfirm={async () => {
                      await cloudApi.userAction(creds, u.id, "delete");
                      toast.success("已移除成员");
                      await loadAll();
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
