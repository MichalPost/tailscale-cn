import { useEffect, useMemo, useState } from "react";
import { Play, Search } from "lucide-react";
import { toast } from "sonner";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InlineCode } from "@/components/ui/code";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  cloudApi,
  type ApiCatalogItem,
  type CloudCreds,
} from "@/lib/cloudApi";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

function inferContentType(path: string): string {
  const clean = path.split("?")[0]?.replace(/\/+$/, "") || "";
  if (clean.endsWith("/acl") || clean.endsWith("/acl/validate")) {
    return "application/hujson";
  }
  return "application/json";
}

export function OpenApiExplorer({ creds }: { creds: CloudCreds }) {
  const [catalog, setCatalog] = useState<ApiCatalogItem[]>([]);
  const [filter, setFilter] = useState("");

  const [method, setMethod] = useState<string>("GET");
  const [path, setPath] = useState<string>("/tailnet/{tailnet}/devices");
  const [ifMatch, setIfMatch] = useState<string>("");
  const [body, setBody] = useState<string>("");

  const [sending, setSending] = useState(false);
  const [respTitle, setRespTitle] = useState("响应报文");
  const [respBody, setRespBody] = useState("");
  const [respErr, setRespErr] = useState(false);

  useEffect(() => {
    void cloudApi
      .catalog()
      .then(setCatalog)
      .catch(() => {});
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.group.toLowerCase().includes(q) ||
        c.method.toLowerCase().includes(q) ||
        c.path.toLowerCase().includes(q),
    );
  }, [catalog, filter]);

  const handleSend = async () => {
    if (!path.trim().startsWith("/")) {
      toast.error("相对路径必须以 / 开头（仅允许请求官方控制面 API v2）");
      return;
    }
    setSending(true);
    try {
      const hasBody =
        method !== "GET" && method !== "DELETE" && body.trim().length > 0;
      const res = await cloudApi.call(creds, {
        method,
        path: path.trim(),
        body: hasBody ? body : null,
        contentType: hasBody ? inferContentType(path) : null,
        ifMatch: ifMatch.trim() || null,
      });
      let formatted = res.body;
      try {
        formatted = JSON.stringify(JSON.parse(res.body), null, 2);
      } catch {
        /* keep text/hujson */
      }
      const etagSuffix = res.etag ? ` · ETag: ${res.etag}` : "";
      setRespTitle(
        `${method} ${path.trim()} → HTTP ${res.status}${etagSuffix}`,
      );
      setRespBody(formatted || "(空响应体)");
      setRespErr(res.status >= 400);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setRespTitle("请求失败");
      setRespBody(msg);
      setRespErr(true);
      toast.error(msg.slice(0, 160));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 @2xl/page:grid-cols-[270px_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>全量 OpenAPI 目录</CardTitle>
              <Badge variant="neutral">{catalog.length}</Badge>
            </div>
            <CardDescription>
              点击任一官方 v2 端点自动填入右侧调试器。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-7 pl-8 text-xs"
                placeholder="筛选分组或路径…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            <ScrollArea className="h-80 pr-2">
              <div className="space-y-1">
                {filteredCatalog.map((item) => (
                  <SurfaceAction
                    key={`${item.method}:${item.path}`}
                    hint={`${item.group} · ${item.method} ${item.path}`}
                    onClick={() => {
                      setMethod(item.method);
                      setPath(item.path);
                    }}
                    className="flex w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-xs transition-colors hover:border-border hover:bg-muted/50"
                  >
                    <Badge
                      variant="neutral"
                      className="w-14 justify-center font-mono text-[10px]"
                    >
                      {item.method}
                    </Badge>
                    <span className="truncate font-mono text-[11px] text-foreground">
                      {item.path}
                    </span>
                  </SurfaceAction>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>安全控制面 API 调试器</CardTitle>
            <CardDescription>
              路径中的 <InlineCode>&#123;tailnet&#125;</InlineCode>{" "}
              将自动替换并进行 URL 编码；后端已强制锁定域名白名单防 SSRF 凭据外泄。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger className="w-28 font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m} className="font-mono">
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                className="min-w-52 flex-1 font-mono text-xs"
                value={path}
                placeholder="/tailnet/{tailnet}/devices"
                onChange={(e) => setPath(e.target.value)}
              />
              <Button size="sm" loading={sending} onClick={() => void handleSend()}>
                <Play />
                发送请求
              </Button>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">
                可选 <InlineCode>If-Match</InlineCode>{" "}
                乐观锁请求头（用于并发安全更新 ACL 等资源）
              </Label>
              <Input
                className="h-7 font-mono text-xs"
                placeholder='例如 "a1b2c3d4..."（留空则不附带）'
                value={ifMatch}
                onChange={(e) => setIfMatch(e.target.value)}
              />
            </div>

            {method !== "GET" && method !== "DELETE" ? (
              <div className="space-y-1">
                <Label className="text-xs">
                  请求体载荷（自动匹配 Content-Type：{inferContentType(path)}）
                </Label>
                <Textarea
                  className="min-h-40 font-mono text-xs"
                  spellCheck={false}
                  placeholder='{"key": "value"}'
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ConsoleOutput
        title={respTitle}
        value={respBody}
        isError={respErr}
        onClear={() => setRespBody("")}
      />
    </div>
  );
}
