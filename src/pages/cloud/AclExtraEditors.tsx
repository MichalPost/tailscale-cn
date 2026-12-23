import { useMemo, useState } from "react";
import { CheckCircle2, Play, Plus, Trash2, XCircle } from "lucide-react";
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
import type { AclAutoApprovers, AclNodeAttr, AclPolicy } from "@/lib/aclPolicy";
import {
  collectMatrixActors,
  simulatePolicyAccess,
} from "@/lib/aclSimulator";
import { cn } from "@/lib/utils";

const ATTR_QUICK_CHIPS = [
  { value: "drive:share", label: "Taildrive 允许共享 (drive:share)" },
  { value: "drive:access", label: "Taildrive 允许挂载 (drive:access)" },
  { value: "funnel", label: "允许公网暴露 (funnel)" },
];

export function NodeAttrsEditor({
  nodeAttrs,
  disabled,
  onChange,
}: {
  nodeAttrs: AclNodeAttr[];
  disabled?: boolean;
  onChange: (next: AclNodeAttr[]) => void;
}) {
  const [targetRaw, setTargetRaw] = useState("autogroup:member");
  const [attrRaw, setAttrRaw] = useState("drive:share, drive:access");

  const handleAdd = () => {
    const targets = targetRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const attrs = attrRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!targets.length || !attrs.length) return;
    onChange([...nodeAttrs, { target: targets, attr: attrs }]);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>节点能力属性 (nodeAttrs)</CardTitle>
        <CardDescription>
          控制哪些设备或成员允许使用 Taildrive 共享网盘（drive:share / drive:access）与 Funnel 公网暴露。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {ATTR_QUICK_CHIPS.map((c) => (
            <Button
              key={c.value}
              size="xs"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                const cur = attrRaw
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean);
                if (!cur.includes(c.value)) {
                  setAttrRaw([...cur, c.value].join(", "));
                }
              }}
            >
              + {c.label}
            </Button>
          ))}
        </div>

        <div className="grid gap-2.5 @2xl/page:grid-cols-[1fr_1fr_auto]">
          <Input
            className="font-mono text-xs"
            placeholder="目标（如 autogroup:member, tag:server）"
            value={targetRaw}
            disabled={disabled}
            onChange={(e) => setTargetRaw(e.target.value)}
          />
          <Input
            className="font-mono text-xs"
            placeholder="属性（如 drive:share, funnel）"
            value={attrRaw}
            disabled={disabled}
            onChange={(e) => setAttrRaw(e.target.value)}
          />
          <Button size="sm" disabled={disabled} onClick={handleAdd}>
            <Plus />
            添加属性规则
          </Button>
        </div>

        <div className="space-y-2">
          {nodeAttrs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              当前尚未配置任何 nodeAttrs 节点能力条目。
            </p>
          ) : (
            nodeAttrs.map((item, idx) => (
              <div
                key={`na-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/25 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-semibold text-foreground">
                    {(item.target || []).join(", ")}
                  </span>
                  <span className="text-muted-foreground">→</span>
                  {(item.attr || []).map((a) => (
                    <Badge key={a} variant="info" className="font-mono">
                      {a}
                    </Badge>
                  ))}
                  {item.app ? (
                    <Badge variant="neutral">含扩展 app 载荷</Badge>
                  ) : null}
                </div>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="移除该条节点属性"
                  disabled={disabled}
                  onClick={() =>
                    onChange(nodeAttrs.filter((_, i) => i !== idx))
                  }
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function AutoApproversEditor({
  approvers,
  disabled,
  onChange,
}: {
  approvers: AclAutoApprovers;
  disabled?: boolean;
  onChange: (next: AclAutoApprovers) => void;
}) {
  const [cidr, setCidr] = useState("192.168.1.0/24");
  const [who, setWho] = useState("autogroup:admin");
  const [exitWho, setExitWho] = useState((approvers.exitNode || []).join(", "));

  const routes = approvers.routes || {};

  return (
    <Card>
      <CardHeader>
        <CardTitle>子网路由与出口自动审批 (autoApprovers)</CardTitle>
        <CardDescription>
          免人工点击，允许指定成员或标签节点宣告的子网 CIDR 与出口节点自动获批生效。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3.5 text-xs">
        <div className="space-y-1.5">
          <Label className="text-xs">允许自动批准为出口节点的主体（逗号分隔）</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-md font-mono text-xs"
              placeholder="例如 autogroup:admin, tag:exit"
              value={exitWho}
              disabled={disabled}
              onChange={(e) => setExitWho(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                const list = exitWho
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean);
                onChange({ ...approvers, exitNode: list });
              }}
            >
              保存出口自动审批
            </Button>
          </div>
        </div>

        <div className="space-y-2 border-t border-border/70 pt-3">
          <Label className="text-xs">新增子网 CIDR 自动审批映射</Label>
          <div className="grid gap-2 @2xl/page:grid-cols-[180px_1fr_auto]">
            <Input
              className="font-mono text-xs"
              placeholder="192.168.1.0/24"
              value={cidr}
              disabled={disabled}
              onChange={(e) => setCidr(e.target.value)}
            />
            <Input
              className="font-mono text-xs"
              placeholder="autogroup:admin, tag:router"
              value={who}
              disabled={disabled}
              onChange={(e) => setWho(e.target.value)}
            />
            <Button
              size="sm"
              disabled={disabled || !cidr.trim() || !who.trim()}
              onClick={() => {
                const list = who
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean);
                onChange({
                  ...approvers,
                  routes: { ...routes, [cidr.trim()]: list },
                });
              }}
            >
              <Plus />
              添加路由规则
            </Button>
          </div>

          <div className="space-y-1.5">
            {Object.entries(routes).map(([routeKey, owners]) => (
              <div
                key={routeKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/25 px-3 py-1.5"
              >
                <span className="font-mono">
                  <span className="font-semibold text-foreground">{routeKey}</span>
                  <span className="mx-2 text-muted-foreground">←</span>
                  <span className="text-muted-foreground">
                    {(owners || []).join(", ")}
                  </span>
                </span>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="删除路由自动审批"
                  disabled={disabled}
                  onClick={() => {
                    const nextRoutes = { ...routes };
                    delete nextRoutes[routeKey];
                    onChange({ ...approvers, routes: nextRoutes });
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function AclSimulatorPanel({ policy }: { policy: AclPolicy }) {
  const actors = useMemo(() => collectMatrixActors(policy), [policy]);
  const [src, setSrc] = useState(actors[0] || "autogroup:member");
  const [dst, setDst] = useState(actors[1] || actors[0] || "autogroup:member");
  const [proto, setProto] = useState<"tcp" | "udp" | "icmp">("tcp");
  const [portRaw, setPortRaw] = useState("22");

  const port = Math.max(1, Math.min(65535, Number(portRaw) || 22));
  const verdict = useMemo(
    () => simulatePolicyAccess(policy, { src, dst, port, proto }),
    [policy, src, dst, port, proto],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>离线零信任连通性模拟器与可达矩阵</CardTitle>
        <CardDescription>
          发布前在本地即时推演任意源主体到目标主体的端口放行结果，并生成全网主体 N×N 连通矩阵。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        <div className="grid gap-2.5 @md/page:grid-cols-2 @2xl/page:grid-cols-4">
          <div className="space-y-1">
            <Label className="text-xs">发起源 (Source)</Label>
            <Input
              className="font-mono text-xs"
              value={src}
              onChange={(e) => setSrc(e.target.value)}
              placeholder="alice@example.com 或 group:dev"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">访问目标 (Destination)</Label>
            <Input
              className="font-mono text-xs"
              value={dst}
              onChange={(e) => setDst(e.target.value)}
              placeholder="tag:server 或 100.64.0.1"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">协议</Label>
            <Select
              value={proto}
              onValueChange={(v: string) =>
                setProto(v as "tcp" | "udp" | "icmp")
              }
            >
              <SelectTrigger className="w-full font-mono text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tcp">TCP</SelectItem>
                <SelectItem value="udp">UDP</SelectItem>
                <SelectItem value="icmp">ICMP (Ping)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">目标端口</Label>
            <Input
              className="font-mono text-xs tabular-nums"
              value={portRaw}
              disabled={proto === "icmp"}
              onChange={(e) => setPortRaw(e.target.value)}
            />
          </div>
        </div>

        <div
          className={cn(
            "flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 font-medium",
            verdict.allowed
              ? "border-success/40 bg-success-subtle/70 text-foreground"
              : "border-destructive/40 bg-destructive-subtle/60 text-destructive",
          )}
        >
          {verdict.allowed ? (
            <CheckCircle2 className="size-4 shrink-0 text-success" />
          ) : (
            <XCircle className="size-4 shrink-0 text-destructive" />
          )}
          <span className="leading-relaxed">{verdict.summary}</span>
        </div>

        {actors.length >= 2 ? (
          <div className="space-y-2 overflow-x-auto">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Play className="size-3.5 text-primary" />
              <span>
                主体可达性矩阵预览（基于当前协议 {proto.toUpperCase()}/{port}）
              </span>
            </div>
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-1.5 pr-2">源 \ 目标</th>
                  {actors.map((a) => (
                    <th key={`col-${a}`} className="px-2 py-1.5 truncate max-w-28">
                      {a.replace("autogroup:", "auto:")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {actors.map((rowActor) => (
                  <tr key={`row-${rowActor}`}>
                    <td className="py-1.5 pr-2 font-semibold text-foreground">
                      {rowActor.replace("autogroup:", "auto:")}
                    </td>
                    {actors.map((colActor) => {
                      const res = simulatePolicyAccess(policy, {
                        src: rowActor,
                        dst: colActor,
                        port,
                        proto,
                      });
                      return (
                        <td key={`${rowActor}->${colActor}`} className="px-2 py-1.5">
                          <Badge
                            variant={res.allowed ? "success" : "neutral"}
                            className="px-1.5 py-0 text-[10px]"
                          >
                            {res.allowed ? "允许" : "拒绝"}
                          </Badge>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
