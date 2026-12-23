import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { load } from "@tauri-apps/plugin-store";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isTauriRuntime } from "@/lib/tailscale";
import {
  COLOR_THEME_STORAGE_KEY,
  isValidColorTheme,
  type ColorThemeId,
} from "@/lib/theme";

const STORE = "tailcn-settings.json";

async function settings() {
  if (!isTauriRuntime()) return null;
  return load(STORE, { defaults: {}, autoSave: true });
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
  await openUrl(trimmed);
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
  version?: string;
  notes?: string;
  install?: () => Promise<void>;
}

/** 先检查更新并返回元信息，由用户点击确认后再下载重启（绝不静默强行重启）。 */
export async function probeUpdate(): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    throw new Error("检查安装包更新仅在桌面客户端内可用");
  }
  const update = await check();
  if (!update) {
    return { available: false };
  }
  return {
    available: true,
    version: update.version,
    notes: update.body || undefined,
    install: async () => {
      await update.downloadAndInstall();
      await relaunch();
    },
  };
}
