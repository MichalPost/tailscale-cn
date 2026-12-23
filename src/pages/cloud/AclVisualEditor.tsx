import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Sparkles } from "lucide-react";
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
  // 直接从源码派生状态，彻底消除 useEffect 双重重渲染
  const parsed = useMemo(() => parseAclPolicy(text), [text]);
  const [tab, setTab] = useState("grants");

  const commit = (next: AclPolicy) => {
    onChange(stringifyAclPolicy(next));
  };

  if (!parsed.ok) {
    return (
      <Card className="border-destructive/40 bg-destructive-subtle/30">
        <CardHeader>
          <CardTitle>当前 HuJSON 语法存在错误，暂无法切换图形模式</CardTitle>
          <CardDescription className="text-destructive">
            解析报错：{parsed.error}。请先切换至「HuJSON 源码」修正语法错误后再使用图形编排。
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const policy = parsed.policy;
  const grants = policy.grants || [];
  const acls = policy.acls || [];
  const ssh = policy.ssh || [];

  return (
    <div className="space-y-3.5">
      {parsed.hasComments ? (
        <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning-subtle/50 px-3 py-2.5 text-xs text-warning-subtle-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <p className="leading-relaxed">
            检测到当前策略包含 HuJSON 行注释（<code className="font-mono">//</code> 或{" "}
            <code className="font-mono">/* */</code>）。在图形模式中增删规则会重新序列化为标准格式并移除注释（所有扩展字段如{" "}
            <code className="font-mono">nodeAttrs</code>、<code className="font-mono">autoApprovers</code>、<code className="font-mono">postures</code>{" "}
            将无损保留）；如需保留行内注释请直接在「HuJSON 源码」模式编辑。
          </p>
        </div>
      ) : null}

      {parsed.warnings.length > 0 ? (
        <div className="rounded-md border border-warning/35 bg-warning-subtle/40 px-3 py-2 text-xs text-warning-subtle-foreground">
          {parsed.warnings.join("；")}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <CardTitle>常用零信任策略模板</CardTitle>
          </div>
          <CardDescription>一键幂等追加预设规则（已存在相同规则时自动去重，绝不覆盖现有配置）。</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Button
              key={p.id}
              type="button"
              size="xs"
              variant="secondary"
              disabled={disabled}
              title={p.desc}
              onClick={() => commit(p.apply(policy))}
            >
              + {p.title}
            </Button>
          ))}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="grants">访问授权 ({grants.length})</TabsTrigger>
          <TabsTrigger value="groups">
            用户组 ({Object.keys(policy.groups || {}).length})
          </TabsTrigger>
          <TabsTrigger value="tags">
            标签归属 ({Object.keys(policy.tagOwners || {}).length})
          </TabsTrigger>
          <TabsTrigger value="hosts">
            主机别名 ({Object.keys(policy.hosts || {}).length})
          </TabsTrigger>
          <TabsTrigger value="ssh">SSH ({ssh.length})</TabsTrigger>
          <TabsTrigger value="acls">传统规则 ({acls.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="grants" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            现代推荐授权语法（Grants）：默认零信任拒绝，显式声明「发起方 → 目标方 → 协议端口」。
          </p>
          {grants.map((g, i) => (
            <GrantCard
              key={`grant-${i}`}
              grant={g}
              index={i}
              disabled={disabled}
              onChange={(next) => {
                const list = [...grants];
                list[i] = next;
                commit({ ...policy, grants: list });
              }}
              onRemove={() =>
                commit({ ...policy, grants: grants.filter((_, j) => j !== i) })
              }
            />
          ))}
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() =>
              commit({
                ...policy,
                grants: [
                  ...grants,
                  {
                    src: ["autogroup:member"],
                    dst: ["autogroup:self"],
                    ip: ["*"],
                  },
                ],
              })
            }
          >
            <Plus />
            添加访问授权规则
          </Button>
        </TabsContent>

        <TabsContent value="groups">
          <NamedListEditor
            title="用户组 (Groups)"
            desc="将多位成员邮箱收纳进 group:名称，在授权规则中统一引用。"
            map={policy.groups || {}}
            keyPrefix="group:"
            keyPlaceholder="输入组名，如 engineering"
            disabled={disabled}
            onChange={(groups) => commit({ ...policy, groups })}
          />
        </TabsContent>

        <TabsContent value="tags">
          <NamedListEditor
            title="标签归属人 (Tag Owners)"
            desc="声明谁有权为服务器或容器节点绑定 tag:名称。"
            map={policy.tagOwners || {}}
            keyPrefix="tag:"
            keyPlaceholder="输入标签名，如 server"
            disabled={disabled}
            onChange={(tagOwners) => commit({ ...policy, tagOwners })}
          />
        </TabsContent>

        <TabsContent value="hosts">
          <HostsEditor
            hosts={policy.hosts || {}}
            disabled={disabled}
            onChange={(hosts) => commit({ ...policy, hosts })}
          />
        </TabsContent>

        <TabsContent value="ssh" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            控制 Linux/macOS 节点的免密 Tailscale SSH 登录策略（仍需在访问授权中放行 tcp:22）。
          </p>
          {ssh.map((r, i) => (
            <SshCard
              key={`ssh-${i}`}
              rule={r}
              index={i}
              disabled={disabled}
              onChange={(next) => {
                const list = [...ssh];
                list[i] = next;
                commit({ ...policy, ssh: list });
              }}
              onRemove={() =>
                commit({ ...policy, ssh: ssh.filter((_, j) => j !== i) })
              }
            />
          ))}
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() =>
              commit({
                ...policy,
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
            <Plus />
            添加 SSH 策略
          </Button>
        </TabsContent>

        <TabsContent value="acls" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            旧版 ACL 数组兼容视图；新策略建议统一迁移至「访问授权 (Grants)」。
          </p>
          {acls.map((r, i) => (
            <AclRuleCard
              key={`acl-${i}`}
              rule={r}
              index={i}
              disabled={disabled}
              onChange={(next) => {
                const list = [...acls];
                list[i] = next;
                commit({ ...policy, acls: list });
              }}
              onRemove={() =>
                commit({ ...policy, acls: acls.filter((_, j) => j !== i) })
              }
            />
          ))}
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() =>
              commit({
                ...policy,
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
            <Plus />
            添加传统 ACL
          </Button>
        </TabsContent>
      </Tabs>
    </div>
  );
}
