import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { Copy, Loader2, LogIn, Radio, Search, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  backendStateLabel,
  formatBytes,
  keyExpiryLabel,
  pathKindLabel,
  type PeerView,
  type StatusView,
} from "@/lib/tailscale";
import { segmentedClass } from "@/lib/segmented";
import { cn } from "@/lib/utils";

export function DevicesPage({
  status,
  busy,
  onPing,
  onUseExit,
  onOpenCloud,
  onConnect,
  onLogin,
}: {
  status: StatusView | null;
  busy: boolean;
  onPing: (target: string) => void;
  onUseExit: (target: string) => void;
  onOpenCloud?: () => void;
  onConnect?: () => void;
  onLogin?: () => void;
}) {
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [filter, setFilter] = useState<"all" | "online" | "derp" | "direct" | "tagged">(
    "all",
  );
  const [filterPending, startFilterTransition] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);

  const self: PeerView | null = status
    ? {
        id: "self",
        hostname: status.selfHost,
        dnsName: status.selfDns,
        online: status.backendState === "Running",
        active: true,
        os: "",
        ips: status.selfIps,
        relay: status.selfRelay,
        curAddr: "",
        peerRelay: "",
        pathKind: "self",
        rxBytes: 0,
        txBytes: 0,
        exitNode: false,
        exitNodeOption: false,
        userName: status.account.displayName,
        tags: status.selfTags || [],
        keyExpiry: status.selfKeyExpiry || "",
        expired: !!status.selfExpired,
        lastSeen: "",
      }
    : null;

  const list = useMemo(() => {
    const all = [...(self ? [self] : []), ...(status?.peers || [])];
    return all.filter((p) => {
      if (filter === "online" && !p.online) return false;
      if (filter === "derp" && p.pathKind !== "derp") return false;
      if (filter === "direct" && p.pathKind !== "direct") return false;
      if (filter === "tagged" && !(p.tags || []).length) return false;
      if (!deferredQ.trim()) return true;
      const hay =
        `${p.hostname} ${p.dnsName} ${p.ips.join(" ")} ${(p.tags || []).join(" ")}`.toLowerCase();
      return hay.includes(deferredQ.trim().toLowerCase());
    });
  }, [self, status?.peers, filter, deferredQ]);

  const searching = q !== deferredQ;
  const backend = status?.backendState;
  const notOnline = !status || backend !== "Running";

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("已复制");
    } catch {
      toast.error("复制失败");
    }
  };

  return (
    <div className="@container/devices mx-auto max-w-4xl space-y-4 motion-safe:animate-fade-in">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">设备</h1>
        <p className="text-sm text-muted-foreground text-pretty">
          查看路径（直连 / 中继）、标签与密钥到期；审批与改标签请到云端管理
        </p>
      </header>

      {notOnline ? (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="space-y-1 text-sm">
              <p className="font-medium">
                本机尚未上线（{backendStateLabel(backend)}）
              </p>
              <p className="text-muted-foreground">
                设备页显示「离线 / 无地址」是正常的：组网服务可能已在跑，但还没完成连接或登录。请先点「连接上线」或「浏览器登录」。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {onConnect ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={onConnect}
                >
                  {busy ? <Loader2 className="animate-spin" /> : <Unplug />}
                  连接上线
                </Button>
              ) : null}
              {onLogin ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={onLogin}
                >
                  <LogIn />
                  浏览器登录
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="搜索设备名、IP 或标签"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {(
          [
            ["all", "全部"],
            ["online", "在线"],
            ["direct", "直连"],
            ["derp", "中继"],
            ["tagged", "有标签"],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={filter === id ? "default" : "outline"}
            aria-pressed={filter === id}
            className={segmentedClass(filter === id)}
            onClick={() => startFilterTransition(() => setFilter(id))}
          >
            {label}
          </Button>
        ))}
        {onOpenCloud ? (
          <Button type="button" size="sm" variant="secondary" onClick={onOpenCloud}>
            云端审批 / 标签
          </Button>
        ) : null}
      </div>

      <div
        className={cn(
          "space-y-2 transition-opacity",
          (searching || filterPending) && "opacity-70",
        )}
      >
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">没有匹配的设备。</p>
        ) : (
          list.map((p) => {
            const exp = keyExpiryLabel(p.keyExpiry, p.expired);
            const expanded = openId === (p.id || p.dnsName);
            return (
              <Card key={p.id || p.dnsName}>
                <CardContent className="space-y-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">
                          {p.hostname || p.dnsName || "未命名"}
                        </span>
                        {p.online ? (
                          <Badge>在线</Badge>
                        ) : (
                          <Badge variant="outline">离线</Badge>
                        )}
                        <Badge
                          variant={
                            p.pathKind === "direct"
                              ? "default"
                              : p.pathKind === "derp"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {pathKindLabel(p.pathKind)}
                        </Badge>
                        {p.exitNode ? <Badge variant="secondary">当前出口</Badge> : null}
                        {p.exitNodeOption ? (
                          <Badge variant="outline">可作出口</Badge>
                        ) : null}
                        {exp ? (
                          <Badge variant={p.expired ? "destructive" : "secondary"}>
                            {exp}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {p.dnsName || "—"}
                        {p.userName ? ` · ${p.userName}` : ""}
                      </p>
                      {(p.tags || []).length ? (
                        <div className="flex flex-wrap gap-1">
                          {p.tags.map((t) => (
                            <Badge key={t} variant="outline" className="font-mono text-[10px]">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                      <p className="text-[11px] text-muted-foreground">
                        {(p.ips || []).join(" · ") || "无地址"}
                        {p.curAddr ? ` · via ${p.curAddr}` : ""}
                        {p.relay ? ` · 中继区 ${p.relay}` : ""}
                        {p.peerRelay ? ` · 节点中继 ${p.peerRelay}` : ""}
                        {p.pathKind !== "self"
                          ? ` · ↓${formatBytes(p.rxBytes)} ↑${formatBytes(p.txBytes)}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {p.ips[0] ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void copy(p.ips[0])}
                        >
                          <Copy />
                          IP
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setOpenId(expanded ? null : p.id || p.dnsName)
                        }
                      >
                        {expanded ? "收起" : "详情"}
                      </Button>
                      {p.pathKind !== "self" ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy || !p.online}
                            onClick={() =>
                              onPing(p.dnsName || p.hostname || p.ips[0])
                            }
                          >
                            {busy ? <Loader2 className="animate-spin" /> : <Radio />}
                            Ping
                          </Button>
                          {p.exitNodeOption ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() =>
                                onUseExit(p.ips[0] || p.dnsName || p.hostname)
                              }
                            >
                              用作出口
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                  {expanded ? (
                    <div className="rounded-lg border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground space-y-1">
                      <p>
                        <span className="text-foreground">路径：</span>
                        {pathKindLabel(p.pathKind)}
                        {p.pathKind === "direct" && " · 点对点，通常延迟最低"}
                        {p.pathKind === "derp" && " · 经 DERP 中继，可到「诊断」看各区延迟"}
                        {p.pathKind === "peer-relay" && " · 经组网内其他节点中转"}
                      </p>
                      {p.keyExpiry ? (
                        <p>
                          <span className="text-foreground">密钥到期：</span>
                          <span className="font-mono">{p.keyExpiry}</span>
                          {exp ? `（${exp}）` : ""}
                        </p>
                      ) : null}
                      {p.lastSeen ? (
                        <p>
                          <span className="text-foreground">上次见到：</span>
                          <span className="font-mono">{p.lastSeen}</span>
                        </p>
                      ) : null}
                      <p>
                        改标签、禁用密钥到期、审批设备 → 使用「云端管理」。本页数据来自本机状态。
                      </p>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
