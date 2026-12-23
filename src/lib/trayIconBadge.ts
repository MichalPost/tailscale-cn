import { Image } from "@tauri-apps/api/image";
import { TrayIcon } from "@tauri-apps/api/tray";
import { isTauriRuntime } from "@/lib/tailscale";
import type { StatusView } from "@/lib/tailscaleTypes";

export type TrayBadgeMode = "direct" | "relay" | "pending" | "offline";

let lastAppliedMode: TrayBadgeMode | null = null;

/**
 * 根据组网运行态与直连/中继分布计算系统托盘动态徽标模式：
 * - direct: 运行中且无 DERP 中继瓶颈（翡翠绿）
 * - relay: 运行中但存在 DERP 中继链路（琥珀色提醒可切直连）
 * - pending: 启动中或等待浏览器身份登录（天青蓝）
 * - offline: 组网已断开或后台服务未运行（石板灰）
 */
export function computeTrayBadgeMode(status: StatusView | null): TrayBadgeMode {
  if (!status) return "offline";
  const st = status.backendState;
  if (st === "Running") {
    return status.pathSummary.derp > 0 ? "relay" : "direct";
  }
  if (st === "Starting" || st === "NeedsLogin" || st === "NeedsMachineAuth") {
    return "pending";
  }
  return "offline";
}

function renderTrayMeshRgba(mode: TrayBadgeMode): Uint8Array | null {
  if (typeof document === "undefined") return null;
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  // 圆角深色底座（同时兼容 Windows 11 深色与浅色任务栏，确保高对比清晰度）
  const pad = 2;
  const box = size - pad * 2;
  const r = 7.5;
  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.arcTo(pad + box, pad, pad + box, pad + box, r);
  ctx.arcTo(pad + box, pad + box, pad, pad + box, r);
  ctx.arcTo(pad, pad + box, pad, pad, r);
  ctx.arcTo(pad, pad, pad + box, pad, r);
  ctx.closePath();

  ctx.fillStyle = mode === "offline" ? "#1e293b" : "#0f172a";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle =
    mode === "direct"
      ? "rgba(16, 185, 129, 0.55)"
      : mode === "relay"
        ? "rgba(245, 158, 11, 0.55)"
        : mode === "pending"
          ? "rgba(56, 189, 248, 0.55)"
          : "rgba(148, 163, 184, 0.35)";
  ctx.stroke();

  // 3x3 零信任组网点阵（T 字核心节点高亮，其余节点半透明呼应）
  const coords = [9, 15.5, 22];
  const activeMask = [
    [true, true, true],
    [false, true, false],
    [false, true, false],
  ];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      if (row === 2 && col === 2) continue; // 右下角预留给动态状态指示球
      const isCore = activeMask[row]?.[col] ?? false;
      ctx.beginPath();
      ctx.arc(coords[col], coords[row], isCore ? 2.15 : 1.55, 0, Math.PI * 2);
      if (mode === "offline") {
        ctx.fillStyle = isCore
          ? "rgba(203, 213, 225, 0.72)"
          : "rgba(148, 163, 184, 0.25)";
      } else {
        ctx.fillStyle = isCore
          ? "#f8fafc"
          : "rgba(148, 163, 184, 0.38)";
      }
      ctx.fill();
    }
  }

  // 右下角抗锯齿状态呼吸球（带深色隔离描边）
  const bx = 24.5;
  const by = 24.5;
  ctx.beginPath();
  ctx.arc(bx, by, 5.6, 0, Math.PI * 2);
  ctx.fillStyle = "#090d16";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(bx, by, 4.1, 0, Math.PI * 2);
  ctx.fillStyle =
    mode === "direct"
      ? "#10b981"
      : mode === "relay"
        ? "#f59e0b"
        : mode === "pending"
          ? "#38bdf8"
          : "#64748b";
  ctx.fill();

  const imgData = ctx.getImageData(0, 0, size, size);
  return new Uint8Array(imgData.data.buffer);
}

/**
 * 仅在状态模式发生切换时重绘 32x32 矢量网格托盘图标，常规轮询零开销。
 */
export async function syncDynamicTrayIcon(
  status: StatusView | null,
): Promise<void> {
  if (!isTauriRuntime()) return;
  const mode = computeTrayBadgeMode(status);
  if (mode === lastAppliedMode) return;

  const rgba = renderTrayMeshRgba(mode);
  if (!rgba) return;

  try {
    const tray = await TrayIcon.getById("main-tray");
    if (!tray) return;
    const icon = await Image.new(rgba, 32, 32);
    await tray.setIcon(icon);
    lastAppliedMode = mode;
  } catch {
    /* ignore icon update errors on restricted shells */
  }
}
