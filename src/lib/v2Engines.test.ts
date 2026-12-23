import { describe, expect, it } from "bun:test";
import type { AclPolicy } from "@/lib/aclPolicy";
import { simulatePolicyAccess } from "@/lib/aclSimulator";
import { ZERO_TRUST_ACL_TEMPLATES } from "@/lib/aclTemplates";
import { applyPolicyDiffLossless } from "@/lib/hujsonPreserve";
import {
  structuralStatusSignature,
  type StatusView,
} from "@/lib/tailscaleTypes";
import { TelemetryRollingBuffer, formatRateBps } from "@/lib/telemetry";
import { computeTrayBadgeMode } from "@/lib/trayIconBadge";
import { buildTopologyGraph } from "@/lib/topologyLayout";
import { mergeNameservers, mergeSplitDns } from "@/pages/cloud/dnsPresets";

function mockStatus(rx: number, tx: number): StatusView {
  return {
    backendState: "Running",
    version: "1.106.7",
    selfHost: "workstation",
    selfDns: "workstation.tail.ts.net",
    selfIps: ["100.64.0.1"],
    selfRelay: "hkg",
    magicDnsSuffix: "tail.ts.net",
    peers: [
      {
        id: "p1",
        hostname: "nas-上海主机",
        dnsName: "nas.tail.ts.net",
        online: true,
        active: true,
        os: "linux",
        ips: ["100.64.0.2"],
        relay: "hkg",
        curAddr: "192.168.1.20:41641",
        peerRelay: "",
        pathKind: "direct",
        rxBytes: rx,
        txBytes: tx,
        exitNode: false,
        exitNodeOption: false,
        userName: "alice@example.com",
        tags: ["tag:server"],
        keyExpiry: "",
        expired: false,
        lastSeen: "",
        isPostQuantum: true,
      },
      {
        id: "p2",
        hostname: "vps-tok",
        dnsName: "vps-tok.tail.ts.net",
        online: true,
        active: true,
        os: "linux",
        ips: ["100.64.0.3"],
        relay: "tok",
        curAddr: "",
        peerRelay: "",
        pathKind: "derp",
        rxBytes: 1024,
        txBytes: 2048,
        exitNode: true,
        exitNodeOption: true,
        userName: "",
        tags: ["tag:exit"],
        keyExpiry: "",
        expired: false,
        lastSeen: "",
        isPostQuantum: false,
      },
    ],
    prefs: {
      wantRunning: true,
      corpDns: true,
      routeAll: true,
      runSsh: false,
      shieldsUp: false,
      exitNodeId: "",
      exitNodeIp: "",
      exitNodeAllowLanAccess: true,
      advertiseRoutes: [],
      advertiseExitNode: false,
      advertiseConnector: false,
      relayServerPort: "",
      webclient: false,
      loggedOut: false,
      hostname: "workstation",
      controlUrl: "",
      autoUpdateCheck: false,
      autoUpdateApply: false,
      unattended: false,
      nickname: "",
    },
    account: {
      loginName: "alice@example.com",
      displayName: "Alice",
      profilePicUrl: "",
    },
    pathSummary: {
      online: 3,
      direct: 1,
      derp: 1,
      peerRelay: 0,
      idle: 0,
      offline: 0,
    },
    source: "localapi",
    adminUrl: "https://login.tailscale.com/admin/machines",
    authUrl: "",
    selfTags: [],
    selfKeyExpiry: "",
    selfExpired: false,
  };
}

