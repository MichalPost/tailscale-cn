import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { load } from "@tauri-apps/plugin-store";
import { check, type DownloadEvent } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isTauriRuntime, tsApi, type BuildMetadataView } from "@/lib/tailscale";
import {
  COLOR_THEME_STORAGE_KEY,
  isValidColorTheme,
  type ColorThemeId,
} from "@/lib/theme";

const STORE = "tailcn-settings.json";
let cachedBuildMeta: BuildMetadataView | null = null;

async function settings() {
  if (!isTauriRuntime()) return null;
  return load(STORE, { defaults: {}, autoSave: true });
}

export async function getBuildMetadata(): Promise<BuildMetadataView> {
  if (cachedBuildMeta) return cachedBuildMeta;
  if (isTauriRuntime()) {
    try {
      cachedBuildMeta = await tsApi.buildMetadata();
      return cachedBuildMeta;
    } catch {
      /* fallback below */
    }
  }
  return {
    appVersion: import.meta.env.VITE_APP_VERSION || "0.2.0",
    gitSha: (import.meta.env.VITE_GIT_SHA || "dev").slice(0, 9),
    buildDate: import.meta.env.VITE_BUILD_DATE || "dev",
    targetTriple: "web-preview",
    repoSlug: "MichalPost/tailscale-cn",
    bundledKernelVersion: import.meta.env.VITE_KERNEL_VERSION || "1.106.7",
    wintunVersion: "0.14.1",
  };
}

export async function safeOpenUrl(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error("仅允许打开 http:// 或 https:// 网页链接");
  }
  if (!isTauriRuntime()) {
    window.open(trimmed, "_blank", "noopener,noreferrer");
    return;
  }
  try {
    await tsApi.openUrl(trimmed);
  } catch {
    await openUrl(trimmed);
  }
}

export async function getStoredColorTheme(): Promise<ColorThemeId | null> {
  try {
    const s = await settings();
    if (!s) return null;
    const saved = await s.get<string>("colorTheme");
    return isValidColorTheme(saved) ? saved : null;
  } catch {
    return null;
  }
}

export async function setStoredColorTheme(id: ColorThemeId): Promise<void> {
  try {
    localStorage.setItem(COLOR_THEME_STORAGE_KEY, id);
  } catch {
    /* ignore storage error */
  }
  try {
    const s = await settings();
    await s?.set("colorTheme", id);
  } catch {
    /* ignore store error */
  }
}

export async function getStoredShortcutEnabled(): Promise<boolean> {
  try {
    const s = await settings();
    if (!s) return true;
    return (await s.get<boolean>("shortcutEnabled")) ?? true;
  } catch {
    return true;
  }
}

export async function setStoredShortcutEnabled(on: boolean): Promise<void> {
  try {
    const s = await settings();
    await s?.set("shortcutEnabled", on);
  } catch {
    /* ignore */
  }
}

export async function getAutostart(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await isEnabled();
  } catch {
    return false;
  }
}

export async function setAutostart(on: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  if (on) await enable();
  else await disable();
  const s = await settings();
  await s?.set("autostart", on);
}

export async function getNotifyEnabled(): Promise<boolean> {
  try {
    const s = await settings();
    if (!s) return false;
    return (await s.get<boolean>("notify")) ?? true;
  } catch {
    return false;
  }
}

export async function setNotifyEnabled(on: boolean): Promise<void> {
  const s = await settings();
  if (!s) return;
  await s.set("notify", on);
  if (on && isTauriRuntime()) {
    try {
      const granted = await isPermissionGranted();
      if (!granted) await requestPermission();
    } catch {
      /* ignore permission prompt error */
    }
  }
}

export async function getServeNames(): Promise<Record<string, string>> {
  try {
    const s = await settings();
    if (!s) return {};
    return (await s.get<Record<string, string>>("serveNames")) ?? {};
  } catch {
    return {};
  }
}

