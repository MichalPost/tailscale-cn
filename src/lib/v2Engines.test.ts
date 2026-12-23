import { describe, expect, it } from "bun:test";
import type { AclPolicy } from "@/lib/aclPolicy";
import { simulatePolicyAccess } from "@/lib/aclSimulator";
import type { StatusView } from "@/lib/tailscaleTypes";
import { TelemetryRollingBuffer, formatRateBps } from "@/lib/telemetry";
import { buildTopologyGraph } from "@/lib/topologyLayout";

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
        hostname: "nas",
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

describe("v2 telemetry, topology & ACL simulator engines", () => {
  it("computes rolling rx/tx bandwidth deltas and handles counter resets gracefully", () => {
    const buf = new TelemetryRollingBuffer();
    const s1 = buf.ingest(mockStatus(10_000, 20_000), 1_000);
    expect(s1.rxBps).toBe(0);

    const s2 = buf.ingest(mockStatus(50_000, 100_000), 5_000);
    expect(s2.rxBps).toBe(10_000);
    expect(s2.txBps).toBe(20_000);
    expect(s2.peerRates.p1?.rxBps).toBe(10_000);
    expect(formatRateBps(s2.rxBps)).toBe("9.8 KB/s");

    // 模拟守护进程重启导致计数器归零：不应出现负数尖峰
    const s3 = buf.ingest(mockStatus(1_000, 1_000), 9_000);
    expect(s3.rxBps).toBe(0);
    expect(s3.txBps).toBe(0);
  });

  it("builds deterministic radial topology nodes with DERP regional hubs and PQ count", () => {
    const graph = buildTopologyGraph(
      mockStatus(1000, 1000),
      { tok: "Tokyo", hkg: "Hong Kong" },
      false,
    );
    expect(graph.pqCount).toBe(1);
    expect(graph.derpRegionsCount).toBe(1);
    // __self__ + direct peer (p1) + derp-hub-tok + derp peer (p2) = 4 nodes
    expect(graph.nodes.length).toBe(4);
    expect(graph.edges.length).toBe(3);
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

    const okPgRange = simulatePolicyAccess(policy, {
      src: "alice@example.com",
      dst: "100.64.0.99",
      proto: "tcp",
      port: 5433,
    });
    expect(okPgRange.allowed).toBe(true);

    const denied = simulatePolicyAccess(policy, {
      src: "bob@example.com",
      dst: "tag:server",
      proto: "tcp",
      port: 3389,
    });
    expect(denied.allowed).toBe(false);
  });
});
