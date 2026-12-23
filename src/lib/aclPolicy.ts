/** Tailscale 访问控制策略（HuJSON）安全解析、无损字段透传与预设规则去重 */

export type AclGrant = {
  src: string[];
  dst: string[];
  ip?: string[];
  via?: string[];
  srcPosture?: string[];
  dstPosture?: string[];
  app?: Record<string, unknown>;
  [key: string]: unknown;
};

export type AclRule = {
  action: string;
  src: string[];
  dst: string[];
  proto?: string;
  srcPosture?: string[];
  [key: string]: unknown;
};

export type AclSsh = {
  action: string;
  src: string[];
  dst: string[];
  users: string[];
  checkPeriod?: string;
  recorder?: string[];
  enforceRecorder?: boolean;
  [key: string]: unknown;
};

export type AclNodeAttr = {
  target: string[];
  attr?: string[];
  app?: Record<string, unknown>;
  [key: string]: unknown;
};

export type AclAutoApprovers = {
  routes?: Record<string, string[]>;
  exitNode?: string[];
  appConnector?: string[] | Record<string, string[]>;
  [key: string]: unknown;
};

export type AclPolicy = {
  grants?: AclGrant[];
  acls?: AclRule[];
  groups?: Record<string, string[]>;
  tagOwners?: Record<string, string[]>;
  hosts?: Record<string, string>;
  ipsets?: Record<string, string[]>;
  ssh?: AclSsh[];
  autoApprovers?: AclAutoApprovers;
  tests?: unknown[];
  sshTests?: unknown[];
  nodeAttrs?: AclNodeAttr[];
  postures?: Record<string, string[]>;
  [key: string]: unknown;
};

export type ParseResult =
  | { ok: true; policy: AclPolicy; warnings: string[]; hasComments: boolean }
  | { ok: false; error: string };

export function hasHujsonComments(input: string): boolean {
  let i = 0;
  let inStr = false;
  let escape = false;
  while (i < input.length) {
    const c = input[i]!;
    const n = input[i + 1];
    if (inStr) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') inStr = false;
      i += 1;
      continue;
    }
    if (c === '"') {
      inStr = true;
      i += 1;
      continue;
    }
    if (c === "/" && (n === "/" || n === "*")) return true;
    i += 1;
  }
  return false;
}

export function stripHujsonComments(input: string): string {
  let out = "";
  let i = 0;
  let inStr = false;
  let escape = false;
  while (i < input.length) {
    const c = input[i]!;
    const n = input[i + 1];
    if (inStr) {
      out += c;
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') inStr = false;
      i += 1;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      i += 1;
      continue;
    }
    if (c === "/" && n === "/") {
      i += 2;
      while (i < input.length && input[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && n === "*") {
      i += 2;
      let closed = false;
      while (i + 1 < input.length) {
        if (input[i] === "*" && input[i + 1] === "/") {
          closed = true;
          i += 2;
          break;
        }
        i += 1;
      }
      if (!closed) {
        throw new Error("HuJSON 包含未闭合的多行块注释 /* ... */");
      }
      out += " ";
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

export function stripTrailingCommas(input: string): string {
  let out = "";
  let i = 0;
  let inStr = false;
  let escape = false;
  while (i < input.length) {
    const c = input[i]!;
    if (inStr) {
      out += c;
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') inStr = false;
      i += 1;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      i += 1;
      continue;
    }
    if (c === ",") {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j]!)) j += 1;
      if (input[j] === "}" || input[j] === "]") {
        i += 1;
        continue;
      }
    }
    out += c;
    i += 1;
  }
  return out;
}

export function hujsonToJson(text: string): string {
  return stripTrailingCommas(stripHujsonComments(text));
}

export function parseAclPolicy(text: string): ParseResult {
  const raw = text.trim();
  if (!raw) {
    return {
      ok: true,
      policy: defaultPolicy(),
      warnings: ["当前策略为空，已预填安全默认模板"],
      hasComments: false,
    };
  }
  try {
    const hasComments = hasHujsonComments(raw);
    const stripped = hujsonToJson(raw);
    const policy = JSON.parse(stripped) as AclPolicy;
    if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
      return { ok: false, error: "策略根节点必须是 JSON 对象" };
    }
    const warnings: string[] = [];
    if (!policy.grants?.length && !policy.acls?.length) {
      warnings.push("当前尚未配置任何访问授权（grants / acls），节点间流量将被默认拒绝");
    }
    return { ok: true, policy: normalizePolicy(policy), warnings, hasComments };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "无法解析策略 HuJSON",
    };
  }
}

