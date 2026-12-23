import { useMemo, useState } from "react";
import { Laptop, Server, Smartphone, Zap } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, SurfaceAction } from "@/components/console/ActionPrimitives";
import { PathBadge } from "@/components/console/PathBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { primaryPeerIp, tsApi, type PeerView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";

const ZH_COLLATOR = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});

function DeviceGlyph({ os }: { os: string }) {
  const lower = os.toLowerCase();
  if (lower.includes("ios") || lower.includes("android")) {
    return <Smartphone className="size-4" />;
  }
  if (lower.includes("linux")) {
    return <Server className="size-4" />;
  }
  return <Laptop className="size-4" />;
}

export function PeerDeviceGrid({
  peers,
  selected,
  onSelect,
  taildropOnly = false,
  disabled,
  emptyHint = "暂无在线设备。请确认目标设备已登录并处于在线状态。",
  actionHint,
}: {
  peers: PeerView[];
  selected?: string;
  onSelect: (peer: PeerView) => void;
  taildropOnly?: boolean;
  disabled?: boolean;
  emptyHint?: string;
  actionHint?: string;
}) {
  const [punchingId, setPunchingId] = useState<string | null>(null);
  const [upgradedIds, setUpgradedIds] = useState<Record<string, boolean>>({});

  const online = useMemo(() => {
    return peers
      .filter((p) => p.online)
      .slice()
      .sort((a, b) => {
        if (taildropOnly) {
          const aOk = a.taildropTarget !== false && a.tags.length === 0 ? 1 : 0;
          const bOk = b.taildropTarget !== false && b.tags.length === 0 ? 1 : 0;
          if (aOk !== bOk) return bOk - aOk;
        }
        return ZH_COLLATOR.compare(
          a.hostname || a.dnsName,
          b.hostname || b.dnsName,
        );
      });
  }, [peers, taildropOnly]);

  if (!online.length) {
    return <EmptyState title="未发现在线对端设备" description={emptyHint} />;
  }

  const handleQuickPunch = async (
    e: React.MouseEvent,
    peer: PeerView,
  ) => {
    e.stopPropagation();
    const target = primaryPeerIp(peer) || peer.dnsName || peer.hostname;
    if (!target) return;
    setPunchingId(peer.id);
    try {
      const res = await tsApi.upgradePeerDirect(target);
      if (res.upgradedToDirect) {
        setUpgradedIds((prev) => ({ ...prev, [peer.id]: true }));
        toast.success(
          `${peer.hostname || target} 已打洞升级为直连，现在发送大文件可跑满带宽`,
        );
      } else {
        toast.message(res.diagnosis);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setPunchingId(null);
    }
  };

  return (
    <div className="@container/peers space-y-2">
      {actionHint ? (
        <p className="text-xs text-muted-foreground">{actionHint}</p>
      ) : null}
      <div className="grid gap-2 @md/peers:grid-cols-2 @2xl/peers:grid-cols-3">
        {online.map((p) => {
          const name = p.hostname || p.dnsName || p.id;
          const active = selected === p.hostname || selected === p.dnsName;
          const restricted =
            taildropOnly && (p.tags.length > 0 || p.isSelfUser === false);
          const effectivePath = upgradedIds[p.id] ? "direct" : p.pathKind;
          const isDerp = effectivePath === "derp" || effectivePath === "idle";

          return (
            <div
              key={p.id || p.dnsName}
              className={cn(
                "flex flex-col justify-between gap-2 rounded-lg border px-3 py-2.5 transition-colors",
                active
                  ? "border-primary bg-accent/55"
                  : "border-border bg-card hover:border-primary/45 hover:bg-muted/35",
              )}
            >
              <SurfaceAction
                disabled={disabled || restricted}
                aria-pressed={active}
                onClick={() => onSelect(p)}
                hint={
                  restricted
                    ? "文件快传仅允许投递至同一账号名下的个人设备（不含带标签服务器或跨账号共享设备）"
                    : `点击立即通过文件快传投递至 ${name}`
                }
                className="flex w-full items-start gap-3 text-left"
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border",
                    active
                      ? "border-primary/30 bg-primary text-primary-foreground"
                      : "border-border bg-muted/60 text-muted-foreground",
                  )}
                >
                  <DeviceGlyph os={p.os} />
                </span>

                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {name}
                    </span>
                    <PathBadge kind={effectivePath} />
                  </span>
                  <span className="block truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                    {p.ips[0] || "无 IP"}
                    {p.os ? ` · ${p.os}` : ""}
                  </span>
                  {restricted ? (
                    <Badge variant="neutral" className="text-[10px]">
                      {p.tags.length > 0
                        ? "标签节点不支持快传"
                        : "跨账号节点不支持快传"}
                    </Badge>
                  ) : null}
                </span>
              </SurfaceAction>

              {!restricted && isDerp ? (
                <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                  <span className="truncate">中继传输较慢，建议先切直连</span>
                  <Button
                    size="xs"
                    variant="outline"
                    loading={punchingId === p.id}
                    onClick={(e) => void handleQuickPunch(e, p)}
                  >
                    {punchingId !== p.id ? <Zap /> : null}
                    先切直连
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
