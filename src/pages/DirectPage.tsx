import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Network, RefreshCcw, Zap } from "lucide-react";
import { toast } from "sonner";
import { HealthAlertBanner } from "@/components/console/HealthAlertBanner";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { PageId } from "@/lib/pages";
import {
  primaryPeerIp,
  tsApi,
  type DirectUpgradeResultView,
  type NetcheckReportView,
  type PeerView,
  type StatusView,
} from "@/lib/tailscale";
import { DirectBentoStrip } from "@/pages/direct/DirectBentoStrip";
import { DirectPeerPathList } from "@/pages/direct/DirectPeerPathList";
import { SymmetricNatEscapeCard } from "@/pages/direct/SymmetricNatEscapeCard";

export function DirectPage({
  status,
  busy,
  derpNames = {},
  onInspectPeer,
  onRefresh,
  onStringPref,
  onNavigate,
}: {
  status: StatusView | null;
  busy: boolean;
  derpNames?: Record<string, string>;
  onInspectPeer: (peer: PeerView) => void;
  onRefresh: () => void | Promise<unknown>;
  onStringPref: (flag: string, value: string) => void;
  onNavigate: (page: PageId) => void;
}) {
  const [netcheck, setNetcheck] = useState<NetcheckReportView | null>(null);
  const [netcheckBusy, setNetcheckBusy] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [rebindBusy, setRebindBusy] = useState(false);
  const [punchingKey, setPunchingKey] = useState<string | null>(null);
  const [resultsByPeer, setResultsByPeer] = useState<
    Record<string, DirectUpgradeResultView>
  >({});
  const escapeRef = useRef<HTMLDivElement | null>(null);
  const autoChecked = useRef(false);

  const runNetcheck = useCallback(async (silent = false) => {
    setNetcheckBusy(true);
    try {
      const rep = await tsApi.netcheckStructured();
      setNetcheck(rep);
      if (!silent) {
        toast.success(
          `NAT 体检完成：${rep.natKindLabel}${rep.preferredDerpName ? ` · 首选 ${rep.preferredDerpName}` : ""}`,
        );
      }
    } catch (e) {
      if (!silent) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setNetcheckBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!autoChecked.current && status?.backendState === "Running") {
      autoChecked.current = true;
      void runNetcheck(true);
    }
  }, [runNetcheck, status?.backendState]);

  const handlePunchPeer = useCallback(
    async (peer: PeerView) => {
      const ip = primaryPeerIp(peer);
      const target = ip || peer.dnsName || peer.hostname;
      if (!target) return;
      const key = peer.id || ip || peer.hostname;
      setPunchingKey(key);
      try {
        const res = await tsApi.upgradePeerDirect(target);
        setResultsByPeer((prev) => ({
          ...prev,
          [key]: res,
          ...(ip ? { [ip]: res } : {}),
        }));
        if (res.upgradedToDirect) {
          toast.success(
            `${peer.hostname || target} 已建立直连${res.bestLatencyMs != null ? ` (${res.bestLatencyMs.toFixed(1)} ms)` : ""}`,
          );
        } else {
          toast.message(res.diagnosis);
        }
        await onRefresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        setPunchingKey(null);
      }
    },
    [onRefresh],
  );

  const handleBatchPunch = useCallback(async () => {
    setBatchBusy(true);
    try {
      const rep = await tsApi.batchUpgradeDirect();
      const nextMap: Record<string, DirectUpgradeResultView> = {};
      for (const item of rep.results) {
        if (item.peerId) nextMap[item.peerId] = item;
        if (item.target) nextMap[item.target] = item;
        if (item.hostname) nextMap[item.hostname] = item;
      }
      setResultsByPeer((prev) => ({ ...prev, ...nextMap }));
      if (rep.totalAttempted === 0) {
        toast.success("当前所有在线节点均已处于直连状态，无需打洞升级");
      } else {
        toast.success(
          `并发打洞完成：共检测 ${rep.totalAttempted} 台，成功升级直连 ${rep.upgradedCount} 台${rep.stillDerpCount > 0 ? `，${rep.stillDerpCount} 台受限于 NAT 仍走中继` : ""}`,
        );
      }
      await onRefresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBatchBusy(false);
    }
  }, [onRefresh]);

  const handleRebind = useCallback(async () => {
    setRebindBusy(true);
    try {
      const msg = await tsApi.rebindAndPunch();
      toast.success(msg);
      await Promise.all([runNetcheck(true), Promise.resolve(onRefresh())]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRebindBusy(false);
    }
  }, [onRefresh, runNetcheck]);

  const blockedCount = Object.values(resultsByPeer).filter(
    (r) => !r.upgradedToDirect && r.afterPath !== "peer-relay",
  ).length;

  return (
    <PageContainer wide>
      <PageHeader
        title="直连攻坚"
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {netcheck ? (
              <Badge
                variant={
                  netcheck.natKind === "hard-symmetric" ||
                  netcheck.natKind === "udp-blocked"
                    ? "warning"
                    : "success"
                }
              >
                {netcheck.natKindLabel}
              </Badge>
            ) : null}
            <Badge variant="info">Disco 主动打洞引擎</Badge>
          </div>
        }
        description="一站式检测全网节点直连与 DERP 中继状态、识别本机对称型 Hard NAT 与双栈穿透能力，并支持单点或全网并发 Disco 打洞切换直连。"
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => onNavigate("topology")}
          >
            <Network />
            拓扑雷达视图
          </Button>
        }
      />

      <HealthAlertBanner warnings={status?.health} onNavigate={onNavigate} />

      <DirectBentoStrip
        status={status}
        netcheck={netcheck}
        derpNames={derpNames}
        netcheckLoading={netcheckBusy}
      />

      {/* 三键核心攻坚操作栏 */}
      <Card size="sm" elevated>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              loading={batchBusy}
              disabled={!status || status.backendState !== "Running"}
              onClick={() => void handleBatchPunch()}
            >
              {!batchBusy ? <Zap /> : null}
              一键全网打洞切直连
            </Button>

            <Button
              size="sm"
              variant="outline"
              loading={netcheckBusy}
              disabled={!status}
              onClick={() => void runNetcheck(false)}
            >
              {!netcheckBusy ? <Activity /> : null}
              深度 NAT 与双栈打洞体检
            </Button>

            <Button
              size="sm"
              variant="outline"
              loading={rebindBusy}
              disabled={!status || status.backendState !== "Running"}
              onClick={() => void handleRebind()}
            >
              {!rebindBusy ? <RefreshCcw /> : null}
              重置 UDP 端口重绑
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            笔记本休眠唤醒或切换 Wi-Fi / 手机热点后卡在 DERP 中继时，点击「重置 UDP 端口重绑」即可无感恢复直连
          </p>
        </CardContent>
      </Card>

      <DirectPeerPathList
        peers={status?.peers || []}
        derpNames={derpNames}
        resultsByPeer={resultsByPeer}
        punchingKey={punchingKey}
        batchBusy={batchBusy}
        onPunchPeer={handlePunchPeer}
        onInspectPeer={onInspectPeer}
        onJumpToEscape={() =>
          escapeRef.current?.scrollIntoView({ behavior: "smooth" })
        }
      />

      {/* 亚太与全球 DERP 中继最低延迟速览 */}
      {netcheck && netcheck.derpLatencies.length > 0 ? (
        <Card size="sm">
          <CardContent className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">
                最近 DERP 中继区域实测延迟（Top 8）
              </span>
              <span className="text-muted-foreground">
                直连打洞期间仅需经由最近枢纽传递几十字节加密握手信令
              </span>
            </div>
            <div className="grid gap-2 @sm/page:grid-cols-2 @2xl/page:grid-cols-4">
              {netcheck.derpLatencies.slice(0, 8).map((reg) => {
                const fast = reg.latencyMs <= 45;
                const mid = reg.latencyMs <= 100;
                return (
                  <div
                    key={reg.regionId}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-xs"
                  >
                    <span className="min-w-0 truncate font-medium text-foreground">
                      {reg.regionName}
                    </span>
                    <Badge
                      variant={fast ? "success" : mid ? "info" : "warning"}
                      className="font-mono tabular-nums"
                    >
                      {reg.latencyMs.toFixed(1)} ms
                    </Badge>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div ref={escapeRef}>
        <SymmetricNatEscapeCard
          status={status}
          netcheck={netcheck}
          busy={busy}
          blockedCount={blockedCount}
          onStringPref={onStringPref}
          onNavigateTools={() => onNavigate("tools")}
        />
      </div>
    </PageContainer>
  );
}