describe("TailCN v3.0 core telemetry, zero-overlap topology, direct signature & governance engines", () => {
  it("computes rolling rx/tx bandwidth deltas, omits idle peerRates, and skips <300ms zero-spikes", () => {
    const buf = new TelemetryRollingBuffer();
    const s1 = buf.ingest(mockStatus(10_000, 20_000), 1_000);
    expect(s1.rxBps).toBe(0);

    const s2 = buf.ingest(mockStatus(50_000, 100_000), 5_000);
    expect(s2.rxBps).toBe(10_000);
    expect(s2.txBps).toBe(20_000);
    expect(s2.peerRates.p1?.rxBps).toBe(10_000);
    // p2 had 0 byte delta -> omitted from peerRates to preserve React.memo on idle rows!
    expect(s2.peerRates.p2).toBeUndefined();
    expect(formatRateBps(s2.rxBps)).toBe("9.8 KB/s");

    // <300ms debounce returns identical snapshot without pushing a 0 B/s spike
    const sDebounce = buf.ingest(mockStatus(50_000, 100_000), 5_120);
    expect(sDebounce).toBe(s2);

    // Daemon restart counter reset -> smooth 0 without negative spikes
    const s3 = buf.ingest(mockStatus(1_000, 1_000), 9_000);
    expect(s3.rxBps).toBe(0);
    expect(s3.txBps).toBe(0);
  });

  it("keeps structuralStatusSignature invariant under pure rxBytes/txBytes keepalive traffic", () => {
    const a = mockStatus(1_024, 2_048);
    const b = mockStatus(98_304, 204_800);
    expect(structuralStatusSignature(a)).toBe(structuralStatusSignature(b));

    b.peers[1].pathKind = "direct";
    b.peers[1].curAddr = "203.0.113.9:41641";
    expect(structuralStatusSignature(a)).not.toBe(structuralStatusSignature(b));
  });

  it("builds staggered zero-overlap radial topology nodes across dense 16-peer meshes", () => {
    const dense = mockStatus(1000, 1000);
    for (let i = 0; i < 14; i += 1) {
      dense.peers.push({
        ...dense.peers[0],
        id: `dense-${i}`,
        hostname: `办公节点-${i + 1}`,
        ips: [`100.64.1.${i + 1}`],
        pathKind: "direct",
      });
    }
    const graph = buildTopologyGraph(
      dense,
      { tok: "日本东京", hkg: "中国香港" },
      false,
    );
    expect(graph.pqCount).toBe(15);
    expect(graph.derpRegionsCount).toBe(1);
    // Verify staggered rings (ring 1 and ring 2 both populated)
    expect(graph.nodes.some((n) => n.ring === 1)).toBe(true);
    expect(graph.nodes.some((n) => n.ring === 2)).toBe(true);
    // Verify every label pill stays strictly inside SVG viewport bounds
    for (const n of graph.nodes) {
      const lx = n.x + n.labelDx;
      const ly = n.y + n.labelDy;
      expect(lx - n.pillWidth / 2).toBeGreaterThanOrEqual(8);
      expect(lx + n.pillWidth / 2).toBeLessThanOrEqual(graph.width - 8);
      expect(ly).toBeGreaterThanOrEqual(14);
      expect(ly).toBeLessThanOrEqual(graph.height - 14);
    }
  });

  it("merges China Mainland DNS & Split-DNS presets non-destructively and preserves HuJSON comments", () => {
    expect(mergeNameservers("1.1.1.1", ["223.5.5.5", "1.1.1.1"])).toBe(
      "1.1.1.1, 223.5.5.5",
    );
    const { next } = mergeSplitDns(
      { "corp.local": ["10.0.0.1"] },
      { "corp.local": ["10.0.0.53"], lan: ["192.168.1.1"] },
    );
    expect(next["corp.local"]).toEqual(["10.0.0.1", "10.0.0.53"]);
    expect(next.lan).toEqual(["192.168.1.1"]);

    const rawHujson = `{\n  // 核心生产注释：切勿删除\n  "grants": []\n}`;
    const basePolicy: AclPolicy = { grants: [] };
    const taildriveTpl = ZERO_TRUST_ACL_TEMPLATES.find(
      (t) => t.id === "taildrive-enable",
    )!;
    const patched = applyPolicyDiffLossless(
      rawHujson,
      basePolicy,
      taildriveTpl.apply(basePolicy),
    );
    expect(patched.includes("// 核心生产注释：切勿删除")).toBe(true);
    expect(patched.includes("drive:access")).toBe(true);
    expect(patched.includes("drive:share")).toBe(true);
  });

  it("simulates zero-trust grants and group membership accurately offline", () => {
    const policy: AclPolicy = {
      groups: {
        "group:ops": ["alice@example.com"],
      },
      hosts: {
        "prod-db": "100.64.0.99",
      },
      grants: [
        {
          src: ["group:ops"],
          dst: ["tag:server", "prod-db"],
          ip: ["tcp:22", "tcp:5432-5435"],
        },
      ],
    };

    const okSsh = simulatePolicyAccess(policy, {
      src: "alice@example.com",
      dst: "tag:server",
      proto: "tcp",
      port: 22,
    });
    expect(okSsh.allowed).toBe(true);
    expect(okSsh.matchedSource).toBe("grants");

    const denied = simulatePolicyAccess(policy, {
      src: "bob@example.com",
      dst: "tag:server",
      proto: "tcp",
      port: 3389,
    });
    expect(denied.allowed).toBe(false);
  });

  it("classifies dynamic tray icon badge modes accurately across direct, relay, pending, and offline states", () => {
    expect(computeTrayBadgeMode(null)).toBe("offline");
    const s = mockStatus(100, 200);
    // mockStatus has derp: 1 -> relay mode
    expect(computeTrayBadgeMode(s)).toBe("relay");
    s.pathSummary.derp = 0;
    expect(computeTrayBadgeMode(s)).toBe("direct");
    s.backendState = "NeedsLogin";
    expect(computeTrayBadgeMode(s)).toBe("pending");
    s.backendState = "Stopped";
    expect(computeTrayBadgeMode(s)).toBe("offline");
  });
});
