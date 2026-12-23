import { z } from "zod";

const IPV4_PART = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4_CIDR_RE = new RegExp(
  `^${IPV4_PART}(?:\\.${IPV4_PART}){3}\\/(?:3[0-2]|[12]?\\d)$`,
);
const IPV6_CIDR_RE = /^[0-9a-fA-F:]+\/(?:12[0-8]|1[01]\d|[1-9]?\d)$/;

export const CidrSchema = z
  .string()
  .trim()
  .refine(
    (v) => IPV4_CIDR_RE.test(v) || (v.includes(":") && IPV6_CIDR_RE.test(v)),
    { message: "CIDR 格式应为 IPv4/0-32 或 IPv6/0-128（如 192.168.1.0/24）" },
  );

export const HeadscaleUrlSchema = z
  .string()
  .trim()
  .refine(
    (v) => {
      if (!v) return true;
      try {
        const u = new URL(v);
        return u.protocol === "https:" || u.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "控制服务器地址必须以 https:// 或 http:// 开头" },
  );

export const DriveShareNameSchema = z
  .string()
  .trim()
  .min(1, "共享名称不能为空")
  .max(64, "共享名称不能超过 64 个字符")
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    "共享名称仅支持英文字母、数字、点号、下划线与连字符",
  );

export const SplitDnsDomainSchema = z
  .string()
  .trim()
  .min(1, "分流域名后缀不能为空")
  .max(253, "域名长度超出上限")
  .regex(
    /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/,
    "请输入合法的域名后缀（如 corp.internal 或 office.lan，无需 *. 前缀）",
  );

export const DnsServerIpSchema = z
  .string()
  .trim()
  .refine(
    (v) => {
      const ipv4Re = new RegExp(`^${IPV4_PART}(?:\\.${IPV4_PART}){3}$`);
      if (ipv4Re.test(v)) return true;
      if (v.startsWith("https://")) return true; // DoH endpoint
      return v.includes(":") && /^[0-9a-fA-F:]+$/.test(v);
    },
    { message: "DNS 服务器需为有效的 IPv4、IPv6 或 https:// DoH 地址" },
  );

export const ServeTargetSchema = z
  .string()
  .trim()
  .min(1, "暴露目标不能为空")
  .refine(
    (v) => {
      if (/^\d{1,5}$/.test(v)) {
        const p = Number(v);
        return p >= 1 && p <= 65535;
      }
      if (
        v.startsWith("http://") ||
        v.startsWith("https://") ||
        v.startsWith("https+insecure://") ||
        v.startsWith("tcp://") ||
        v.startsWith("tls-terminated-tcp://")
      ) {
        return true;
      }
      // Windows/POSIX 本地静态目录路径或文本响应 text:...
      return v.length >= 2 && !v.startsWith("-");
    },
    { message: "请输入本地端口号（1-65535）、http(s):// 地址或本地静态目录路径" },
  );

export function validateField(schema: z.ZodTypeAny, value: unknown): string | null {
  const res = schema.safeParse(value);
  if (res.success) return null;
  return res.error.issues[0]?.message || "输入格式不合法";
}
