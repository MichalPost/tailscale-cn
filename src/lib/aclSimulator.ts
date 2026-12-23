import type { AclPolicy } from "@/lib/aclPolicy";

export interface SimulationQuery {
  src: string;
  dst: string;
  port: number;
  proto: "tcp" | "udp" | "icmp";
}

export interface SimulationVerdict {
  allowed: boolean;
  matchedSource: "grants" | "acls" | "none";
  matchedIndex: number | null;
  summary: string;
}

function expandSelectorTokens(
  actor: string,
  policy: AclPolicy,
): Set<string> {
  const clean = actor.trim();
  const tokens = new Set<string>([clean, "*"]);

  if (clean.includes("@")) {
    tokens.add("autogroup:member");
    for (const [grp, members] of Object.entries(policy.groups || {})) {
      if (Array.isArray(members) && members.includes(clean)) {
        tokens.add(grp);
      }
    }
  }
  if (clean === "autogroup:admin") {
    tokens.add("autogroup:member");
  }
  for (const [alias, ip] of Object.entries(policy.hosts || {})) {
    if (clean === alias) tokens.add(ip);
    if (clean === ip) tokens.add(alias);
  }
  return tokens;
}

function selectorMatches(
  ruleSelectors: string[],
  actor: string,
  isDst: boolean,
  srcActor: string,
  policy: AclPolicy,
): boolean {
  const actorTokens = expandSelectorTokens(actor, policy);
  for (const rawSel of ruleSelectors) {
    const sel = rawSel.trim();
    if (!sel) continue;
    if (sel === "*") return true;
    if (isDst && sel === "autogroup:self" && actor.trim() === srcActor.trim()) {
      return true;
    }
    if (actorTokens.has(sel)) return true;
  }
  return false;
}

function portSpecMatches(
  spec: string,
  port: number,
  proto: "tcp" | "udp" | "icmp",
): boolean {
  const clean = spec.trim().toLowerCase();
  if (clean === "*" || clean === "*:*") return true;
  if (clean === "icmp" || clean === "icmp:*") return proto === "icmp";

  let specProto: string | null = null;
  let portExpr = clean;
  if (clean.includes(":")) {
    const [p, rest] = clean.split(":", 2);
    if (p === "tcp" || p === "udp" || p === "icmp") {
      specProto = p;
      portExpr = rest || "*";
    }
  }
  if (specProto && specProto !== proto) return false;
  if (portExpr === "*") return true;

  for (const seg of portExpr.split(",")) {
    const part = seg.trim();
    if (part.includes("-")) {
      const [loStr, hiStr] = part.split("-", 2);
      const lo = Number(loStr);
      const hi = Number(hiStr);
      if (Number.isFinite(lo) && Number.isFinite(hi) && port >= lo && port <= hi) {
        return true;
      }
    } else if (Number(part) === port) {
      return true;
    }
  }
  return false;
}

export function simulatePolicyAccess(
  policy: AclPolicy,
  q: SimulationQuery,
): SimulationVerdict {
  const src = q.src.trim();
  const dst = q.dst.trim();
  if (!src || !dst) {
    return {
      allowed: false,
      matchedSource: "none",
      matchedIndex: null,
      summary: "请指定源主体与目标主体",
    };
  }

  // 1. 评估现代 Grants 列表
  const grants = policy.grants || [];
  for (let i = 0; i < grants.length; i += 1) {
    const g = grants[i];
    if (!selectorMatches(g.src || [], src, false, src, policy)) continue;
    if (!selectorMatches(g.dst || [], dst, true, src, policy)) continue;
    const ips = g.ip || (g.app ? ["*"] : []);
    if (ips.some((spec) => portSpecMatches(spec, q.port, q.proto))) {
      return {
        allowed: true,
        matchedSource: "grants",
        matchedIndex: i,
        summary: `放行：命中 Grants 第 #${i + 1} 条（[${g.src.join(", ")}] → [${g.dst.join(", ")}] · ${(g.ip || ["app"]).join(", ")}）`,
      };
    }
  }

  // 2. 评估传统 ACLs 列表（dst 形如 target:port）
  const acls = policy.acls || [];
  for (let i = 0; i < acls.length; i += 1) {
    const r = acls[i];
    if ((r.action || "accept") !== "accept") continue;
    if (r.proto && r.proto.toLowerCase() !== q.proto) continue;
    if (!selectorMatches(r.src || [], src, false, src, policy)) continue;

    for (const rawDst of r.dst || []) {
      const idx = rawDst.lastIndexOf(":");
      const dstHost = idx > 0 ? rawDst.slice(0, idx) : rawDst;
      const dstPorts = idx > 0 ? rawDst.slice(idx + 1) : "*";
      if (
        selectorMatches([dstHost], dst, true, src, policy) &&
        portSpecMatches(dstPorts, q.port, q.proto)
      ) {
        return {
          allowed: true,
          matchedSource: "acls",
          matchedIndex: i,
          summary: `放行：命中传统 ACL 第 #${i + 1} 条（${rawDst}）`,
        };
      }
    }
  }

  return {
    allowed: false,
    matchedSource: "none",
    matchedIndex: null,
    summary: `默认零信任阻断：未找到允许 ${src} 访问 ${dst} (${q.proto.toUpperCase()}/${q.port}) 的规则`,
  };
}

export function collectMatrixActors(policy: AclPolicy): string[] {
  const set = new Set<string>(["autogroup:member", "autogroup:admin"]);
  for (const g of Object.keys(policy.groups || {})) set.add(g);
  for (const t of Object.keys(policy.tagOwners || {})) set.add(t);
  for (const h of Object.keys(policy.hosts || {})) set.add(h);
  for (const gr of policy.grants || []) {
    for (const s of gr.src || []) if (s !== "*") set.add(s);
    for (const d of gr.dst || []) if (d !== "*" && d !== "autogroup:self") set.add(d);
  }
  return Array.from(set).slice(0, 7);
}