export function stringifyAclPolicy(policy: AclPolicy): string {
  return `${JSON.stringify(policy, null, 2)}\n`;
}

export function defaultPolicy(): AclPolicy {
  return {
    grants: [
      {
        src: ["autogroup:member"],
        dst: ["autogroup:member"],
        ip: ["*"],
      },
    ],
    groups: {},
    tagOwners: {},
    hosts: {},
  };
}

function asStringList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string | number => typeof x === "string" || typeof x === "number")
    .map((x) => String(x).trim())
    .filter(Boolean);
}

function normalizePolicy(p: AclPolicy): AclPolicy {
  const grants = Array.isArray(p.grants)
    ? p.grants.map((g) => {
        const ipList = g?.ip ? asStringList(g.ip) : undefined;
        const next: AclGrant = {
          ...g,
          src: asStringList(g?.src),
          dst: asStringList(g?.dst),
        };
        if (ipList && ipList.length > 0) next.ip = ipList;
        else if (!g?.app) next.ip = ipList;
        else delete next.ip;
        if (g?.via) next.via = asStringList(g.via);
        if (g?.srcPosture) next.srcPosture = asStringList(g.srcPosture);
        return next;
      })
    : p.grants;

  const acls = Array.isArray(p.acls)
    ? p.acls.map((a) => ({
        ...a,
        action: String(a?.action || "accept"),
        src: asStringList(a?.src),
        dst: asStringList(a?.dst),
        ...(a?.proto ? { proto: String(a.proto) } : {}),
      }))
    : p.acls;

  const ssh = Array.isArray(p.ssh)
    ? p.ssh.map((s) => ({
        ...s,
        action: String(s?.action || "accept"),
        src: asStringList(s?.src),
        dst: asStringList(s?.dst),
        users: asStringList(s?.users),
        ...(s?.checkPeriod ? { checkPeriod: String(s.checkPeriod) } : {}),
        ...(s?.recorder ? { recorder: asStringList(s.recorder) } : {}),
      }))
    : p.ssh;

  const nodeAttrs = Array.isArray(p.nodeAttrs)
    ? p.nodeAttrs.map((na) => ({
        ...na,
        target: asStringList((na as AclNodeAttr)?.target),
        ...((na as AclNodeAttr)?.attr
          ? { attr: asStringList((na as AclNodeAttr).attr) }
          : {}),
      }))
    : p.nodeAttrs;

  return { ...p, grants, acls, ssh, nodeAttrs };
}

export const TARGET_HINTS: Array<{ value: string; label: string }> = [
  { value: "autogroup:member", label: "全部成员" },
  { value: "autogroup:admin", label: "管理员" },
  { value: "autogroup:self", label: "本人名下设备" },
  { value: "autogroup:shared", label: "共享接入（外部设备）" },
  { value: "*", label: "任意目标 (*)" },
  { value: "tag:", label: "标签 (tag:...)" },
  { value: "group:", label: "用户组 (group:...)" },
];

export const PORT_HINTS: Array<{ value: string; label: string }> = [
  { value: "*", label: "全部端口" },
  { value: "tcp:22", label: "SSH (22)" },
  { value: "tcp:443", label: "HTTPS (443)" },
  { value: "tcp:80", label: "HTTP (80)" },
  { value: "tcp:3389", label: "RDP 远程桌面 (3389)" },
  { value: "tcp:445", label: "SMB 共享 (445)" },
];

export function targetHintLabel(v: string): string {
  const exact = TARGET_HINTS.find((h) => h.value === v);
  if (exact) return exact.label;
  if (v.startsWith("tag:")) return `标签 ${v.slice(4)}`;
  if (v.startsWith("group:")) return `用户组 ${v.slice(6)}`;
  if (v.includes("@")) return "成员邮箱";
  return v;
}

