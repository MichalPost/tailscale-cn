import type { PathKind, PingResultView } from "@/lib/tailscaleTypes";

export type NatKind = "easy" | "hard-symmetric" | "ipv6-direct" | "udp-blocked" | string;

export interface DerpRegionLatencyView {
  regionId: number;
  regionCode: string;
  regionName: string;
  latencyMs: number;
  preferred: boolean;
}

export interface NetcheckReportView {
  udp: boolean;
  ipv4: boolean;
  ipv6: boolean;
  ipv4CanSend: boolean;
  ipv6CanSend: boolean;
  mappingVariesByDestIp: boolean | null;
  upnp: boolean | null;
  pmp: boolean | null;
  pcp: boolean | null;
  captivePortal: boolean | null;
  preferredDerpId: number;
  preferredDerpCode: string;
  preferredDerpName: string;
  preferredDerpLatencyMs: number | null;
  globalV4: string;
  globalV6: string;
  derpLatencies: DerpRegionLatencyView[];
  natKind: NatKind;
  natKindLabel: string;
  directBlockers: string[];
  source: string;
}

export interface DirectUpgradeResultView {
  peerId: string;
  hostname: string;
  target: string;
  beforePath: PathKind | string;
  beforeRelay: string;
  afterPath: PathKind | string;
  upgradedToDirect: boolean;
  beforeLatencyMs: number | null;
  bestLatencyMs: number | null;
  speedupRatio: number | null;
  endpoint: string;
  relay: string;
  probes: PingResultView[];
  diagnosis: string;
}

export interface BatchDirectUpgradeReportView {
  totalAttempted: number;
  upgradedCount: number;
  peerRelayCount: number;
  stillDerpCount: number;
  results: DirectUpgradeResultView[];
}
