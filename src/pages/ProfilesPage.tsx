import { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw, Trash2, UserCheck, UserPlus } from "lucide-react";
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
import { tsApi, type ProfileView } from "@/lib/tailscale";

export function ProfilesPage({
  busy,
  onAfterSwitch,
  onGoLogin,
}: {
  busy: boolean;
  onAfterSwitch: () => void;
  onGoLogin?: () => void;
}) {
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const list = await tsApi.listProfiles();
      setProfiles(list);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const handleSwitch = async (p: ProfileView) => {
    setActingId(p.id);
    try {
      await tsApi.switchProfile(p.id);
      toast.success(`已切换至账号档案「${p.nickname || p.account || p.id}」`);
      await loadProfiles();
      onAfterSwitch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setActingId(null);
    }
  };

  const handleRemove = async (p: ProfileView) => {
    setActingId(p.id);
    try {
      await tsApi.removeProfile(p.id);
      toast.success(`已移除账号档案「${p.nickname || p.account || p.id}」`);
      await loadProfiles();
      onAfterSwitch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setActingId(null);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="多账号切换"
        badge={<Badge variant="neutral">{profiles.length} 个档案</Badge>}
        description="在本机保存并快速切换多个组网身份（如公司工作网、个人家庭网或自建 Headscale 网络），无需重复扫码登录。"
        actions={
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void loadProfiles()}
            >
              <RefreshCw />
              刷新档案
            </Button>
            {onGoLogin ? (
              <Button type="button" size="sm" onClick={onGoLogin}>
                <UserPlus />
                登录新账号
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>已保存的本机账号档案</CardTitle>
          <CardDescription>
            切换档案后本机虚拟网卡 IP 与在线设备列表将自动切换至目标组网；可在「偏好设置」中为当前档案设置易读昵称。
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {loadErr ? (
            <div className="rounded-md border border-destructive/35 bg-destructive-subtle/40 px-3 py-2 text-xs text-destructive">
              读取多账号列表失败：{loadErr}
            </div>
          ) : null}

          {!loading && profiles.length === 0 && !loadErr ? (
            <div className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
              当前尚未保存任何账号档案。请点击右上角「登录新账号」完成首次绑定。
            </div>
          ) : (
            profiles.map((p) => {
              const title = p.nickname || p.account || p.tailnet || `档案 ${p.id}`;
              const isBusy = busy || actingId !== null;
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <UserCheck className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate text-xs font-semibold text-foreground">
                        {title}
                      </span>
                      {p.selected ? (
                        <Badge variant="success">
                          <Check className="size-3" />
                          当前生效
                        </Badge>
                      ) : null}
                      <Badge variant="neutral" className="font-mono">
                        ID: {p.id}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      账号：{p.account || "—"} · 组网：{p.tailnet || "—"}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {!p.selected ? (
                      <Button
                        type="button"
                        size="xs"
                        loading={actingId === p.id}
                        disabled={isBusy}
                        onClick={() => void handleSwitch(p)}
                      >
                        切换至此档案
                      </Button>
                    ) : null}
                    <InlineConfirmButton
                      size="xs"
                      variant="ghost"
                      icon={<Trash2 />}
                      label="移除"
                      confirmLabel="确认移除档案"
                      disabled={isBusy || p.selected}
                      onConfirm={() => handleRemove(p)}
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
