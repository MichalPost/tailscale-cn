import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { SegmentedControl } from "@/components/console/SegmentedControl";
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
import {
  clearCloudCreds,
  cloudApi,
  credsReady,
  emptyCreds,
  setCloudCreds,
  type AuthMode,
  type CloudCreds,
} from "@/lib/cloudApi";
import { safeOpenUrl } from "@/lib/desktop";

const MODE_OPTIONS: ReadonlyArray<{ value: AuthMode; label: string }> = [
  { value: "token", label: "API 访问令牌 (tskey-api-...)" },
  { value: "oauth", label: "OAuth 客户端 (自动续期)" },
];

export function CredentialsCard({
  creds,
  verifiedInfo,
  onVerified,
  onCleared,
}: {
  creds: CloudCreds;
  verifiedInfo: string | null;
  onVerified: (saved: CloudCreds, summary: string) => void;
  onCleared: () => void;
}) {
  const [draft, setDraft] = useState<CloudCreds>(creds);
  const [expanded, setExpanded] = useState(!credsReady(creds));
  const [testing, setTesting] = useState(false);

  const ready = credsReady(draft);

  const handleVerifyAndSave = async () => {
    if (!ready) {
      toast.error("请先完整填写 API 访问令牌或 OAuth 客户端凭据");
      return;
    }
    setTesting(true);
    try {
      const summary = await cloudApi.test(draft);
      await setCloudCreds(draft);
      onVerified(draft, summary);
      setExpanded(false);
      toast.success(`云端凭据校验通过（${summary}）`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    await clearCloudCreds();
    const blank = emptyCreds();
    setDraft(blank);
    setExpanded(true);
    onCleared();
    toast.success("已清除本机保存的云端 API 凭据与令牌缓存");
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <KeyRound className="size-4 text-primary" />
            <CardTitle>云端控制面凭据</CardTitle>
            {verifiedInfo ? (
              <Badge variant="success">
                <CheckCircle2 />
                已连通 · {verifiedInfo}
              </Badge>
            ) : credsReady(creds) ? (
              <Badge variant="info">已保存凭据</Badge>
            ) : (
              <Badge variant="warning">未配置凭据</Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void safeOpenUrl(
                  "https://login.tailscale.com/admin/settings/keys",
                ).catch((e) =>
                  toast.error(e instanceof Error ? e.message : String(e)),
                )
              }
            >
              <ExternalLink />
              获取官方 API 密钥
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? (
                <>
                  <ChevronUp />
                  收起
                </>
              ) : (
                <>
                  <ChevronDown />
                  修改凭据
                </>
              )}
            </Button>
          </div>
        </div>
        <CardDescription>
          所有请求均由本机 Rust 后端连接池直连{" "}
          <InlineCode>api.tailscale.com/api/v2</InlineCode>
          ，密钥绝不经过任何第三方中转。
        </CardDescription>
      </CardHeader>

      {expanded ? (
        <CardContent className="space-y-3.5 border-t border-border/70 pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              ariaLabel="鉴权方式"
              value={draft.mode}
              options={MODE_OPTIONS}
              onChange={(mode: AuthMode) =>
                setDraft((c) => ({ ...c, mode }))
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="cloud-tailnet" className="text-xs text-muted-foreground">
                组网标识（默认 <InlineCode>-</InlineCode>）
              </Label>
              <Input
                id="cloud-tailnet"
                className="h-7 w-44 font-mono text-xs"
                value={draft.tailnet}
                placeholder="-"
                onChange={(e) =>
                  setDraft((c) => ({ ...c, tailnet: e.target.value }))
                }
              />
            </div>
          </div>

          {draft.mode === "token" ? (
            <div className="space-y-1.5">
              <Label htmlFor="cloud-api-token" className="text-xs">
                API 访问令牌
              </Label>
              <Input
                id="cloud-api-token"
                type="password"
                autoComplete="off"
                className="font-mono text-xs"
                placeholder="tskey-api-..."
                value={draft.token}
                onChange={(e) =>
                  setDraft((c) => ({ ...c, token: e.target.value }))
                }
              />
            </div>
          ) : (
            <div className="grid gap-3 @xl/page:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="oauth-id" className="text-xs">
                  OAuth Client ID
                </Label>
                <Input
                  id="oauth-id"
                  className="font-mono text-xs"
                  placeholder="k..."
                  value={draft.clientId}
                  onChange={(e) =>
                    setDraft((c) => ({ ...c, clientId: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="oauth-secret" className="text-xs">
                  OAuth Client Secret
                </Label>
                <Input
                  id="oauth-secret"
                  type="password"
                  autoComplete="off"
                  className="font-mono text-xs"
                  placeholder="tskey-client-..."
                  value={draft.clientSecret}
                  onChange={(e) =>
                    setDraft((c) => ({ ...c, clientSecret: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="oauth-scopes" className="text-xs">
                  权限范围 Scopes（可选，空格分隔）
                </Label>
                <Input
                  id="oauth-scopes"
                  className="font-mono text-xs"
                  placeholder="all:write 或 devices:core acl"
                  value={draft.scopes}
                  onChange={(e) =>
                    setDraft((c) => ({ ...c, scopes: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="oauth-tags" className="text-xs">
                  绑定标签 Tags（可选，逗号分隔）
                </Label>
                <Input
                  id="oauth-tags"
                  className="font-mono text-xs"
                  placeholder="tag:server"
                  value={draft.tags}
                  onChange={(e) =>
                    setDraft((c) => ({ ...c, tags: e.target.value }))
                  }
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <InlineConfirmButton
              size="xs"
              variant="ghost"
              icon={<Trash2 />}
              label="清除本机已存凭据"
              confirmLabel="确认清除凭据"
              onConfirm={handleClear}
            />
            <Button
              size="sm"
              loading={testing}
              disabled={!ready}
              onClick={() => void handleVerifyAndSave()}
            >
              <ShieldCheck />
              验证连通并保存凭据
            </Button>
          </div>
        </CardContent>
      ) : null}
    </Card>
  );
}
