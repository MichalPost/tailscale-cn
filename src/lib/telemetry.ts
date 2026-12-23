import { formatBytes, type StatusView } from "@/lib/tailscaleTypes";

export { formatBytes };

export interface TelemetrySample {
  ts: number;
  rxBps: number;
  txBps: number;
}

export interface TelemetrySnapshot {
  rxBps: number;
  txBps: number;
  totalRxBytes: number;
  totalTxBytes: number;
  peerRates: Record<string, { rxBps: number; txBps: number }>;
  samples: TelemetrySample[];
}

interface CounterRecord {
  ts: number;
  totalRx: number;
  totalTx: number;
  peers: Map<string, { rx: number; tx: number }>;
}

const MAX_SAMPLES = 28;
const EMPTY_PEER_RATES: Record<string, { rxBps: number; txBps: number }> = {};

export function formatRateBps(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 16) {
    return "0 B/s";
  }
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  let idx = 0;
  let val = bytesPerSec;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

export class TelemetryRollingBuffer {
  private prev: CounterRecord | null = null;
  private samples: TelemetrySample[] = [];
  private lastSnapshot: TelemetrySnapshot = {
    rxBps: 0,
    txBps: 0,
    totalRxBytes: 0,
    totalTxBytes: 0,
    peerRates: EMPTY_PEER_RATES,
    samples: [],
  };

  reset(): TelemetrySnapshot {
    this.prev = null;
    this.samples = [];
    this.lastSnapshot = {
      rxBps: 0,
      txBps: 0,
      totalRxBytes: 0,
      totalTxBytes: 0,
      peerRates: EMPTY_PEER_RATES,
      samples: [],
    };
    return this.lastSnapshot;
  }

  ingest(status: StatusView | null, nowMs = Date.now()): TelemetrySnapshot {
    if (!status) {
      return this.reset();
    }

    // 防抖保护：小于 300ms 的密集触发直接复用上一帧快照，杜绝追加虚假 0 B/s 样本拉低曲线
    if (this.prev && nowMs <= this.prev.ts + 300) {
      return this.lastSnapshot;
    }

    let totalRx = 0;
    let totalTx = 0;
    const peerMap = new Map<string, { rx: number; tx: number }>();

    for (const p of status.peers) {
      const rx = Number.isFinite(p.rxBytes) ? p.rxBytes : 0;
      const tx = Number.isFinite(p.txBytes) ? p.txBytes : 0;
      totalRx += rx;
      totalTx += tx;
      if (p.id) {
        peerMap.set(p.id, { rx, tx });
      }
    }

    let rxBps = 0;
    let txBps = 0;
    let activePeerRates: Record<string, { rxBps: number; txBps: number }> | null = null;

    if (this.prev) {
      const dtSec = (nowMs - this.prev.ts) / 1000;
      for (const [id, cur] of peerMap) {
        const old = this.prev.peers.get(id);
        if (old && cur.rx >= old.rx && cur.tx >= old.tx) {
          const pRx = (cur.rx - old.rx) / dtSec;
          const pTx = (cur.tx - old.tx) / dtSec;
          rxBps += pRx;
          txBps += pTx;
          // 仅记录有效传输速率 (> 16 B/s) 的活跃对端，令 98% 空闲 DeviceCardRow 的 rate=undefined 保持 React.memo 零重绘
          if (pRx > 16 || pTx > 16) {
            if (!activePeerRates) activePeerRates = {};
            activePeerRates[id] = { rxBps: pRx, txBps: pTx };
          }
        }
      }
    }

    this.prev = {
      ts: nowMs,
      totalRx,
      totalTx,
      peers: peerMap,
    };

    const nextSample: TelemetrySample = { ts: nowMs, rxBps, txBps };
    this.samples = [...this.samples.slice(-(MAX_SAMPLES - 1)), nextSample];

    this.lastSnapshot = {
      rxBps,
      txBps,
      totalRxBytes: totalRx,
      totalTxBytes: totalTx,
      peerRates: activePeerRates ?? EMPTY_PEER_RATES,
      samples: this.samples,
    };
    return this.lastSnapshot;
  }
}
