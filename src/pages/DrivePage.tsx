import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Edit3,
  FolderOpen,
  HardDrive,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pathBaseName, pickDirectory } from "@/lib/desktop";
import { copyText } from "@/lib/errorReport";
import {
  tsApi,
  type DriveShareView,
  type StatusView,
} from "@/lib/tailscale";

const SHARE_NAME_RE = /^[a-z_ ()]+$/;
const WEBDAV_ROOT = "http://100.100.100.100:8080";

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
}: {
  status: StatusView | null;
  busy: boolean;
}) {
  const [shares, setShares] = useState<DriveShareView[]>([]);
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

  const loadShares = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const list = await tsApi.driveList();
      setShares(list);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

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
    if (!trimmedName || !dir.trim()) return;
    if (!SHARE_NAME_RE.test(trimmedName)) {
      toast.error("共享名称仅允许小写英文字母、下划线、空格与圆括号");
      return;
    }
    setSubmitting(true);
    try {
      await tsApi.driveShare(trimmedName, dir.trim());
      toast.success(`已共享文件夹「${trimmedName}」`);
      setName("");
      setDir("");
      await loadShares();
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
      await loadShares();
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
      await loadShares();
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

  return (
    <PageContainer>
      <PageHeader
        title="共享网盘"
        badge={<Badge variant="info">Taildrive WebDAV</Badge>}
        description="通过 LocalAPI 与 CLI 双通道将本机目录挂载为组网 WebDAV 共享盘，组网内授权设备无需公网暴露即可按需读写。"
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={loading}
            onClick={() => void loadShares()}
          >
            <RefreshCw />
            刷新列表
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>新建共享目录</CardTitle>
          <CardDescription>
            遵循 Tailscale 内核校验规范（ErrInvalidShareName），共享名仅支持小写英文字母{" "}
            <code className="rounded bg-muted px-1 font-mono">a-z</code>、下划线{" "}
            <code className="rounded bg-muted px-1 font-mono">_</code>、空格与圆括号。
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
                  type="button"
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
            <p className="text-xs text-destructive">
              共享名称格式不合法：仅允许小写字母 a-z、下划线 _、空格与 ()，不支持大写字母、数字或中文。建议改为{" "}
              <button
                type="button"
                className="cursor-pointer font-mono underline"
                onClick={() => setName(sanitizeShareCandidate(trimmedName))}
              >
                {sanitizeShareCandidate(trimmedName)}
              </button>
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              loading={submitting}
              disabled={
                busy ||
                submitting ||
                !trimmedName ||
                !dir.trim() ||
                nameInvalid
              }
              onClick={() => void handleCreate()}
            >
              <Plus />
              添加共享目录
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>已生效的共享列表</CardTitle>
            <Badge variant="neutral">{shares.length} 项</Badge>
          </div>
          <CardDescription>
            其他设备访问固定网关 <code className="font-mono">{WEBDAV_ROOT}</code> 即可挂载。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {loadErr ? (
            <div className="rounded-md border border-destructive/35 bg-destructive-subtle/40 px-3 py-2 text-xs text-destructive">
              读取共享列表失败：{loadErr}
            </div>
          ) : null}

          {shares.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
              当前尚未配置任何 Taildrive 共享目录。
            </div>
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
                            type="button"
                            size="xs"
                            disabled={submitting}
                            onClick={() => void handleRename(s.name)}
                          >
                            <Check />
                            保存
                          </Button>
                          <Button
                            type="button"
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
                    <p
                      className="truncate font-mono text-[11px] text-muted-foreground"
                      title={s.path}
                    >
                      {s.path}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void copyQuick(shareUrl, "该目录 WebDAV 链接")}
                    >
                      <Copy />
                      复制 WebDAV 地址
                    </Button>
                    {!isRenaming ? (
                      <Button
                        type="button"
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

      <Card>
        <CardHeader>
          <CardTitle>访问方式与权限策略要求</CardTitle>
          <CardDescription>
            Taildrive 默认受零信任策略保护，需在「云端管理 → 访问控制策略」满足两项配置方可互通：
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-muted-foreground">
          <ul className="list-disc space-y-1.5 pl-4 leading-relaxed">
            <li>
              在 <code className="font-mono text-foreground">nodeAttrs</code> 中为共享端授予{" "}
              <code className="font-mono text-foreground">drive:share</code>，为访问端授予{" "}
              <code className="font-mono text-foreground">drive:access</code>，并在{" "}
              <code className="font-mono text-foreground">grants</code> 中放行对应共享授权。
            </li>
            <li>
              Windows 资源管理器挂载本机或远端 Taildrive 网盘命令（确保系统{" "}
              <code className="font-mono text-foreground">WebClient</code> 服务已启动）：
            </li>
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground">
            <span>net use Z: {WEBDAV_ROOT}</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                void copyQuick(`net use Z: ${WEBDAV_ROOT}`, "Windows 映射盘符命令")
              }
            >
              <Copy />
              复制挂载命令
            </Button>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
