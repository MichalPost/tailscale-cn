import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  PRESETS,
  parseAclPolicy,
  stringifyAclPolicy,
  type AclPolicy,
} from "@/lib/aclPolicy";
import {
  AclRuleCard,
  GrantCard,
  HostsEditor,
  NamedListEditor,
  SshCard,
} from "@/pages/cloud/AclEditorParts";

export function AclVisualEditor({
  text,
  onChange,
  disabled,
}: {
  text: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const parsed = useMemo(() => parseAclPolicy(text), [text]);
  const [local, setLocal] = useState<AclPolicy | null>(null);
  const [tab, setTab] = useState("grants");

  useEffect(() => {
    if (parsed.ok) setLocal(parsed.policy);
  }, [parsed]);

  const commit = (next: AclPolicy) => {
    setLocal(next);
    onChange(stringifyAclPolicy(next));
  };

  if (!parsed.ok) {
    return (
      <Card className="border-destructive/40">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">无法图形化编辑</CardTitle>
          <CardDescription>
            策略源码解析失败：{parsed.error}。请先到「源码」页修正后再回来。
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!local) return null;

  const grants = local.grants || [];
  const acls = local.acls || [];
  const ssh = local.ssh || [];

  return (
    <div className="space-y-3">
      {parsed.warnings.length ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          {parsed.warnings.join("；")}
        </div>
      ) : null}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">常用模板</CardTitle>
          <CardDescription>一键追加规则，不会清空你已有的配置</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Button
              key={p.id}
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              title={p.desc}
              onClick={() => commit(p.apply(local))}
            >
              {p.title}
            </Button>
          ))}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="grants">访问授权</TabsTrigger>
          <TabsTrigger value="acls">传统规则</TabsTrigger>
          <TabsTrigger value="groups">用户组</TabsTrigger>
          <TabsTrigger value="tags">标签归属</TabsTrigger>
          <TabsTrigger value="hosts">主机别名</TabsTrigger>
          <TabsTrigger value="ssh">SSH</TabsTrigger>
        </TabsList>

        <TabsContent value="grants" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            推荐写法：默认拒绝，只有这里列出的「谁 → 谁 → 端口」才放行。
          </p>
          {grants.map((g, i) => (
            <GrantCard
              key={i}
              grant={g}
              index={i}
              disabled={disabled}
              onChange={(next) => {
                const list = [...grants];
                list[i] = next;
                commit({ ...local, grants: list });
              }}
              onRemove={() =>
                commit({ ...local, grants: grants.filter((_, j) => j !== i) })
              }
            />
          ))}
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() =>
              commit({
                ...local,
                grants: [
                  ...grants,
                  { src: ["autogroup:member"], dst: ["autogroup:self"], ip: ["*"] },
                ],
              })
            }
          >
            <Plus className="size-3.5" />
            添加授权
          </Button>
        </TabsContent>

        <TabsContent value="acls" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            旧版 ACL 语法，目标字段里要写端口。能迁到「访问授权」更好。
          </p>
          {acls.map((r, i) => (
            <AclRuleCard
              key={i}
              rule={r}
              index={i}
              disabled={disabled}
              onChange={(next) => {
                const list = [...acls];
                list[i] = next;
                commit({ ...local, acls: list });
              }}
              onRemove={() =>
                commit({ ...local, acls: acls.filter((_, j) => j !== i) })
              }
            />
          ))}
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() =>
              commit({
                ...local,
                acls: [
                  ...acls,
                  {
                    action: "accept",
                    src: ["autogroup:member"],
                    dst: ["*:*"],
                  },
                ],
              })
            }
          >
            <Plus className="size-3.5" />
            添加规则
          </Button>
        </TabsContent>

        <TabsContent value="groups">
          <NamedListEditor
            title="用户组"
            desc="把多人收进 group:名称，规则里只写组名即可"
            map={local.groups || {}}
            keyPrefix="group:"
            keyPlaceholder="组名，如 工程"
            disabled={disabled}
            onChange={(groups) => commit({ ...local, groups })}
          />
        </TabsContent>

        <TabsContent value="tags">
          <NamedListEditor
            title="标签归属"
            desc="谁可以把 tag:名称 打到设备上（打标后设备按标签进规则）"
            map={local.tagOwners || {}}
            keyPrefix="tag:"
            keyPlaceholder="标签名，如 服务器"
            disabled={disabled}
            onChange={(tagOwners) => commit({ ...local, tagOwners })}
          />
        </TabsContent>

        <TabsContent value="hosts">
          <HostsEditor
            hosts={local.hosts || {}}
            disabled={disabled}
            onChange={(hosts) => commit({ ...local, hosts })}
          />
        </TabsContent>

        <TabsContent value="ssh" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            控制 Tailscale SSH。网络端口仍需在「访问授权」里放行（例如 tcp:22）。
          </p>
          {ssh.map((r, i) => (
            <SshCard
              key={i}
              rule={r}
              index={i}
              disabled={disabled}
              onChange={(next) => {
                const list = [...ssh];
                list[i] = next;
                commit({ ...local, ssh: list });
              }}
              onRemove={() =>
                commit({ ...local, ssh: ssh.filter((_, j) => j !== i) })
              }
            />
          ))}
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() =>
              commit({
                ...local,
                ssh: [
                  ...ssh,
                  {
                    action: "accept",
                    src: ["autogroup:member"],
                    dst: ["tag:server"],
                    users: ["autogroup:nonroot"],
                  },
                ],
              })
            }
          >
            <Plus className="size-3.5" />
            添加 SSH 规则
          </Button>
        </TabsContent>
      </Tabs>
    </div>
  );
}
