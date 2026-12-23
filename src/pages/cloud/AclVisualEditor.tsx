import { useMemo, useState } from "react";
import { CheckCircle2, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ZERO_TRUST_ACL_TEMPLATES } from "@/lib/aclTemplates";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InlineCode } from "@/components/ui/code";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Hint } from "@/components/ui/tooltip";
import {
  PRESETS,
  parseAclPolicy,
  type AclGrant,
  type AclPolicy,
  type AclRule,
  type AclSsh,
} from "@/lib/aclPolicy";
import { applyPolicyDiffLossless } from "@/lib/hujsonPreserve";
import {
  AclRuleCard,
  GrantCard,
  HostsEditor,
  NamedListEditor,
  SshCard,
} from "@/pages/cloud/AclEditorParts";
import {
  AclSimulatorPanel,
  AutoApproversEditor,
  NodeAttrsEditor,
} from "@/pages/cloud/AclExtraEditors";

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
  const [tab, setTab] = useState("grants");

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
  const nodeAttrs = policy.nodeAttrs || [];
  const autoApprovers = policy.autoApprovers || {};

  // 使用 jsonc-parser AST 局部补丁：100% 保留用户源码中的 // 与 /* */ 注释
  const commit = (next: AclPolicy) => {
    onChange(applyPolicyDiffLossless(text, policy, next));
  };

  return (
    <div className="space-y-3.5">
      {parsed.hasComments ? (
        <div className="flex items-start gap-2.5 rounded-md border border-success/35 bg-success-subtle/50 px-3 py-2 text-xs text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
          <p className="leading-relaxed">
            已启用 <InlineCode>jsonc-parser</InlineCode> 无损 AST 增量补丁引擎：在图形模式中增删改任何规则，均会
            <strong> 100% 原地保留</strong> 你在 HuJSON 中编写的全部{" "}
            <InlineCode>//</InlineCode> 与 <InlineCode>/* */</InlineCode> 注释。
          </p>
        </div>
      ) : null}

      {parsed.warnings.length > 0 ? (
        <div className="rounded-md border border-warning/35 bg-warning-subtle/40 px-3 py-2 text-xs text-warning-subtle-foreground">
          {parsed.warnings.join("；")}
        </div>
      ) : null}

      <Card size="sm">
        <CardHeader className="pb-1.5">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <CardTitle>一键零信任场景预设模板</CardTitle>
          </div>
          <CardDescription>
            幂等注入零信任Starter模板（个人全互通、NAS 隔离、研发运维 RBAC、共享网盘与公网暴露，保留全部 HuJSON 注释）。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {ZERO_TRUST_ACL_TEMPLATES.map((tpl) => (
            <Hint key={tpl.id} content={tpl.desc}>
              <Button
                size="xs"
                variant="secondary"
                disabled={disabled}
                onClick={() => {
                  commit(tpl.apply(policy));
                  toast.success(`已无损注入「${tpl.title}」模板，原有注释已完整保留`);
                }}
              >
                + {tpl.title}
              </Button>
            </Hint>
          ))}
          {PRESETS.filter((p) => p.id === "ssh-servers").map((p) => (
            <Hint key={p.id} content={p.desc}>
              <Button
                size="xs"
                variant="outline"
                disabled={disabled}
                onClick={() => {
                  commit(p.apply(policy));
                  toast.success(`已无损注入「${p.title}」规则`);
                }}
              >
                + {p.title}
              </Button>
            </Hint>
          ))}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="grants">访问授权 ({grants.length})</TabsTrigger>
          <TabsTrigger value="nodeAttrs">
            节点属性 ({nodeAttrs.length})
          </TabsTrigger>
          <TabsTrigger value="approvers">
            自动审批 ({Object.keys(autoApprovers.routes || {}).length})
          </TabsTrigger>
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
          <TabsTrigger value="acls">传统 ACL ({acls.length})</TabsTrigger>
          <TabsTrigger value="simulator">连通推演矩阵</TabsTrigger>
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
              onChange={(next: AclGrant) => {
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

        <TabsContent value="nodeAttrs">
          <NodeAttrsEditor
            nodeAttrs={nodeAttrs}
            disabled={disabled}
            onChange={(next) => commit({ ...policy, nodeAttrs: next })}
          />
        </TabsContent>

        <TabsContent value="approvers">
          <AutoApproversEditor
            approvers={autoApprovers}
            disabled={disabled}
            onChange={(next) => commit({ ...policy, autoApprovers: next })}
          />
        </TabsContent>

        <TabsContent value="groups">
          <NamedListEditor
            title="用户组 (Groups)"
            desc="将多位成员邮箱收纳进 group:名称，在授权规则中统一引用。"
            map={policy.groups || {}}
            keyPrefix="group:"
            keyPlaceholder="输入组名，如 engineering"
            disabled={disabled}
            onChange={(groups: Record<string, string[]>) =>
              commit({ ...policy, groups })
            }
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
            onChange={(tagOwners: Record<string, string[]>) =>
              commit({ ...policy, tagOwners })
            }
          />
        </TabsContent>

        <TabsContent value="hosts">
          <HostsEditor
            hosts={policy.hosts || {}}
            disabled={disabled}
            onChange={(hosts: Record<string, string>) =>
              commit({ ...policy, hosts })
            }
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
              onChange={(next: AclSsh) => {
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
              onChange={(next: AclRule) => {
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

        <TabsContent value="simulator">
          <AclSimulatorPanel policy={policy} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
