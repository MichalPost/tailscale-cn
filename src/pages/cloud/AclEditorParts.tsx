import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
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
  PORT_HINTS,
  TARGET_HINTS,
  targetHintLabel,
  type AclGrant,
  type AclRule,
  type AclSsh,
} from "@/lib/aclPolicy";

export function ChipInput({
  values,
  onChange,
  placeholder,
  hints,
  disabled,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  hints?: Array<{ value: string; label: string }>;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const v = raw.trim();
    if (!v) return;
    if (values.includes(v)) {
      setDraft("");
      return;
    }
    onChange([...values, v]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {values.length === 0 ? (
          <span className="text-xs text-muted-foreground">尚未填写条目</span>
        ) : (
          values.map((v) => (
            <Badge key={v} variant="secondary" className="gap-1 pr-1 font-mono">
              <span title={targetHintLabel(v)}>{v}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(values.filter((x) => x !== v))}
                aria-label={`移除 ${v}`}
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-background/70 hover:text-foreground disabled:pointer-events-none"
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs font-mono text-xs"
          value={draft}
          disabled={disabled}
          placeholder={placeholder || "输入后按回车添加"}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            }
          }}
        />
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={disabled || !draft.trim()}
          onClick={() => add(draft)}
        >
          添加
        </Button>
      </div>

      {hints?.length ? (
        <div className="flex flex-wrap gap-1">
          {hints.map((h) => (
            <Button
              key={`${h.value}:${h.label}`}
              type="button"
              variant="outline"
              size="xs"
              disabled={disabled}
              className="h-6 border-dashed px-2 text-[11px] font-normal text-muted-foreground"
              title={h.value}
              onClick={() => {
                if (h.value.endsWith(":")) {
                  setDraft(h.value);
                  return;
                }
                add(h.value);
              }}
            >
              + {h.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function NamedListEditor({
  title,
  desc,
  map,
  onChange,
  keyPrefix,
  keyPlaceholder,
  disabled,
}: {
  title: string;
  desc: string;
  map: Record<string, string[]>;
  onChange: (next: Record<string, string[]>) => void;
  keyPrefix: string;
  keyPlaceholder: string;
  disabled?: boolean;
}) {
  const [name, setName] = useState("");
  const entries = Object.entries(map || {});

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground">当前暂无条目</p>
        ) : (
          entries.map(([k, members]) => (
            <div
              key={k}
              className="space-y-2 rounded-lg border border-border bg-card px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <Label className="font-mono text-xs font-semibold">{k}</Label>
                <InlineConfirmButton
                  size="xs"
                  variant="ghost"
                  icon={<Trash2 />}
                  label="删除"
                  confirmLabel="确认删除"
                  disabled={disabled}
                  onConfirm={() => {
                    const next = { ...map };
                    delete next[k];
                    onChange(next);
                  }}
                />
              </div>
              <ChipInput
                values={members}
                disabled={disabled}
                placeholder="成员邮箱、group:组名 或 autogroup:admin"
                onChange={(list) => onChange({ ...map, [k]: list })}
              />
            </div>
          ))
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <Input
            className="max-w-xs font-mono text-xs"
            value={name}
            disabled={disabled}
            placeholder={keyPlaceholder}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            disabled={disabled || !name.trim()}
            onClick={() => {
              let key = name.trim();
              if (!key.startsWith(keyPrefix)) key = `${keyPrefix}${key}`;
              onChange({ ...map, [key]: map[key] || [] });
              setName("");
            }}
          >
            <Plus />
            新建条目
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function HostsEditor({
  hosts,
  onChange,
  disabled,
}: {
  hosts: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  disabled?: boolean;
}) {
  const [name, setName] = useState("");
  const [addr, setAddr] = useState("");
  const entries = Object.entries(hosts || {});

  return (
    <Card>
      <CardHeader>
        <CardTitle>主机与网段别名 (Hosts)</CardTitle>
        <CardDescription>为固定 IP 或 CIDR 网段定义可读别名，便于在授权规则中直接引用。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground">当前暂无主机别名</p>
        ) : (
          entries.map(([k, v]) => (
            <div
              key={k}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
            >
              <div className="space-y-0.5">
                <div className="font-mono text-xs font-semibold">{k}</div>
                <div className="font-mono text-[11px] text-muted-foreground">{v}</div>
              </div>
              <InlineConfirmButton
                size="xs"
                variant="ghost"
                icon={<Trash2 />}
                label="移除"
                confirmLabel="确认移除"
                disabled={disabled}
                onConfirm={() => {
                  const next = { ...hosts };
                  delete next[k];
                  onChange(next);
                }}
              />
            </div>
          ))
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <Input
            className="max-w-40 font-mono text-xs"
            placeholder="别名（如 prod-db）"
            value={name}
            disabled={disabled}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            className="max-w-52 font-mono text-xs"
            placeholder="IP 或 CIDR（如 10.0.1.0/24）"
            value={addr}
            disabled={disabled}
            onChange={(e) => setAddr(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            disabled={disabled || !name.trim() || !addr.trim()}
            onClick={() => {
              onChange({ ...hosts, [name.trim()]: addr.trim() });
              setName("");
              setAddr("");
            }}
          >
            <Plus />
            添加别名
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function GrantCard({
  grant,
  index,
  onChange,
  onRemove,
  disabled,
}: {
  grant: AclGrant;
  index: number;
  onChange: (g: AclGrant) => void;
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="info">访问授权 #{index + 1}</Badge>
        <InlineConfirmButton
          size="xs"
          variant="ghost"
          icon={<Trash2 />}
          label="删除规则"
          confirmLabel="确认删除"
          disabled={disabled}
          onConfirm={onRemove}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">发起方 (src)</Label>
        <ChipInput
          values={grant.src}
          disabled={disabled}
          hints={TARGET_HINTS}
          placeholder="如 group:dev 或 user@example.com"
          onChange={(src) => onChange({ ...grant, src })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">目标方 (dst)</Label>
        <ChipInput
          values={grant.dst}
          disabled={disabled}
          hints={TARGET_HINTS}
          placeholder="如 tag:server 或 *"
          onChange={(dst) => onChange({ ...grant, dst })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">放行协议与端口 (ip)</Label>
        <ChipInput
          values={grant.ip || []}
          disabled={disabled}
          hints={PORT_HINTS}
          placeholder="如 tcp:443、udp:53 或 *"
          onChange={(ip) => onChange({ ...grant, ip })}
        />
      </div>
    </div>
  );
}

export function AclRuleCard({
  rule,
  index,
  onChange,
  onRemove,
  disabled,
}: {
  rule: AclRule;
  index: number;
  onChange: (r: AclRule) => void;
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="neutral">传统 ACL #{index + 1}</Badge>
        <InlineConfirmButton
          size="xs"
          variant="ghost"
          icon={<Trash2 />}
          label="删除"
          confirmLabel="确认删除"
          disabled={disabled}
          onConfirm={onRemove}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">来源 (src)</Label>
        <ChipInput
          values={rule.src}
          disabled={disabled}
          hints={TARGET_HINTS}
          onChange={(src) => onChange({ ...rule, src })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">目标地址:端口 (dst)</Label>
        <ChipInput
          values={rule.dst}
          disabled={disabled}
          placeholder="如 tag:web:443 或 *:*"
          onChange={(dst) => onChange({ ...rule, dst })}
        />
      </div>
    </div>
  );
}

export function SshCard({
  rule,
  index,
  onChange,
  onRemove,
  disabled,
}: {
  rule: AclSsh;
  index: number;
  onChange: (r: AclSsh) => void;
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="info">Tailscale SSH #{index + 1}</Badge>
        <InlineConfirmButton
          size="xs"
          variant="ghost"
          icon={<Trash2 />}
          label="删除"
          confirmLabel="确认删除"
          disabled={disabled}
          onConfirm={onRemove}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">允许发起连接的身份 (src)</Label>
        <ChipInput
          values={rule.src}
          disabled={disabled}
          hints={TARGET_HINTS}
          onChange={(src) => onChange({ ...rule, src })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">目标受控主机 (dst)</Label>
        <ChipInput
          values={rule.dst}
          disabled={disabled}
          hints={TARGET_HINTS}
          onChange={(dst) => onChange({ ...rule, dst })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">允许登录的系统账户 (users)</Label>
        <ChipInput
          values={rule.users}
          disabled={disabled}
          hints={[
            { value: "autogroup:nonroot", label: "所有非 root 用户" },
            { value: "root", label: "root" },
            { value: "ubuntu", label: "ubuntu" },
          ]}
          onChange={(users) => onChange({ ...rule, users })}
        />
      </div>
    </div>
  );
}
