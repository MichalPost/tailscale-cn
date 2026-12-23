import { useEffect, useState } from "react";
import { ArrowUpRight, Zap } from "lucide-react";
import { toast } from "sonner";
import { PathBadge } from "@/components/console/PathBadge";
import { DirectTransitionChip } from "@/components/direct/DirectTransitionChip";
import { Button } from "@/components/ui/button";
import {
  primaryPeerIp,
  tsApi,
  type DirectUpgradeResultView,
  type PeerView,
} from "@/lib/tailscale";

export function PeerDirectUpgradeRow({
  peer,
  onUpgraded,
  onNavigateDirect,
}: {
  peer: PeerView;
  onUpgraded?: () => void;
  onNavigateDirect?: () => void;
}) {
  const [punching, setPunching] = useState(false);
  const [result, setResult] = useState<DirectUpgradeResultView | null>(null);

  useEffect(() => {
    setResult(null);
  }, [peer.id]);

  if (peer.pathKind === "self" || !peer.online) return null;

  const target = primaryPeerIp(peer) || peer.dnsName || peer.hostname;
  const needsUpgrade = peer.pathKind === "derp" || peer.pathKind === "idle";

  const handlePunch = async () => {
    if (!target) return;
    setPunching(true);
    try {
      const res = await tsApi.upgradePeerDirect(target);
      setResult(res);
      if (res.upgradedToDirect) {
        toast.success(
          `${peer.hostname || target} 已切换为直连${res.bestLatencyMs != null ? ` (${res.bestLatencyMs.toFixed(1)} ms)` : ""}`,
        );
      } else {
        toast.message(res.diagnosis);
      }
      onUpgraded?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPunching(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-xs font-medium text-foreground">当前链路：</span>
          <PathBadge kind={peer.pathKind} />
          {peer.curAddr ? (
            <span className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
              {peer.curAddr}
            </span>
          ) : null}
        </div>
        <Button
          size="xs"
          variant={needsUpgrade ? "default" : "outline"}
          loading={punching}
          disabled={!target}
          onClick={() => void handlePunch()}
        >
          {!punching ? <Zap /> : null}
          {peer.pathKind === "direct" ? "重验直连" : "打洞切换直连"}
        </Button>
      </div>

      {result ? (
        <div className="space-y-1.5">
          <DirectTransitionChip result={result} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <span className="min-w-0 flex-1 break-words">{result.diagnosis}</span>
            {!result.upgradedToDirect && onNavigateDirect ? (
              <Button
                size="xs"
                variant="ghost"
                className="text-primary"
                onClick={onNavigateDirect}
              >
                双端对称 NAT 方案
                <ArrowUpRight />
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
