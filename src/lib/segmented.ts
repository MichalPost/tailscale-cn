import type { ClassValue } from "clsx";
import { cn } from "@/lib/utils";

/**
 * 安全高对比度分段按钮样式：
 * 必须配合 `variant={selected ? "default" : "outline"}` 或使用 `<SegmentedControl />` 轨道组件，
 * 绝不在实心主色底上叠加 muted 文字（保障 WCAG AA ≥ 4.5:1）。
 */
export function segmentedClass(selected: boolean, ...className: ClassValue[]) {
  return cn(
    selected
      ? "border-primary bg-primary text-primary-foreground shadow-2xs"
      : "border-border bg-card text-foreground/85 hover:bg-muted hover:text-foreground",
    ...className,
  );
}

/** 校验并去重 IPv4 / IPv6 CIDR 子网列表 */
export function parseAndValidateCidrs(raw: string): {
  cidrs: string[];
  invalid: string[];
} {
  const items = raw
    .split(/[,\n\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const cidrs: string[] = [];
  const invalid: string[] = [];

  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    if (isValidCidr(item)) {
      cidrs.push(item);
    } else {
      invalid.push(item);
    }
  }
  return { cidrs, invalid };
}

export function isValidCidr(cidr: string): boolean {
  const parts = cidr.split("/");
  if (parts.length !== 2) return false;
  const [ip, prefixStr] = parts;
  if (!ip || !prefixStr || !/^\d+$/.test(prefixStr)) return false;
  const prefix = Number(prefixStr);

  if (ip.includes(".")) {
    if (prefix < 0 || prefix > 32) return false;
    const octets = ip.split(".");
    if (octets.length !== 4) return false;
    return octets.every((o) => {
      if (!/^\d+$/.test(o)) return false;
      if (o.length > 1 && o.startsWith("0")) return false;
      const n = Number(o);
      return n >= 0 && n <= 255;
    });
  }

  if (ip.includes(":")) {
    if (prefix < 0 || prefix > 128) return false;
    return /^[0-9a-fA-F:]+$/.test(ip);
  }
  return false;
}