function hasSameGrant(list: AclGrant[], cand: AclGrant): boolean {
  const sig = JSON.stringify([cand.src, cand.dst, cand.ip || [], cand.app || null]);
  return list.some(
    (g) => JSON.stringify([g.src, g.dst, g.ip || [], g.app || null]) === sig,
  );
}

export const PRESETS: Array<{
  id: string;
  title: string;
  desc: string;
  apply: (p: AclPolicy) => AclPolicy;
}> = [
  {
    id: "members-open",
    title: "成员全互通",
    desc: "组网内所有正式成员可互相访问全部端口",
    apply: (p) => {
      const cur = p.grants || [];
      const rule: AclGrant = {
        src: ["autogroup:member"],
        dst: ["autogroup:member"],
        ip: ["*"],
      };
      return hasSameGrant(cur, rule) ? p : { ...p, grants: [...cur, rule] };
    },
  },
  {
    id: "own-devices",
    title: "仅访本人设备",
    desc: "每位成员只能访问自己账号名下的设备",
    apply: (p) => {
      const cur = p.grants || [];
      const rule: AclGrant = {
        src: ["autogroup:member"],
        dst: ["autogroup:self"],
        ip: ["*"],
      };
      return hasSameGrant(cur, rule) ? p : { ...p, grants: [...cur, rule] };
    },
  },
  {
    id: "ssh-servers",
    title: "成员 SSH 登录服务器",
    desc: "放行成员通过 tcp:22 与 Tailscale SSH 访问 tag:server",
    apply: (p) => {
      const curGrants = p.grants || [];
      const gRule: AclGrant = {
        src: ["autogroup:member"],
        dst: ["tag:server"],
        ip: ["tcp:22"],
      };
      const curSsh = p.ssh || [];
      const sRule: AclSsh = {
        action: "accept",
        src: ["autogroup:member"],
        dst: ["tag:server"],
        users: ["autogroup:nonroot", "root"],
      };
      const hasSsh = curSsh.some(
        (s) =>
          JSON.stringify([s.action, s.src, s.dst, s.users]) ===
          JSON.stringify([sRule.action, sRule.src, sRule.dst, sRule.users]),
      );
      return {
        ...p,
        grants: hasSameGrant(curGrants, gRule) ? curGrants : [...curGrants, gRule],
        ssh: hasSsh ? curSsh : [...curSsh, sRule],
        tagOwners: {
          ...(p.tagOwners || {}),
          "tag:server": p.tagOwners?.["tag:server"] || ["autogroup:admin"],
        },
      };
    },
  },
  {
    id: "taildrive-enable",
    title: "一键开通 Taildrive 共享网盘",
    desc: "在 nodeAttrs 与 grants 中为全员配置 drive:share / drive:access 及读写授权",
    apply: (p) => {
      const curAttrs = p.nodeAttrs || [];
      const driveAttr: AclNodeAttr = {
        target: ["autogroup:member"],
        attr: ["drive:share", "drive:access"],
      };
      const hasAttr = curAttrs.some((a) =>
        (a.attr || []).includes("drive:share"),
      );
      const curGrants = p.grants || [];
      const driveGrant: AclGrant = {
        src: ["autogroup:member"],
        dst: ["autogroup:member"],
        app: {
          "tailscale.com/cap/drive": [{ shares: ["*"], access: "rw" }],
        },
      };
      return {
        ...p,
        nodeAttrs: hasAttr ? curAttrs : [...curAttrs, driveAttr],
        grants: hasSameGrant(curGrants, driveGrant)
          ? curGrants
          : [...curGrants, driveGrant],
      };
    },
  },
  {
    id: "funnel-enable",
    title: "一键授权 Funnel 公网暴露",
    desc: "在 nodeAttrs 中允许成员节点开启 Funnel 公网 TLS 服务映射",
    apply: (p) => {
      const curAttrs = p.nodeAttrs || [];
      if (curAttrs.some((a) => (a.attr || []).includes("funnel"))) return p;
      return {
        ...p,
        nodeAttrs: [
          ...curAttrs,
          { target: ["autogroup:member"], attr: ["funnel"] },
        ],
      };
    },
  },
];
