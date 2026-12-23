import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { Cloud, LogIn, Power, Search, X } from "lucide-react";
import type { DeviceDrillFilter } from "@/components/ConclusionStrip";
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
import { backendStateLabel, type PeerView, type StatusView } from "@/lib/tailscale";
import { cn } from "@/lib/utils";
import { DeviceCardRow } from "@/pages/devices/DeviceCardRow";

type SortMode = "online" | "name" | "traffic";
const PAGE_BATCH = 60;

export function DevicesPage({
  status,
  busy,
  initialFilter = "all",
  onFilterChange,
  onUseExit,
  onOpenCloud,
  onConnect,
  onLogin,
}: {
  status: StatusView | null;
  busy: boolean;
  initialFilter?: DeviceDrillFilter;
  onFilterChange?: (next: DeviceDrillFilter) => void;
  onUseExit: (target: string) => void;
  onOpenCloud?: () => void;
  onConnect?: () => void;
  onLogin?: () => void;
}) {
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [filter, setFilter] = useState<DeviceDrillFilter>(initialFilter);
  const [sortBy, setSortBy] = useState<SortMode>("online");
  const [filterPending, startFilterTransition] = useTransition();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  const selfHost = status?.selfHost || "";
  const selfDns = status?.selfDns || "";
  const selfIpsKey = (status?.selfIps || []).join(",");
  const selfRelay = status?.selfRelay || "";
  const backend = status?.backendState;
  const userDisplay = status?.account.displayName || status?.account.loginName || "";
  const selfTagsKey = (status?.selfTags || []).join(",");
  const selfExpiry = status?.selfKeyExpiry || "";
  const selfExpired = !!status?.selfExpired;

  // 稳定化 self 引用，避免每次父组件渲染破坏 useMemo 缓存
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
        `${p.hostname} ${p.dnsName} ${p.userName} ${p.os} ${p.ips.join(" ")} ${p.tags.join(" ")}`.toLowerCase();
      return hay.includes(kw);
    });

    return matched.sort((a, b) => {
      if (a.pathKind === "self") return -1;
      if (b.pathKind === "self") return 1;
      if (sortBy === "traffic") {
        return b.rxBytes + b.txBytes - (a.rxBytes + a.txBytes);
      }
      if (sortBy === "name") {
        return (a.hostname || a.dnsName).localeCompare(
          b.hostname || b.dnsName,
          "zh-CN",
        );
      }
      if (a.online !== b.online) return a.online ? -1 : 1;
      return (a.hostname || a.dnsName).localeCompare(
        b.hostname || b.dnsName,
        "zh-CN",
      );
    });
  }, [allDevices, filter, deferredQ, sortBy]);

  useEffect(() => {
    setVisibleCount(PAGE_BATCH);
  }, [filter, deferredQ, sortBy]);

  const visibleSlice = useMemo(
    () => filteredList.slice(0, visibleCount),
    [filteredList, visibleCount],
  );

  const applyFilter = (next: DeviceDrillFilter) => {
    startFilterTransition(() => {
      setFilter(next);
      onFilterChange?.(next);
    });
  };

  return (
    <PageContainer>
      <PageHeader
        title="设备"
        description="检视全网节点连接路径（直连 / DERP 中继 / 节点中继）、端到端延迟与流量；设备审批与标签管理请前往云端管理"
        actions={
          onOpenCloud ? (
            <Button type="button" size="sm" variant="outline" onClick={onOpenCloud}>
              <Cloud />
              云端设备审批与标签
            </Button>
          ) : null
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
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={onConnect}
                >
                  <Power />
                  连接组网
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

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pr-7 pl-8"
              placeholder="搜索主机名、MagicDNS、组网 IP、用户或标签…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQ("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortMode)}>
            <SelectTrigger size="default" className="w-34">
              <SelectValue placeholder="排序方式" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="online">在线优先</SelectItem>
              <SelectItem value="name">按名称排序</SelectItem>
              <SelectItem value="traffic">按累计流量</SelectItem>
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
              ? [{ value: "peer-relay" as const, label: "节点中继", count: counts.peerRelay }]
              : []),
            { value: "offline", label: "离线", count: counts.offline },
            { value: "tagged", label: "有标签", count: counts.tagged },
          ]}
        />
      </div>

      <div
        className={cn(
          "space-y-2 transition-opacity",
          (q !== deferredQ || filterPending) && "opacity-70",
        )}
      >
        {visibleSlice.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 py-10 text-xs text-muted-foreground">
            <span>没有匹配当前筛选条件的设备</span>
            {filter !== "all" || q ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  setQ("");
                  applyFilter("all");
                }}
              >
                重置筛选条件
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            {visibleSlice.map((p, idx) => {
              const rowKey = p.id || p.dnsName || `${p.hostname}-${idx}`;
              return (
                <DeviceCardRow
                  key={rowKey}
                  peer={p}
                  busy={busy}
                  expanded={openKey === rowKey}
                  onToggleExpand={() =>
                    setOpenKey((cur) => (cur === rowKey ? null : rowKey))
                  }
                  onUseExit={onUseExit}
                />
              );
            })}

            {filteredList.length > visibleCount ? (
              <div className="flex justify-center pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setVisibleCount((c) => c + PAGE_BATCH)}
                >
                  继续加载（剩余 {filteredList.length - visibleCount} 台）
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </PageContainer>
  );
}
