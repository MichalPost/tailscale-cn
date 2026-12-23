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

  reset(): TelemetrySnapshot {
    this.prev = null;
    this.samples = [];
    return {
      rxBps: 0,
      txBps: 0,
      totalRxBytes: 0,
      totalTxBytes: 0,
      peerRates: {},
      samples: [],
    };
  }

  ingest(status: StatusView | null, nowMs = Date.now()): TelemetrySnapshot {
    if (!status) {
      return this.reset();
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
    const peerRates: Record<string, { rxBps: number; txBps: number }> = {};

    if (this.prev && nowMs > this.prev.ts + 300) {
      const dtSec = (nowMs - this.prev.ts) / 1000;
      // 若服务重启或切换账号导致计数器回退，本轮速率平滑归零而非出现负尖峰
      if (totalRx >= this.prev.totalRx && totalTx >= this.prev.totalTx) {
        rxBps = (totalRx - this.prev.totalRx) / dtSec;
        txBps = (totalTx - this.prev.totalTx) / dtSec;
      }

      for (const [id, cur] of peerMap) {
        const old = this.prev.peers.get(id);
        if (old && cur.rx >= old.rx && cur.tx >= old.tx) {
          peerRates[id] = {
            rxBps: (cur.rx - old.rx) / dtSec,
            txBps: (cur.tx - old.tx) / dtSec,
          };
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

    return {
      rxBps,
      txBps,
      totalRxBytes: totalRx,
      totalTxBytes: totalTx,
      peerRates,
      samples: this.samples,
    };
  }
}
