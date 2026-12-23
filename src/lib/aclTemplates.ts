import type { AclGrant, AclNodeAttr, AclPolicy } from "@/lib/aclPolicy";

export interface ZeroTrustTemplate {
  id: string;
  title: string;
  desc: string;
  apply: (policy: AclPolicy) => AclPolicy;
}

function sameList(a: readonly string[] = [], b: readonly string[] = []): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

function mergeGrant(list: AclGrant[], incoming: AclGrant): AclGrant[] {
  const exists = list.some(
    (g) =>
      sameList(g.src, incoming.src) &&
      sameList(g.dst, incoming.dst) &&
      sameList(g.ip, incoming.ip) &&
      JSON.stringify(g.app || null) === JSON.stringify(incoming.app || null),
  );
  return exists ? list : [...list, incoming];
}

function mergeNodeAttrs(
  list: AclNodeAttr[],
  target: string[],
  attrsToAdd: string[],
): AclNodeAttr[] {
  const idx = list.findIndex((item) => sameList(item.target, target));
  if (idx === -1) {
    return [...list, { target, attr: [...attrsToAdd] }];
  }
  const existing = list[idx];
  const merged = [...(existing.attr || [])];
  for (const a of attrsToAdd) {
    if (!merged.includes(a)) merged.push(a);
  }
  const next = [...list];
  next[idx] = { ...existing, attr: merged };
  return next;
}

export const ZERO_TRUST_ACL_TEMPLATES: ReadonlyArray<ZeroTrustTemplate> = [
  {
    id: "personal-self-mesh",
    title: "个人设备全互通",
    desc: "允许每个成员仅在自己名下的全部个人设备之间全端口无阻直连 (autogroup:self)",
    apply: (p) => ({
      ...p,
      grants: mergeGrant(p.grants || [], {
        src: ["autogroup:member"],
        dst: ["autogroup:self"],
        ip: ["*"],
      }),
    }),
  },
  {
    id: "homelab-nas-isolation",
    title: "家庭实验室 NAS 隔离",
    desc: "定义 tag:nas 与 tag:iot，仅允许管理员访问 NAS 的 SMB/SSH/HTTPS/DSM，严格禁止 IoT 设备主动连出",
    apply: (p) => {
      const tagOwners = {
        ...(p.tagOwners || {}),
        "tag:nas": p.tagOwners?.["tag:nas"] || ["autogroup:admin"],
        "tag:iot": p.tagOwners?.["tag:iot"] || ["autogroup:admin"],
      };
      return {
        ...p,
        tagOwners,
        grants: mergeGrant(p.grants || [], {
          src: ["autogroup:admin"],
          dst: ["tag:nas"],
          ip: ["tcp:445", "tcp:22", "tcp:443", "tcp:5000", "tcp:5001"],
        }),
      };
    },
  },
  {
    id: "rd-ops-rbac",
    title: "研发运维分级授权",
    desc: "创建 group:dev 与 group:ops：研发仅可访问 tag:dev-env，运维可访问 tag:prod 的 22/443 并开通 Tailscale SSH",
    apply: (p) => {
      const groups = {
        "group:dev": p.groups?.["group:dev"] || [],
        "group:ops": p.groups?.["group:ops"] || [],
        ...(p.groups || {}),
      };
      const tagOwners = {
        ...(p.tagOwners || {}),
        "tag:dev-env": p.tagOwners?.["tag:dev-env"] || ["group:ops"],
        "tag:prod": p.tagOwners?.["tag:prod"] || ["group:ops"],
      };
      let grants = mergeGrant(p.grants || [], {
        src: ["group:dev"],
        dst: ["tag:dev-env"],
        ip: ["*"],
      });
      grants = mergeGrant(grants, {
        src: ["group:ops"],
        dst: ["tag:prod"],
        ip: ["tcp:22", "tcp:443"],
      });
      const sshList = p.ssh || [];
      const hasOpsSsh = sshList.some(
        (s) => sameList(s.src, ["group:ops"]) && sameList(s.dst, ["tag:prod"]),
      );
      return {
        ...p,
        groups,
        tagOwners,
        grants,
        ssh: hasOpsSsh
          ? sshList
          : [
              ...sshList,
              {
                action: "accept",
                src: ["group:ops"],
                dst: ["tag:prod"],
                users: ["autogroup:nonroot"],
              },
            ],
      };
    },
  },
  {
    id: "taildrive-enable",
    title: "开通共享网盘 (Taildrive)",
    desc: "幂等注入 drive:share 与 drive:access 节点属性及读写能力授权，开启跨设备共享网盘",
    apply: (p) => ({
      ...p,
      nodeAttrs: mergeNodeAttrs(
        p.nodeAttrs || [],
        ["autogroup:member"],
        ["drive:share", "drive:access"],
      ),
      grants: mergeGrant(p.grants || [], {
        src: ["autogroup:member"],
        dst: ["autogroup:member"],
        app: {
          "tailscale.com/cap/drive": [{ shares: ["*"], access: "rw" }],
        },
      }),
    }),
  },
  {
    id: "funnel-enable",
    title: "开通公网暴露 (Funnel)",
    desc: "为组网成员幂等授予 funnel 节点属性，允许将本地开发/AI 端口通过公网 HTTPS 安全暴露",
    apply: (p) => ({
      ...p,
      nodeAttrs: mergeNodeAttrs(
        p.nodeAttrs || [],
        ["autogroup:member"],
        ["funnel"],
      ),
    }),
  },
];
