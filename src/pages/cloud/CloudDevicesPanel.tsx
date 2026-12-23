import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { SegmentedControl } from "@/components/console/SegmentedControl";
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
import { cloudApi, type ApiDevice, type CloudCreds } from "@/lib/cloudApi";

type CloudDevFilter = "all" | "pending" | "routes";

export function CloudDevicesPanel({ creds }: { creds: CloudCreds }) {
  const [devices, setDevices] = useState<ApiDevice[]>([]);
  const [loading, setLoading] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<CloudDevFilter>("all");

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [ipDraft, setIpDraft] = useState("");
  const [tagsDraft, setTagsDraft] = useState("");
  const [routesDraft, setRoutesDraft] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setDevices(await cloudApi.listDevices(creds));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [creds]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingDevices = useMemo(
    () => devices.filter((d) => !d.authorized),
    [devices],
  );
  const pendingRouteDevices = useMemo(
    () =>
      devices.filter((d) =>
        d.advertisedRoutes.some((r) => !d.enabledRoutes.includes(r)),
      ),
    [devices],
  );

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (filter === "pending" && d.authorized) return false;
      if (
        filter === "routes" &&
        !d.advertisedRoutes.some((r) => !d.enabledRoutes.includes(r))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.hostname.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.user.toLowerCase().includes(q) ||
        d.addresses.some((ip) => ip.toLowerCase().includes(q)) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [deferredQuery, devices, filter]);

  const toggleExpand = (d: ApiDevice) => {
    if (expandedId === d.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(d.id);
    setNameDraft(d.name.split(".")[0] || d.hostname);
    setIpDraft(d.addresses.find((a) => a.includes(".")) || "");
    setTagsDraft(d.tags.join(", "));
    setRoutesDraft(
      Array.from(new Set([...d.enabledRoutes, ...d.advertisedRoutes])).join(", "),
    );
  };

  const runDevOp = async (id: string, okMsg: string, fn: () => Promise<unknown>) => {
    setActingId(id);
    try {
      await fn();
      toast.success(okMsg);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setActingId(null);
    }
  };

  const handleBatchApproveDevices = async () => {
    if (!pendingDevices.length) return;
    setBatchBusy(true);
    try {
      await Promise.all(
        pendingDevices.map((d) => cloudApi.authorizeDevice(creds, d.id, true)),
      );
      toast.success(`已批量批准 ${pendingDevices.length} 台待审设备入网`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchApproveRoutes = async () => {
    if (!pendingRouteDevices.length) return;
    setBatchBusy(true);
    try {
      await Promise.all(
        pendingRouteDevices.map((d) =>
          cloudApi.setDeviceRoutes(
            creds,
            d.id,
            Array.from(new Set([...d.enabledRoutes, ...d.advertisedRoutes])),
          ),
        ),
      );
      toast.success(`已批量批复 ${pendingRouteDevices.length} 台节点的待审路由`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>全网注册设备与子网路由治理</CardTitle>
            <CardDescription>
              支持一键批量准入新设备、可视化对比「已生效 vs 待批准」宣告路由、固定 IPv4 分配与标签治理。
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {pendingDevices.length > 0 ? (
              <Button size="xs" loading={batchBusy} onClick={() => void handleBatchApproveDevices()}>
                <CheckCheck />
                批量批准 {pendingDevices.length} 台设备
              </Button>
            ) : null}
            {pendingRouteDevices.length > 0 ? (
              <Button size="xs" variant="secondary" loading={batchBusy} onClick={() => void handleBatchApproveRoutes()}>
                <CheckCheck />
                批量批复 {pendingRouteDevices.length} 台待审路由
              </Button>
            ) : null}
            <Button size="sm" variant="outline" loading={loading} onClick={() => void load()}>
              <RefreshCw />
              同步设备
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8 text-xs"
              placeholder="按主机名、归属成员、100.x IP 或标签搜索…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <SegmentedControl
            ariaLabel="云端设备筛选"
            value={filter}
            options={[
              { value: "all", label: "全部设备", count: devices.length },
              { value: "pending", label: "待授权", count: pendingDevices.length },
              { value: "routes", label: "待批路由", count: pendingRouteDevices.length },
            ]}
            onChange={setFilter}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
            没有匹配的云端设备记录。
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((d) => {
              const expanded = expandedId === d.id;
              const unapprovedRoutes = d.advertisedRoutes.filter(
                (r) => !d.enabledRoutes.includes(r),
              );
              const busyRow = actingId === d.id || batchBusy;

              return (
                <div key={d.id} className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 basis-64 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={
                            d.connectedToControl
                              ? "size-2 rounded-full bg-success"
                              : "size-2 rounded-full bg-muted-foreground/45"
                          }
                        />
                        <span className="truncate text-xs font-semibold text-foreground">
                          {d.hostname || d.name}
                        </span>
                        {!d.authorized ? <Badge variant="warning">待审批接入</Badge> : null}
                        {d.keyExpiryDisabled ? <Badge variant="info">永不过期</Badge> : null}
                        {d.enabledRoutes.map((r) => (
                          <Badge key={`en-${r}`} variant="success" className="font-mono">
                            已批 {r}
                          </Badge>
                        ))}
                        {unapprovedRoutes.map((r) => (
                          <Badge key={`pend-${r}`} variant="warning" className="font-mono">
                            待批 {r}
                          </Badge>
                        ))}
                        {d.tags.map((t) => (
                          <Badge key={t} variant="neutral" className="font-mono">
                            {t}
                          </Badge>
                        ))}
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                        {d.addresses[0] || "—"} · {d.os} · {d.user || "标签托管"} · v{d.clientVersion || "?"}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!d.authorized ? (
                        <Button
                          size="xs"
                          loading={busyRow}
                          onClick={() =>
                            void runDevOp(d.id, "已批准设备入网", () =>
                              cloudApi.authorizeDevice(creds, d.id, true),
                            )
                          }
                        >
                          <ShieldCheck />
                          批准入网
                        </Button>
                      ) : null}

                      {unapprovedRoutes.length > 0 ? (
                        <Button
                          size="xs"
                          variant="secondary"
                          loading={busyRow}
                          onClick={() =>
                            void runDevOp(
                              d.id,
                              `已批准 ${d.advertisedRoutes.length} 条宣告路由`,
                              () =>
                                cloudApi.setDeviceRoutes(
                                  creds,
                                  d.id,
                                  Array.from(new Set([...d.enabledRoutes, ...d.advertisedRoutes])),
                                ),
                            )
                          }
                        >
                          <Check />
                          批准路由
                        </Button>
                      ) : null}

                      <Button size="xs" variant="outline" onClick={() => toggleExpand(d)}>
                        {expanded ? <ChevronUp /> : <ChevronDown />}
                        管理
                      </Button>

                      <InlineConfirmButton
                        size="xs"
                        variant="ghost"
                        icon={<Trash2 />}
                        label="移除"
                        confirmLabel="确认移除设备"
                        disabled={busyRow}
                        onConfirm={() =>
                          runDevOp(d.id, "已从组网移除该设备", () =>
                            cloudApi.deleteDevice(creds, d.id),
                          )
                        }
                      />
                    </div>
                  </div>

                  {expanded ? (
                    <div className="mt-3 space-y-3 border-t border-border/70 pt-3">
                      <div className="grid gap-3 @md/page:grid-cols-2">
                        <div className="space-y-1">
                          <Label className="text-xs">云端设备名</Label>
                          <div className="flex gap-1.5">
                            <Input
                              className="h-7 font-mono text-xs"
                              value={nameDraft}
                              onChange={(e) => setNameDraft(e.target.value)}
                            />
                            <Button
                              size="xs"
                              disabled={busyRow || !nameDraft.trim()}
                              onClick={() =>
                                void runDevOp(d.id, "已更新云端设备名", () =>
                                  cloudApi.setDeviceName(creds, d.id, nameDraft.trim()),
                                )
                              }
                            >
                              保存
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">指定组网 IPv4 (100.x)</Label>
                          <div className="flex gap-1.5">
                            <Input
                              className="h-7 font-mono text-xs"
                              value={ipDraft}
                              onChange={(e) => setIpDraft(e.target.value)}
                            />
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={busyRow || !ipDraft.trim()}
                              onClick={() =>
                                void runDevOp(d.id, "已更新组网 IPv4", () =>
                                  cloudApi.setDeviceIp(creds, d.id, ipDraft.trim()),
                                )
                              }
                            >
                              分配 IP
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">ACL 标签（逗号分隔）</Label>
                          <div className="flex gap-1.5">
                            <Input
                              className="h-7 font-mono text-xs"
                              placeholder="tag:server, tag:prod"
                              value={tagsDraft}
                              onChange={(e) => setTagsDraft(e.target.value)}
                            />
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={busyRow}
                              onClick={() => {
                                const list = tagsDraft
                                  .split(",")
                                  .map((x) => x.trim())
                                  .filter(Boolean)
                                  .map((x) => (x.startsWith("tag:") ? x : `tag:${x}`));
                                void runDevOp(d.id, "已更新设备标签", () =>
                                  cloudApi.setDeviceTags(creds, d.id, list),
                                );
                              }}
                            >
                              应用标签
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">
                            放行子网路由（已宣告：{d.advertisedRoutes.join(", ") || "无"}）
                          </Label>
                          <div className="flex gap-1.5">
                            <Input
                              className="h-7 font-mono text-xs"
                              placeholder="192.168.1.0/24, 0.0.0.0/0"
                              value={routesDraft}
                              onChange={(e) => setRoutesDraft(e.target.value)}
                            />
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={busyRow}
                              onClick={() => {
                                const list = routesDraft
                                  .split(",")
                                  .map((x) => x.trim())
                                  .filter(Boolean);
                                void runDevOp(d.id, "已更新已启用路由列表", () =>
                                  cloudApi.setDeviceRoutes(creds, d.id, list),
                                );
                              }}
                            >
                              保存路由
                            </Button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busyRow}
                          onClick={() =>
                            void runDevOp(
                              d.id,
                              d.keyExpiryDisabled ? "已恢复密钥定期过期策略" : "已设为密钥永不过期",
                              () =>
                                cloudApi.setDeviceKeyExpiry(creds, d.id, !d.keyExpiryDisabled),
                            )
                          }
                        >
                          <KeyRound />
                          {d.keyExpiryDisabled ? "恢复密钥定期过期" : "设为密钥永不过期"}
                        </Button>

                        <InlineConfirmButton
                          size="xs"
                          variant="outline"
                          label="立即使节点密钥失效"
                          confirmLabel="确认强制重新登录"
                          disabled={busyRow}
                          onConfirm={() =>
                            runDevOp(d.id, "已使该设备密钥立即过期", () =>
                              cloudApi.expireDevice(creds, d.id),
                            )
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
