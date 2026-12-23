import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Cloud,
  Laptop,
  LogIn,
  Network,
  Power,
  Search,
  X,
  Zap,
} from "lucide-react";
import type { DeviceDrillFilter } from "@/components/ConclusionStrip";
import { EmptyState } from "@/components/console/ActionPrimitives";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PageId } from "@/lib/pages";
import { backendStateLabel, type PeerView, type StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";
import { DeviceCardRow } from "@/pages/devices/DeviceCardRow";

type SortMode = "online" | "name" | "traffic";
const VIRTUAL_THRESHOLD = 28;

const ZH_COLLATOR = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});

export function DevicesPage({
  status,
  busy,
  derpNames = {},
  peerRates = {},
  initialFilter = "all",
  onFilterChange,
  onInspectPeer,
  onUseExit,
  onNavigate,
  onConnect,
  onLogin,
  onRefresh,
}: {
  status: StatusView | null;
  busy: boolean;
  derpNames?: Record<string, string>;
  peerRates?: Record<string, { rxBps: number; txBps: number }>;
  initialFilter?: DeviceDrillFilter;
  onFilterChange?: (next: DeviceDrillFilter) => void;
  onInspectPeer: (peer: PeerView) => void;
  onUseExit: (target: string) => void;
  onNavigate?: (page: PageId) => void;
  onConnect?: () => void;
  onLogin?: () => void;
  onRefresh?: () => void;
}) {
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [filter, setFilter] = useState<DeviceDrillFilter>(initialFilter);
  const [sortBy, setSortBy] = useState<SortMode>("online");
  const [filterPending, startFilterTransition] = useTransition();
  const scrollParentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const selfHost = status?.selfHost || "";
  const selfDns = status?.selfDns || "";
  const selfIpsKey = (status?.selfIps || []).join(",");
  const selfRelay = status?.selfRelay || "";
  const backend = status?.backendState;
  const userDisplay =
    status?.account.displayName || status?.account.loginName || "";
  const selfTagsKey = (status?.selfTags || []).join(",");
  const selfExpiry = status?.selfKeyExpiry || "";
  const selfExpired = !!status?.selfExpired;

  const selfNode = useMemo<PeerView | null>(() => {
    if (!status) return null;
    return {
      id: "__self__",
      hostname: selfHost,
      dnsName: selfDns,
      online: backend === "Running",
      active: true,
      os: "本机",
      ips: selfIpsKey ? selfIpsKey.split(",") : [],
      relay: selfRelay,
      curAddr: "",
      peerRelay: "",
      pathKind: "self",
      rxBytes: 0,
      txBytes: 0,
      exitNode: false,
      exitNodeOption: false,
      userName: userDisplay,
      tags: selfTagsKey ? selfTagsKey.split(",") : [],
      keyExpiry: selfExpiry,
      expired: selfExpired,
      lastSeen: "",
      isSelfUser: true,
      taildropTarget: false,
    };
  }, [
    status !== null,
    selfHost,
    selfDns,
    backend,
    selfIpsKey,
    selfRelay,
    userDisplay,
    selfTagsKey,
    selfExpiry,
    selfExpired,
  ]);

  const allDevices = useMemo(() => {
    const peers = status?.peers || [];
    return selfNode ? [selfNode, ...peers] : peers;
  }, [selfNode, status?.peers]);

  const counts = useMemo(() => {
    let online = 0;
    let direct = 0;
    let derp = 0;
    let peerRelay = 0;
    let offline = 0;
    let tagged = 0;
    for (const p of allDevices) {
      if (p.online) online += 1;
      else offline += 1;
      if (p.pathKind === "direct") direct += 1;
      if (p.pathKind === "derp") derp += 1;
      if (p.pathKind === "peer-relay") peerRelay += 1;
      if (p.tags.length > 0) tagged += 1;
    }
    return {
      all: allDevices.length,
      online,
      direct,
      derp,
      peerRelay,
      offline,
      tagged,
    };
  }, [allDevices]);

  const filteredList = useMemo(() => {
    const kw = deferredQ.trim().toLowerCase();
    const matched = allDevices.filter((p) => {
      if (filter === "online" && !p.online) return false;
      if (filter === "direct" && p.pathKind !== "direct") return false;
      if (filter === "derp" && p.pathKind !== "derp") return false;
      if (filter === "peer-relay" && p.pathKind !== "peer-relay") return false;
      if (filter === "offline" && p.online) return false;
      if (filter === "tagged" && p.tags.length === 0) return false;
      if (!kw) return true;
      const hay =
        `${p.hostname} ${p.dnsName} ${p.userName} ${p.os} ${p.ips.join(" ")} ${p.tags.join(" ")} ${(p.primaryRoutes || []).join(" ")}`.toLowerCase();
      return hay.includes(kw);
    });

    return matched.sort((a, b) => {
      if (a.pathKind === "self") return -1;
      if (b.pathKind === "self") return 1;
      if (sortBy === "traffic") {
        return b.rxBytes + b.txBytes - (a.rxBytes + a.txBytes);
      }
      if (sortBy === "name") {
        return ZH_COLLATOR.compare(
          a.hostname || a.dnsName,
          b.hostname || b.dnsName,
        );
      }
      if (a.online !== b.online) return a.online ? -1 : 1;
      return ZH_COLLATOR.compare(
        a.hostname || a.dnsName,
        b.hostname || b.dnsName,
      );
    });
  }, [allDevices, filter, deferredQ, sortBy]);

  const useVirtual = filteredList.length > VIRTUAL_THRESHOLD;
  const virtualizer = useVirtualizer({
    count: useVirtual ? filteredList.length : 0,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 118,
    overscan: 6,
  });

  const applyFilter = (next: DeviceDrillFilter) => {
    startFilterTransition(() => {
      setFilter(next);
      onFilterChange?.(next);
    });
  };

  return (
    <PageContainer wide>
      <PageHeader
        title="网络设备"
        description="检视全网节点直连与 DERP 中继路径、一键单点打洞切直连、ML-KEM-768 后量子握手与 RDP / SSH 快捷连接。"
        actions={
          <>
            {onNavigate ? (
              <Button
                size="sm"
                variant={counts.derp > 0 ? "default" : "outline"}
                onClick={() => onNavigate("direct")}
              >
                <Zap />
                {counts.derp > 0 ? `直连攻坚 (${counts.derp})` : "直连攻坚"}
              </Button>
            ) : null}
            {onNavigate ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigate("topology")}
              >
                <Network />
                拓扑雷达
              </Button>
            ) : null}
            {onNavigate ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigate("cloud")}
              >
                <Cloud />
                云端审批与标签
              </Button>
            ) : null}
          </>
        }
      />

      {!status ? (
        <Card className="border-warning/35 bg-warning-subtle/50">
          <CardContent className="py-3.5 text-xs text-muted-foreground">
            暂未读取到设备列表：组网服务尚未运行。请点击上方横幅「启动服务」。
          </CardContent>
        </Card>
      ) : backend !== "Running" ? (
        <Card className="border-warning/35 bg-warning-subtle/50">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-foreground">
                本机当前未上线（{backendStateLabel(backend)}）
              </p>
              <p className="text-muted-foreground">
                未连接组网时对端设备显示离线属正常现象，连接或完成登录后即可实时探测直连路径。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {onConnect && backend !== "NeedsLogin" ? (
                <Button size="sm" disabled={busy} onClick={onConnect}>
                  <Power />
                  连接组网
                </Button>
              ) : null}
              {onLogin ? (
                <Button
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

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pr-8 pl-8"
              placeholder="搜索主机名、组网 DNS、100.x IP、子网路由或标签…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="清空搜索关键词"
                onClick={() => setQ("")}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </div>

          <Select
            value={sortBy}
            onValueChange={(v: string) => setSortBy(v as SortMode)}
          >
            <SelectTrigger size="default" className="w-38 text-xs">
              <SelectValue placeholder="排序方式" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="online">在线优先排序</SelectItem>
              <SelectItem value="name">按主机名排序</SelectItem>
              <SelectItem value="traffic">按累计流量排序</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <SegmentedControl
          ariaLabel="按连接状态与路径筛选"
          value={filter}
          onChange={applyFilter}
          options={[
            { value: "all", label: "全部", count: counts.all },
            { value: "online", label: "在线", count: counts.online },
            { value: "direct", label: "直连", count: counts.direct },
            { value: "derp", label: "DERP 中继", count: counts.derp },
            ...(counts.peerRelay > 0
              ? [
                  {
                    value: "peer-relay" as const,
                    label: "节点中继",
                    count: counts.peerRelay,
                  },
                ]
              : []),
            { value: "offline", label: "离线", count: counts.offline },
            { value: "tagged", label: "有标签", count: counts.tagged },
          ]}
        />
      </div>

      <div
        className={cn(
          "transition-opacity",
          (q !== deferredQ || filterPending) && "opacity-70",
        )}
      >
        {filteredList.length === 0 ? (
          <EmptyState
            icon={<Laptop className="size-4" />}
            title="没有匹配当前筛选条件的设备"
            description="可尝试清空搜索词或切换上方路径筛选标签。"
            action={
              filter !== "all" || q ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setQ("");
                    applyFilter("all");
                  }}
                >
                  重置筛选条件
                </Button>
              ) : undefined
            }
          />
        ) : useVirtual ? (
          <div
            ref={scrollParentRef}
            className="max-h-[calc(100dvh-16.5rem)] overflow-y-auto pr-1"
          >
            <div
              className="relative w-full"
              style={{ height: `${virtualizer.getTotalSize()}px` }}
            >
              {virtualizer
                .getVirtualItems()
                .map((vRow: { index: number; start: number }) => {
                  const p = filteredList[vRow.index];
                  const rowKey =
                    p.id || p.dnsName || `${p.hostname}-${vRow.index}`;
                  return (
                    <div
                      key={rowKey}
                      data-index={vRow.index}
                      ref={virtualizer.measureElement}
                      className="absolute top-0 left-0 w-full pb-2"
                      style={{ transform: `translateY(${vRow.start}px)` }}
                    >
                      <DeviceCardRow
                        peer={p}
                        busy={busy}
                        derpNames={derpNames}
                        rate={peerRates[p.id]}
                        onInspect={onInspectPeer}
                        onUseExit={onUseExit}
                        onRefresh={onRefresh}
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredList.map((p, idx) => {
              const rowKey = p.id || p.dnsName || `${p.hostname}-${idx}`;
              return (
                <DeviceCardRow
                  key={rowKey}
                  peer={p}
                  busy={busy}
                  derpNames={derpNames}
                  rate={peerRates[p.id]}
                  onInspect={onInspectPeer}
                  onUseExit={onUseExit}
                  onRefresh={onRefresh}
                />
              );
            })}
          </div>
        )}
      </div>
    </PageContainer>
  );
}
