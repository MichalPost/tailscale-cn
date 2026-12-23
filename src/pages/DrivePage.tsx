import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/console/ActionPrimitives";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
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
import { Hint } from "@/components/ui/tooltip";
import { pathBaseName, pickDirectory, safeOpenUrl } from "@/lib/desktop";
import { copyText } from "@/lib/errorReport";
import type { PageId } from "@/lib/pages";
import {
  tsApi,
  type DriveMountsOverview,
  type DriveShareView,
  type StatusView,
  type WebClientStatus,
} from "@/lib/tailscale";
import { DriveMountCard } from "@/pages/drive/DriveMountCard";

const SHARE_NAME_RE = /^[a-z_ ()]+$/;
const WEBDAV_ROOT = "http://100.100.100.100:8080";
const TAILDRIVE_ACL_SNIPPET = `{
  "nodeAttrs": [
    {
      "target": ["autogroup:member"],
      "attr": ["drive:share", "drive:access"]
    }
  ],
  "grants": [
    {
      "src": ["autogroup:member"],
      "dst": ["autogroup:member"],
      "app": {
        "tailscale.com/cap/drive": [
          { "shares": ["*"], "access": "rw" }
        ]
      }
    }
  ]
}`;

function sanitizeShareCandidate(raw: string): string {
  const ascii = raw
    .toLowerCase()
    .replace(/[^a-z_ ()]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return ascii || "shared_docs";
}

export function DrivePage({
  status,
  busy,
  onNavigate,
}: {
  status: StatusView | null;
  busy: boolean;
  onNavigate?: (page: PageId) => void;
}) {
  const [shares, setShares] = useState<DriveShareView[]>([]);
  const [mountsInfo, setMountsInfo] = useState<DriveMountsOverview | null>(null);
  const [webclient, setWebclient] = useState<WebClientStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [dir, setDir] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const tailnetSegment = useMemo(() => {
    const sfx = status?.magicDnsSuffix?.trim();
    return sfx || "<你的组网域名>";
  }, [status?.magicDnsSuffix]);

  const reloadAll = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const [list, wc, mnt] = await Promise.all([
        tsApi.driveList(),
        tsApi.webclientStatus().catch(() => null),
        tsApi.driveMounts().catch(() => null),
      ]);
      setShares(list);
      if (wc) setWebclient(wc);
      if (mnt) setMountsInfo(mnt);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  const trimmedName = name.trim();
  const nameInvalid =
    trimmedName.length > 0 && !SHARE_NAME_RE.test(trimmedName);

  const handleBrowse = async () => {
    try {
      const picked = await pickDirectory("选择要共享到 Taildrive 的本地文件夹");
      if (!picked) return;
      setDir(picked);
      if (!name.trim()) {
        setName(sanitizeShareCandidate(pathBaseName(picked)));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCreate = async () => {
    if (!trimmedName || !dir.trim() || !SHARE_NAME_RE.test(trimmedName)) return;
    setSubmitting(true);
    try {
      await tsApi.driveShare(trimmedName, dir.trim());
      toast.success(`已共享文件夹「${trimmedName}」`);
      setName("");
      setDir("");
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRename = async (oldName: string) => {
    const next = renameDraft.trim();
    if (!next || next === oldName) {
      setRenamingKey(null);
      return;
    }
    if (!SHARE_NAME_RE.test(next)) {
      toast.error("新共享名称仅允许小写英文字母 (a-z)、下划线 (_)、空格与圆括号");
      return;
    }
    setSubmitting(true);
    try {
      await tsApi.driveRename(oldName, next);
      toast.success(`已重命名为「${next}」`);
      setRenamingKey(null);
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnshare = async (shareName: string) => {
    setSubmitting(true);
    try {
      await tsApi.driveUnshare(shareName);
      toast.success(`已停止共享「${shareName}」`);
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const copyQuick = async (text: string, label: string) => {
    if (await copyText(text)) toast.success(`已复制${label}`);
    else toast.error("复制失败");
  };

  const isAclDisabled = Boolean(
    loadErr && /drive:share|taildrive sharing not enabled/i.test(loadErr),
  );

  return (
    <PageContainer>
      <PageHeader
        title="共享网盘 (Taildrive)"
        badge={<Badge variant="info">一键本地盘符挂载 + WebDAV</Badge>}
        description="将组网内跨设备共享目录一键映射为 Windows 本地驱动器盘符（Z:~M:），并自动诊断修复 Windows WebClient 服务注册表限制。"
        actions={
          <Button
            size="sm"
            variant="outline"
            loading={loading}
            onClick={() => void reloadAll()}
          >
            <RefreshCw />
            刷新状态
          </Button>
        }
      />

      <DriveMountCard
        tailnetSegment={tailnetSegment}
        webclient={webclient}
        mountsInfo={mountsInfo}
        busy={busy}
        onReload={reloadAll}
      />

      <Card>
        <CardHeader>
          <CardTitle>将本机目录发布至共享网盘</CardTitle>
          <CardDescription>
            共享名遵循内核规范，支持小写英文字母 <InlineCode>a-z</InlineCode>、下划线{" "}
            <InlineCode>_</InlineCode>、空格与圆括号。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 @md/page:grid-cols-[220px_1fr]">
            <div className="space-y-1.5">
              <Label htmlFor="drive-name" className="text-xs">
                共享名称
              </Label>
              <Input
                id="drive-name"
                className="font-mono text-xs"
                placeholder="例如 project_docs"
                value={name}
                aria-invalid={nameInvalid}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="drive-dir" className="text-xs">
                本机目录绝对路径
              </Label>
              <div className="flex gap-2">
                <Input
                  id="drive-dir"
                  className="flex-1 font-mono text-xs"
                  placeholder="例如 D:\Workspace\Shared"
                  value={dir}
                  onChange={(e) => setDir(e.target.value)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleBrowse()}
                >
                  <FolderOpen />
                  选择目录
                </Button>
              </div>
            </div>
          </div>

          {nameInvalid ? (
            <div className="flex flex-wrap items-center gap-1 text-xs text-destructive">
              <span>仅允许小写字母 a-z、下划线 _、空格与 ()。建议一键规范化为：</span>
              <Button
                size="xs"
                variant="link"
                className="h-5 px-1 font-mono"
                onClick={() => setName(sanitizeShareCandidate(trimmedName))}
              >
                {sanitizeShareCandidate(trimmedName)}
              </Button>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button
              size="sm"
              loading={submitting}
              disabled={busy || submitting || !trimmedName || !dir.trim() || nameInvalid}
              onClick={() => void handleCreate()}
            >
              <Plus />
              发布共享目录
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>本机已发布的共享列表</CardTitle>
            <Badge variant="neutral">{shares.length} 项</Badge>
          </div>
          <CardDescription>
            其他设备访问网关 <InlineCode>{WEBDAV_ROOT}</InlineCode>{" "}
            或使用上方盘符映射即可直接读写（可在「云端管理 → 无损策略工作台」一键注入 Taildrive 预设策略）。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {loadErr ? (
            isAclDisabled ? (
              <div className="space-y-2.5 rounded-lg border border-warning/40 bg-warning-subtle/60 px-3.5 py-3 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    尚未在组网云端 ACL 中开启 Taildrive 共享网盘权限
                  </p>
                  <p className="leading-relaxed text-muted-foreground">
                    这是 Tailscale 默认的云端策略限制（并非本机故障）。需在 ACL 策略的{" "}
                    <InlineCode>nodeAttrs</InlineCode> 中为成员添加{" "}
                    <InlineCode>drive:share</InlineCode> 与{" "}
                    <InlineCode>drive:access</InlineCode>，并配置{" "}
                    <InlineCode>tailscale.com/cap/drive</InlineCode> 读写授权。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onNavigate ? (
                    <Button
                      size="xs"
                      onClick={() => onNavigate("cloud")}
                    >
                      前往「云端管理」一键开通
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      void safeOpenUrl("https://login.tailscale.com/admin/acls").catch(
                        (e) => toast.error(e instanceof Error ? e.message : String(e)),
                      )
                    }
                  >
                    <ExternalLink />
                    打开官方 ACL 策略页
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      void copyQuick(TAILDRIVE_ACL_SNIPPET, "Taildrive ACL 策略片段")
                    }
                  >
                    <Copy />
                    复制 ACL 片段
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-destructive/35 bg-destructive-subtle/40 px-3 py-2 text-xs text-destructive">
                读取共享列表失败：{loadErr}
              </div>
            )
          ) : null}

          {shares.length === 0 ? (
            <EmptyState
              icon={<HardDrive className="size-4" />}
              title="本机当前尚未发布任何共享目录"
              description="在上方选择本地文件夹并指定共享名称即可发布至组网。"
            />
          ) : (
            shares.map((s) => {
              const isRenaming = renamingKey === s.name;
              const shareUrl = `${WEBDAV_ROOT}/${tailnetSegment}/${status?.selfHost || "<本机设备名>"}/${encodeURIComponent(s.name)}`;
              return (
                <div
                  key={s.name}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <HardDrive className="size-3.5 shrink-0 text-primary" />
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5">
                          <Input
                            className="h-7 w-44 font-mono text-xs"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleRename(s.name);
                              if (e.key === "Escape") setRenamingKey(null);
                            }}
                          />
                          <Button
                            size="xs"
                            disabled={submitting}
                            onClick={() => void handleRename(s.name)}
                          >
                            <Check />
                            保存
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => setRenamingKey(null)}
                          >
                            取消
                          </Button>
                        </div>
                      ) : (
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {s.name}
                        </span>
                      )}
                      {s.asUser ? (
                        <Badge variant="neutral">身份：{s.asUser}</Badge>
                      ) : null}
                    </div>
                    <Hint content={s.path}>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {s.path}
                      </p>
                    </Hint>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        tsApi
                          .quickConnect("explorer", s.path)
                          .catch((e) =>
                            toast.error(e instanceof Error ? e.message : String(e)),
                          );
                      }}
                    >
                      <ExternalLink />
                      打开目录
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void copyQuick(shareUrl, "该目录 WebDAV 链接")}
                    >
                      <Copy />
                      复制地址
                    </Button>
                    {!isRenaming ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={submitting}
                        onClick={() => {
                          setRenamingKey(s.name);
                          setRenameDraft(s.name);
                        }}
                      >
                        <Edit3 />
                        重命名
                      </Button>
                    ) : null}
                    <InlineConfirmButton
                      size="xs"
                      variant="ghost"
                      icon={<Trash2 />}
                      label="取消共享"
                      confirmLabel="确认移除"
                      disabled={submitting}
                      onConfirm={() => handleUnshare(s.name)}
                    />
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
