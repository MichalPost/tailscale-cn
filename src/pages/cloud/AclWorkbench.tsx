import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, RefreshCw, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cloudApi, type CloudCreds } from "@/lib/cloudApi";
import { AclVisualEditor } from "@/pages/cloud/AclVisualEditor";

type EditorMode = "visual" | "source";

export function AclWorkbench({ creds }: { creds: CloudCreds }) {
  const [mode, setMode] = useState<EditorMode>("visual");
  const [aclText, setAclText] = useState("");
  const [etag, setEtag] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const [previewType, setPreviewType] = useState<"user" | "ipport">("user");
  const [previewFor, setPreviewFor] = useState("");

  const [diagTitle, setDiagTitle] = useState("策略校验 / 预览输出");
  const [diagBody, setDiagBody] = useState("");
  const [diagErr, setDiagErr] = useState(false);

  const loadAcl = useCallback(async () => {
    setLoading(true);
    try {
      const [body, tag] = await cloudApi.getAcl(creds);
      setAclText(body);
      setEtag(tag);
      setDirty(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [creds]);

  useEffect(() => {
    void loadAcl();
  }, [loadAcl]);

  const handleValidate = async () => {
    setValidating(true);
    try {
      const out = await cloudApi.validateAcl(creds, aclText);
      setDiagTitle("云端策略语法校验通过");
      setDiagBody(out || "语法与引用完整性校验全部通过（0 错误）");
      setDiagErr(false);
      toast.success("策略语法校验通过");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setDiagTitle("策略校验未通过");
      setDiagBody(msg);
      setDiagErr(true);
      toast.error("策略存在语法或引用错误");
    } finally {
      setValidating(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const [saved, nextEtag] = await cloudApi.setAcl(creds, aclText, etag);
      setAclText(saved);
      setEtag(nextEtag);
      setDirty(false);
      toast.success("已通过 ETag 乐观锁安全发布访问控制策略");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setDiagTitle("发布策略失败");
      setDiagBody(msg);
      setDiagErr(true);
      toast.error(msg.slice(0, 160));
    } finally {
      setPublishing(false);
    }
  };

  const handlePreview = async () => {
    if (!previewFor.trim()) {
      toast.error("请先输入待模拟预览的成员邮箱或 IP:端口");
      return;
    }
    setPreviewing(true);
    try {
      const out = await cloudApi.previewAcl(
        creds,
        previewType,
        previewFor.trim(),
      );
      setDiagTitle(`云端命中预览 (${previewType}: ${previewFor.trim()})`);
      setDiagBody(out);
      setDiagErr(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setDiagTitle("云端命中预览报错");
      setDiagBody(msg);
      setDiagErr(true);
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>无损 HuJSON 访问控制策略工作台</CardTitle>
              {dirty ? (
                <Badge variant="warning">本地有未发布修改</Badge>
              ) : (
                <Badge variant="success">与云端同步</Badge>
              )}
              <Badge variant="info">无损注释 AST</Badge>
              {etag ? (
                <Badge variant="neutral" className="font-mono">
                  ETag: {etag.slice(0, 14)}
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <SegmentedControl
                ariaLabel="编辑模式"
                value={mode}
                options={[
                  { value: "visual", label: "图形编排" },
                  { value: "source", label: "HuJSON 源码" },
                ]}
                onChange={setMode}
              />
              <Button
                size="xs"
                variant="outline"
                loading={loading}
                onClick={() => void loadAcl()}
              >
                <RefreshCw />
                从云端重载
              </Button>
              <Button
                size="xs"
                variant="outline"
                loading={validating}
                onClick={() => void handleValidate()}
              >
                <CheckCircle2 />
                云端语法校验
              </Button>
              <Button
                size="xs"
                loading={publishing}
                onClick={() => void handlePublish()}
              >
                <UploadCloud />
                发布到云端
              </Button>
            </div>
          </div>
          <CardDescription>
            图形编排与 HuJSON 源码双向无损同步（保留全部行内注释）；发布自动附带{" "}
            <InlineCode>If-Match</InlineCode> ETag 乐观锁防并发冲突。
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {mode === "visual" ? (
            <AclVisualEditor
              text={aclText}
              disabled={loading || publishing}
              onChange={(next: string) => {
                setAclText(next);
                setDirty(true);
              }}
            />
          ) : (
            <Textarea
              className="min-h-96 font-mono text-xs leading-relaxed"
              spellCheck={false}
              value={aclText}
              onChange={(e) => {
                setAclText(e.target.value);
                setDirty(true);
              }}
            />
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
            <span className="text-xs font-medium text-muted-foreground">
              云端实时生效命中预览：
            </span>
            <Select
              value={previewType}
              onValueChange={(v: string) =>
                setPreviewType(v as "user" | "ipport")
              }
            >
              <SelectTrigger className="w-38 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="user">按成员邮箱 (user)</SelectItem>
                <SelectItem value="ipport">按目标 IP:端口</SelectItem>
              </SelectContent>
            </Select>
            <Input
              className="min-w-44 flex-1 max-w-xs font-mono text-xs"
              placeholder={
                previewType === "user"
                  ? "例如 alice@example.com"
                  : "例如 100.64.0.10:22"
              }
              value={previewFor}
              onChange={(e) => setPreviewFor(e.target.value)}
            />
            <Button
              size="xs"
              variant="outline"
              loading={previewing}
              onClick={() => void handlePreview()}
            >
              <Eye />
              云端模拟预览
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConsoleOutput
        title={diagTitle}
        value={diagBody}
        isError={diagErr}
        onClear={() => setDiagBody("")}
      />
    </div>
  );
}
