import { Sparkles } from "lucide-react";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
import { Badge } from "@/components/ui/badge";

export interface ServePresetItem {
  label: string;
  port: string;
  path: string;
  desc: string;
}

const SERVE_PRESETS: ReadonlyArray<ServePresetItem> = [
  { label: "Ollama 大模型", port: "11434", path: "/", desc: "本地 LLM 推理 API" },
  { label: "Open WebUI", port: "8080", path: "/", desc: "AI 对话前端面板" },
  { label: "ComfyUI 绘图", port: "8188", path: "/", desc: "节点式图像工作流" },
  { label: "Vite 开发服", port: "5173", path: "/", desc: "前端热更新预览" },
  { label: "Next.js / Web", port: "3000", path: "/", desc: "全栈 Web 应用" },
  { label: "JupyterLab", port: "8888", path: "/", desc: "量化与数据科学笔记" },
  { label: "Code-Server", port: "8443", path: "/", desc: "浏览器 VS Code" },
  { label: "Syncthing", port: "8384", path: "/", desc: "双向同步管理台" },
];

export function ServePresetsBar({
  currentTarget,
  onApplyPreset,
}: {
  currentTarget: string;
  onApplyPreset: (preset: ServePresetItem) => void;
}) {
  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-muted/25 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Sparkles className="size-3.5 shrink-0 text-primary" />
          常用 AI 与开发服务一键模板
        </span>
        <Badge variant="neutral">点击快速填入目标端口</Badge>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SERVE_PRESETS.map((p) => {
          const active = currentTarget.trim() === p.port;
          return (
            <SurfaceAction
              key={p.port + p.label}
              hint={`${p.desc}（转发至 127.0.0.1:${p.port}）`}
              onClick={() => onApplyPreset(p)}
              className={
                active
                  ? "inline-flex items-center gap-1.5 rounded-md border border-primary bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground"
                  : "inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-muted"
              }
            >
              <span>{p.label}</span>
              <span className="font-mono text-[11px] text-primary tabular-nums">
                :{p.port}
              </span>
            </SurfaceAction>
          );
        })}
      </div>
    </div>
  );
}
