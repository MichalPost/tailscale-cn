export interface NsPreset {
  id: string;
  label: string;
  desc: string;
  nameservers: string[];
}

export interface SplitDnsPreset {
  id: string;
  label: string;
  desc: string;
  entries: Record<string, string[]>;
}

export const CHINA_NS_PRESETS: ReadonlyArray<NsPreset> = [
  {
    id: "alidns",
    label: "阿里公共 DNS",
    desc: "223.5.5.5 / 223.6.6.6（中国大陆低延迟主备）",
    nameservers: ["223.5.5.5", "223.6.6.6"],
  },
  {
    id: "dnspod",
    label: "腾讯 DNSPod",
    desc: "119.29.29.29 / 182.254.116.116（国内 BGP 解析）",
    nameservers: ["119.29.29.29", "182.254.116.116"],
  },
  {
    id: "cn-dual",
    label: "阿里 + 腾讯双栈容灾",
    desc: "223.5.5.5 / 119.29.29.29 跨运营商冗余",
    nameservers: ["223.5.5.5", "119.29.29.29"],
  },
];

export const SPLIT_DNS_PRESETS: ReadonlyArray<SplitDnsPreset> = [
  {
    id: "corp-local",
    label: "企业内网 .corp.local",
    desc: "将 *.corp.local 定向转发至内网 10.0.0.53",
    entries: { "corp.local": ["10.0.0.53"] },
  },
  {
    id: "homelab-lan",
    label: "家庭/办公 .lan 分流",
    desc: "将 *.lan 定向转发至主路由 192.168.1.1",
    entries: { lan: ["192.168.1.1"] },
  },
];

/** 非破坏性合并：保留已有 DNS IP，仅追加缺失项 */
export function mergeNameservers(
  currentRaw: string,
  add: readonly string[],
): string {
  const cur = currentRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const ip of add) {
    if (!cur.includes(ip)) cur.push(ip);
  }
  return cur.join(", ");
}

export function mergeSplitDns(
  current: Record<string, string[]>,
  incoming: Record<string, string[]>,
): { next: Record<string, string[]>; addedDomains: string[] } {
  const next: Record<string, string[]> = { ...current };
  const addedDomains: string[] = [];
  for (const [domain, servers] of Object.entries(incoming)) {
    const existing = next[domain];
    if (!existing) {
      next[domain] = [...servers];
      addedDomains.push(domain);
    } else {
      const merged = [...existing];
      for (const s of servers) {
        if (!merged.includes(s)) merged.push(s);
      }
      next[domain] = merged;
    }
  }
  return { next, addedDomains };
}
