import { AlertTriangle, Stethoscope, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PageId } from "@/lib/pages";

function translateHealthMessage(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("not in map poll") || lower.includes("coordination server")) {
    return `控制面心跳暂时中断（本地直连隧道仍维持通信）：${raw}`;
  }
  if (lower.includes("magicdns") || lower.includes("dns")) {
    return `组网 DNS 配置存在异常或被本机代理软件拦截：${raw}`;
  }
  if (lower.includes("derp") || lower.includes("udp")) {
    return `中继或 UDP 直连探测受限：${raw}`;
  }
  if (lower.includes("key") && lower.includes("expir")) {
    return `本机节点密钥即将过期或已失效，请前往账号页重新验证：${raw}`;
  }
  if (lower.includes("update") || lower.includes("version")) {
    return `版本提示：${raw}`;
  }
  return raw;
}

export function HealthAlertBanner({
  warnings,
  onNavigate,
}: {
  warnings?: string[];
  onNavigate?: (page: PageId) => void;
}) {
  if (!warnings || warnings.length === 0) return null;

  return (
    <div
      role="status"
      className="rounded-lg border border-warning/40 bg-warning-subtle/75 px-3.5 py-2.5 text-xs text-warning-subtle-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <AlertTriangle className="size-3.5 shrink-0 text-warning" />
            <span>内核实时健康告警</span>
            <Badge variant="warning">{warnings.length} 项</Badge>
          </div>
          <ul className="space-y-1 pl-5 list-disc leading-relaxed">
            {warnings.slice(0, 4).map((w, idx) => (
              <li key={`${idx}-${w.slice(0, 24)}`} className="break-words">
                {translateHealthMessage(w)}
              </li>
            ))}
          </ul>
        </div>

        {onNavigate ? (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              onClick={() => onNavigate("tools")}
            >
              <Stethoscope />
              一键网络体检
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onNavigate("account")}
            >
              <Wrench />
              身份验证
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