export async function setServeName(id: string, name: string): Promise<void> {
  const s = await settings();
  if (!s) return;
  const map = (await s.get<Record<string, string>>("serveNames")) ?? {};
  const n = name.trim();
  if (n) map[id] = n;
  else delete map[id];
  await s.set("serveNames", map);
}

export async function notify(title: string, body: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    if (!(await getNotifyEnabled())) return;
    let granted = await isPermissionGranted();
    if (!granted) {
      const p = await requestPermission();
      granted = p === "granted";
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    /* silent fallback */
  }
}

export async function pickFiles(): Promise<string[]> {
  if (!isTauriRuntime()) {
    throw new Error("文件选择器仅在桌面客户端窗口可用");
  }
  const selected = await open({
    multiple: true,
    directory: false,
    title: "选择要发送的文件",
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickDirectory(title = "选择文件夹"): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("目录选择器仅在桌面客户端窗口可用");
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title,
  });
  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

export async function pickSendFolder(): Promise<string | null> {
  return pickDirectory("选择要发送的文件夹（将自动打包为 .zip 传输）");
}

export function pathBaseName(p: string): string {
  const norm = p.replace(/\\/g, "/").replace(/\/+$/, "");
  const i = norm.lastIndexOf("/");
  return i >= 0 ? norm.slice(i + 1) : norm;
}

export async function pickSavePath(defaultPath?: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return save({ defaultPath, title: "保存到" });
}

export interface UpdateCheckResult {
  available: boolean;
  channel: "tauri-signed" | "github-release";
  version?: string;
  notes?: string;
  htmlUrl?: string;
  nsisUrl?: string;
  sha256Url?: string;
  install?: (onProgress?: (pct: number) => void) => Promise<void>;
}

/**
 * 双通道高韧性版本检查：
 * 1. 优先尝试 Tauri Updater 签名通道（latest.json，支持实时字节下载进度条与内嵌 NSIS 钩子热升级）。
 * 2. 若仓库尚未配置 TAURI_SIGNING_PRIVATE_KEY 导致无 latest.json，无缝降级至 Rust GitHub Release API 通道，
 *    自动识别最新安装包（过滤 oss-kernel-v* 内核资产池预发布标签）并提供一键直链下载与 SHA256 核验。
 */
export async function probeUpdate(): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    throw new Error("检查安装包更新仅在桌面客户端内可用");
  }

  try {
    const update = await check({ timeout: 6500 });
    if (update) {
      return {
        available: true,
        channel: "tauri-signed",
        version: update.version,
        notes: update.body || undefined,
        install: async (onProgress?: (pct: number) => void) => {
          let totalBytes = 0;
          let receivedBytes = 0;
          await update.downloadAndInstall((ev: DownloadEvent) => {
            if (ev.event === "Started") {
              totalBytes = ev.data.contentLength || 0;
              onProgress?.(2);
            } else if (ev.event === "Progress") {
              receivedBytes += ev.data.chunkLength;
              if (totalBytes > 0) {
                const pct = Math.min(99, Math.round((receivedBytes / totalBytes) * 100));
                onProgress?.(pct);
              }
            } else if (ev.event === "Finished") {
              onProgress?.(100);
            }
          });
          await relaunch();
        },
      };
    }
    return { available: false, channel: "tauri-signed" };
  } catch {
    const rel = await tsApi.checkGithubRelease();
    if (!rel.hasUpdate) {
      return {
        available: false,
        channel: "github-release",
        htmlUrl: rel.htmlUrl,
      };
    }
    return {
      available: true,
      channel: "github-release",
      version: rel.latestTag.replace(/^v/i, ""),
      notes: rel.notes || undefined,
      htmlUrl: rel.htmlUrl,
      nsisUrl: rel.nsisUrl || undefined,
      sha256Url: rel.sha256Url || undefined,
      install: async () => {
        await safeOpenUrl(rel.nsisUrl || rel.htmlUrl);
      },
    };
  }
}
