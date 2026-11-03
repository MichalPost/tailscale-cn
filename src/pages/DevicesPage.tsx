import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { Copy, Loader2, Radio, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  formatBytes,
  pathKindLabel,
  type PeerView,
  type StatusView,
} from "@/lib/tailscale";
import { cn } from "@/lib/utils";

export function DevicesPage({
  status,
  busy,
  onPing,
  onUseExit,
}: {
  status: StatusView | null;
  busy: boolean;
  onPing: (target: string) => void;
  onUseExit: (target: string) => void;
}) {
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [filter, setFilter] = useState<"all" | "online" | "derp" | "direct">(
    "all",
  );
  const [filterPending, startFilterTransition] = useTransition();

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
      }
    : null;

  const list = useMemo(() => {
    const all = [...(self ? [self] : []), ...(status?.peers || [])];
    return all.filter((p) => {
      if (filter === "online" && !p.online) return false;
      if (filter === "derp" && p.pathKind !== "derp") return false;
      if (filter === "direct" && p.pathKind !== "direct") return false;
      if (!deferredQ.trim()) return true;
      const hay = `${p.hostname} ${p.dnsName} ${p.ips.join(" ")}`.toLowerCase();
      return hay.includes(deferredQ.trim().toLowerCase());
    });
  }, [self, status?.peers, filter, deferredQ]);

  const searching = q !== deferredQ;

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
          浏览网内设备，查看是直连还是中继，可测试连通、复制 IP
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="搜索设备名或 IP"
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
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={filter === id ? "default" : "outline"}
            onClick={() => startFilterTransition(() => setFilter(id))}
          >
            {label}
          </Button>
        ))}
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
          list.map((p) => (
            <Card key={p.id || p.dnsName}>
              <CardContent className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {p.hostname || p.dnsName || "未命名"}
                    </span>
                    {p.online ? <Badge>在线</Badge> : <Badge variant="outline">离线</Badge>}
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
                  </div>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {p.dnsName || "—"}
                    {p.userName ? ` · ${p.userName}` : ""}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {(p.ips || []).join(" · ") || "无地址"}
                    {p.curAddr ? ` · via ${p.curAddr}` : ""}
                    {p.relay ? ` · 中继 ${p.relay}` : ""}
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
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
