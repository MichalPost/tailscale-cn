import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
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
          <span className="text-[11px] text-muted-foreground">未填写</span>
        ) : (
          values.map((v) => (
            <Badge key={v} variant="secondary" className="gap-1 pr-1 font-normal">
              <span title={targetHintLabel(v)}>{v}</span>
              <button
                type="button"
                className="rounded px-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                disabled={disabled}
                onClick={() => onChange(values.filter((x) => x !== v))}
                aria-label={`移除 ${v}`}
              >
                ×
              </button>
            </Badge>
          ))
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          value={draft}
          disabled={disabled}
          placeholder={placeholder || "输入后回车添加"}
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
          size="sm"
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
            <button
              key={h.value + h.label}
              type="button"
              disabled={disabled}
              className="rounded-md border border-dashed px-1.5 py-0.5 text-[10px] text-muted-foreground hover:border-foreground/30 hover:text-foreground disabled:opacity-40"
              title={h.value}
              onClick={() => {
                if (h.value.endsWith(":")) {
                  setDraft(h.value);
                  return;
                }
                add(h.value);
              }}
            >
              {h.label}
            </button>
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
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无</p>
        ) : (
          entries.map(([k, members]) => (
            <div key={k} className="space-y-2 rounded-lg border px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="font-mono text-xs">{k}</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => {
                    const next = { ...map };
                    delete next[k];
                    onChange(next);
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
              <ChipInput
                values={members}
                disabled={disabled}
                placeholder="成员：邮箱 / 组 / 标签"
                onChange={(list) => onChange({ ...map, [k]: list })}
              />
            </div>
          ))
        )}
        <div className="flex flex-wrap gap-2">
          <Input
            className="max-w-xs font-mono"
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
            <Plus className="size-3.5" />
            新建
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
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">主机别名</CardTitle>
        <CardDescription>给设备或网段起短名，方便在规则里引用</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无</p>
        ) : (
          entries.map(([k, v]) => (
            <div
              key={k}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
            >
              <div>
                <div className="font-mono text-xs font-medium">{k}</div>
                <div className="font-mono text-[11px] text-muted-foreground">{v}</div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => {
                  const next = { ...hosts };
                  delete next[k];
                  onChange(next);
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))
        )}
        <div className="flex flex-wrap gap-2">
          <Input
            className="max-w-[140px]"
            placeholder="名称"
            value={name}
            disabled={disabled}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            className="max-w-[200px] font-mono"
            placeholder="IP 或网段"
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
            <Plus className="size-3.5" />
            添加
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
    <div className="space-y-3 rounded-lg border px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="outline">授权 #{index + 1}</Badge>
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">谁可以发起（来源）</Label>
        <ChipInput
          values={grant.src}
          disabled={disabled}
          hints={TARGET_HINTS}
          placeholder="如 group:工程 或 user@公司.com"
          onChange={(src) => onChange({ ...grant, src })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">可以访问谁（目标）</Label>
        <ChipInput
          values={grant.dst}
          disabled={disabled}
          hints={TARGET_HINTS}
          placeholder="如 tag:服务器 或 *"
          onChange={(dst) => onChange({ ...grant, dst })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">端口 / 协议</Label>
        <ChipInput
          values={grant.ip || []}
          disabled={disabled}
          hints={PORT_HINTS}
          placeholder="如 tcp:443 或 *"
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
    <div className="space-y-3 rounded-lg border px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="outline">传统规则 #{index + 1}</Badge>
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        目标写法为「地址:端口」，例如 tag:web:443。新策略更推荐用「访问授权」。
      </p>
      <div className="space-y-1.5">
        <Label className="text-xs">来源</Label>
        <ChipInput
          values={rule.src}
          disabled={disabled}
          hints={TARGET_HINTS}
          onChange={(src) => onChange({ ...rule, src })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">目标（含端口）</Label>
        <ChipInput
          values={rule.dst}
          disabled={disabled}
          placeholder="如 *:22 或 tag:db:5432"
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
    <div className="space-y-3 rounded-lg border px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="outline">SSH #{index + 1}</Badge>
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">谁可以连</Label>
        <ChipInput
          values={rule.src}
          disabled={disabled}
          hints={TARGET_HINTS}
          onChange={(src) => onChange({ ...rule, src })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">连到哪些设备</Label>
        <ChipInput
          values={rule.dst}
          disabled={disabled}
          hints={TARGET_HINTS}
          onChange={(dst) => onChange({ ...rule, dst })}
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">登录系统用户</Label>
        <ChipInput
          values={rule.users}
          disabled={disabled}
          hints={[
            { value: "autogroup:nonroot", label: "非 root" },
            { value: "root", label: "root" },
            { value: "ubuntu", label: "ubuntu" },
          ]}
          onChange={(users) => onChange({ ...rule, users })}
        />
      </div>
    </div>
  );
}
