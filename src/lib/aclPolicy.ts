/** Tailscale 策略文件（HuJSON）解析与中文标签 */

export type AclGrant = {
  src: string[];
  dst: string[];
  ip?: string[];
  via?: string[];
  srcPosture?: string[];
  app?: Record<string, unknown>;
};

export type AclRule = {
  action: string;
  src: string[];
  dst: string[];
  proto?: string;
};

export type AclSsh = {
  action: string;
  src: string[];
  dst: string[];
  users: string[];
  checkPeriod?: string;
  recorder?: string[];
};

export type AclAutoApprovers = {
  routes?: Record<string, string[]>;
  exitNode?: string[];
  appConnector?: string[] | Record<string, string[]>;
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
  nodeAttrs?: unknown[];
  postures?: Record<string, string[]>;
  /** 未识别的顶层字段原样保留 */
  [key: string]: unknown;
};

export type ParseResult =
  | { ok: true; policy: AclPolicy; warnings: string[] }
  | { ok: false; error: string };

/** 去掉 HuJSON 注释，尽量保留字符串内容 */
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
      while (i + 1 < input.length && !(input[i] === "*" && input[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** 去掉对象/数组中的尾逗号（HuJSON 允许，标准 JSON 不允许） */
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
    return { ok: true, policy: defaultPolicy(), warnings: ["策略为空，已使用空白模板"] };
  }
  const stripped = hujsonToJson(raw);
  try {
    const policy = JSON.parse(stripped) as AclPolicy;
    if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
      return { ok: false, error: "策略根节点必须是对象" };
    }
    const warnings: string[] = [];
    if (!policy.grants?.length && !policy.acls?.length) {
      warnings.push("尚未配置任何访问授权（grants / acls）");
    }
    return { ok: true, policy: normalizePolicy(policy), warnings };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "无法解析策略 JSON",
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
  return v.map((x) => String(x)).filter(Boolean);
}

function normalizePolicy(p: AclPolicy): AclPolicy {
  const grants = Array.isArray(p.grants)
    ? p.grants.map((g) => ({
        src: asStringList(g?.src),
        dst: asStringList(g?.dst),
        ip: g?.ip ? asStringList(g.ip) : undefined,
        via: g?.via ? asStringList(g.via) : undefined,
        srcPosture: g?.srcPosture ? asStringList(g.srcPosture) : undefined,
        app: g?.app && typeof g.app === "object" ? g.app : undefined,
      }))
    : p.grants;
  const acls = Array.isArray(p.acls)
    ? p.acls.map((a) => ({
        action: String(a?.action || "accept"),
        src: asStringList(a?.src),
        dst: asStringList(a?.dst),
        proto: a?.proto ? String(a.proto) : undefined,
      }))
    : p.acls;
  const ssh = Array.isArray(p.ssh)
    ? p.ssh.map((s) => ({
        action: String(s?.action || "accept"),
        src: asStringList(s?.src),
        dst: asStringList(s?.dst),
        users: asStringList(s?.users),
        checkPeriod: s?.checkPeriod ? String(s.checkPeriod) : undefined,
        recorder: s?.recorder ? asStringList(s.recorder) : undefined,
      }))
    : p.ssh;
  return { ...p, grants, acls, ssh };
}

/** 常用目标 / 来源提示（中文说明） */
export const TARGET_HINTS: Array<{ value: string; label: string }> = [
  { value: "autogroup:member", label: "全部成员" },
  { value: "autogroup:admin", label: "管理员" },
  { value: "autogroup:self", label: "用户自己的设备" },
  { value: "autogroup:shared", label: "被分享到本网的外部用户" },
  { value: "*", label: "任意（需谨慎）" },
  { value: "tag:", label: "标签（tag:名称）" },
  { value: "group:", label: "用户组（group:名称）" },
];

export const PORT_HINTS: Array<{ value: string; label: string }> = [
  { value: "*", label: "全部端口 / 协议" },
  { value: "tcp:22", label: "SSH (22)" },
  { value: "tcp:443", label: "HTTPS (443)" },
  { value: "tcp:80", label: "HTTP (80)" },
  { value: "tcp:3389", label: "远程桌面 (3389)" },
  { value: "udp:41641", label: "Tailscale 端口" },
];

export function targetHintLabel(v: string): string {
  const exact = TARGET_HINTS.find((h) => h.value === v);
  if (exact) return exact.label;
  if (v.startsWith("tag:")) return `标签 ${v.slice(4)}`;
  if (v.startsWith("group:")) return `组 ${v.slice(6)}`;
  if (v.includes("@")) return "用户邮箱";
  return v;
}

export const PRESETS: Array<{
  id: string;
  title: string;
  desc: string;
  apply: (p: AclPolicy) => AclPolicy;
}> = [
  {
    id: "members-open",
    title: "成员互通",
    desc: "组网内所有成员可互相访问全部端口",
    apply: (p) => ({
      ...p,
      grants: [
        ...(p.grants || []),
        { src: ["autogroup:member"], dst: ["autogroup:member"], ip: ["*"] },
      ],
    }),
  },
  {
    id: "own-devices",
    title: "只访自己的设备",
    desc: "成员只能访问自己名下的设备",
    apply: (p) => ({
      ...p,
      grants: [
        ...(p.grants || []),
        { src: ["autogroup:member"], dst: ["autogroup:self"], ip: ["*"] },
      ],
    }),
  },
  {
    id: "ssh-servers",
    title: "成员 SSH 到服务器标签",
    desc: "成员可用 Tailscale SSH 登录 tag:server（需另有网络放行）",
    apply: (p) => ({
      ...p,
      grants: [
        ...(p.grants || []),
        {
          src: ["autogroup:member"],
          dst: ["tag:server"],
          ip: ["tcp:22"],
        },
      ],
      ssh: [
        ...(p.ssh || []),
        {
          action: "accept",
          src: ["autogroup:member"],
          dst: ["tag:server"],
          users: ["autogroup:nonroot", "root"],
        },
      ],
      tagOwners: {
        ...(p.tagOwners || {}),
        "tag:server": p.tagOwners?.["tag:server"] || ["autogroup:admin"],
      },
    }),
  },
];
