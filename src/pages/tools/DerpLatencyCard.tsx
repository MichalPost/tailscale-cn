import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

interface DerpRow {
  region: string;
  ms: number;
}

interface NetcheckSummary {
  nearest: string;
  udp: string;
  ipv4: string;
  ipv6: string;
  mappingVaries: string;
  rows: DerpRow[];
}

const BUILTIN_DERP_CN: Record<string, string> = {
  hkg: "中国香港",
  tok: "日本东京",
  sin: "新加坡",
  seo: "韩国首尔",
  tpe: "中国台北",
  syd: "悉尼",
  lax: "洛杉矶",
  sfo: "旧金山",
  sea: "西雅图",
  nyc: "纽约",
  ord: "芝加哥",
  dfw: "达拉斯",
  fra: "法兰克福",
  lhr: "伦敦",
  ams: "阿姆斯特丹",
  par: "巴黎",
  blr: "班加罗尔",
  dxb: "迪拜",
};

function parseNetcheck(raw: string): NetcheckSummary {
  const lines = raw.split(/\r?\n/);
  let nearest = "";
  let udp = "";
  let ipv4 = "";
  let ipv6 = "";
  let mappingVaries = "";
  let inDerpSection = false;
  const rows: DerpRow[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\*?\s*Nearest DERP\s*:/i.test(trimmed)) {
      nearest = trimmed.replace(/^\*?\s*Nearest DERP\s*:\s*/i, "").trim();
      continue;
    }
    if (/^\*\s*UDP\s*:/i.test(trimmed)) {
      udp = trimmed.replace(/^\*\s*UDP\s*:\s*/i, "").trim();
      continue;
    }
    if (/^\*\s*IPv4\s*:/i.test(trimmed)) {
      ipv4 = trimmed.replace(/^\*\s*IPv4\s*:\s*/i, "").trim();
      continue;
    }
    if (/^\*\s*IPv6\s*:/i.test(trimmed)) {
      ipv6 = trimmed.replace(/^\*\s*IPv6\s*:\s*/i, "").trim();
      continue;
    }
    if (/^\*\s*MappingVariesByDestIP\s*:/i.test(trimmed)) {
      mappingVaries = trimmed
        .replace(/^\*\s*MappingVariesByDestIP\s*:\s*/i, "")
        .trim();
      continue;
    }
    if (/^\*?\s*DERP latency\s*:/i.test(trimmed)) {
      inDerpSection = true;
      continue;
    }
    if (inDerpSection) {
      const m = trimmed.match(
        /^(?:-\s*)?([a-z0-9_-]{2,16})(?:\s*:\s*|\s+)([\d.]+)\s*ms\b/i,
      );
      if (m) {
        const ms = Number.parseFloat(m[2]!);
        if (Number.isFinite(ms)) {
          rows.push({ region: m[1]!, ms });
        }
      } else if (trimmed && !trimmed.startsWith("-")) {
        inDerpSection = false;
      }
    }
  }

  rows.sort((a, b) => a.ms - b.ms);
  return { nearest, udp, ipv4, ipv6, mappingVaries, rows };
}

export function DerpLatencyCard({
  raw,
  derpNames = {},
}: {
  raw: string;
  derpNames?: Record<string, string>;
}) {
  const parsed = useMemo(() => parseNetcheck(raw), [raw]);

  if (!raw.trim()) return null;

  const maxMs = Math.max(1, ...parsed.rows.map((r) => r.ms));

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {parsed.nearest ? (
          <Badge variant="success">最近 DERP 中继：{parsed.nearest}</Badge>
        ) : null}
        {parsed.udp ? (
          <Badge variant={parsed.udp === "true" ? "info" : "warning"}>
            UDP 打洞：{parsed.udp === "true" ? "畅通" : parsed.udp}
          </Badge>
        ) : null}
        {parsed.mappingVaries ? (
          <Badge
            variant={parsed.mappingVaries === "true" ? "warning" : "success"}
          >
            NAT 形态：
            {parsed.mappingVaries === "true"
              ? "对称型 Hard NAT"
              : "全锥形易打洞"}
          </Badge>
        ) : null}
        {parsed.ipv4 ? (
          <Badge variant="neutral">IPv4：{parsed.ipv4}</Badge>
        ) : null}
        {parsed.ipv6 ? (
          <Badge variant="neutral">IPv6：{parsed.ipv6}</Badge>
        ) : null}
      </div>

      {parsed.rows.length > 0 ? (
        <div className="space-y-2">
          {parsed.rows.slice(0, 14).map((row) => {
            const pct = Math.max(6, Math.round((row.ms / maxMs) * 100));
            const code = row.region.toLowerCase();
            const city = BUILTIN_DERP_CN[code] || derpNames[code];
            const barTone =
              row.ms <= 45
                ? "bg-success"
                : row.ms <= 100
                  ? "bg-info"
                  : "bg-warning";
            return (
              <div
                key={row.region}
                className="grid grid-cols-[118px_1fr_68px] items-center gap-2.5 text-xs sm:grid-cols-[152px_1fr_72px]"
              >
                <span className="truncate font-medium text-foreground">
                  <span className="font-mono font-semibold uppercase">
                    {row.region}
                  </span>
                  {city ? (
                    <span className="ml-1.5 text-muted-foreground">{city}</span>
                  ) : null}
                </span>
                <Progress value={pct} indicatorClassName={barTone} />
                <span className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                  {row.ms.toFixed(1)} ms
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
