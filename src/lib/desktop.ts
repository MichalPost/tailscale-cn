import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { open, save } from "@tauri-apps/plugin-dialog";
import { load } from "@tauri-apps/plugin-store";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

const STORE = "tailcn-settings.json";

async function settings() {
  return load(STORE, { defaults: {}, autoSave: true });
}

export async function getAutostart(): Promise<boolean> {
  try {
    return await isEnabled();
  } catch {
    return false;
  }
}

export async function setAutostart(on: boolean): Promise<void> {
  if (on) await enable();
  else await disable();
  const s = await settings();
  await s.set("autostart", on);
}

export async function getNotifyEnabled(): Promise<boolean> {
  const s = await settings();
  return (await s.get<boolean>("notify")) ?? true;
}

export async function setNotifyEnabled(on: boolean): Promise<void> {
  const s = await settings();
  await s.set("notify", on);
}

/** Friendly names for Serve mappings (Tailscale has no name field). */
export async function getServeNames(): Promise<Record<string, string>> {
  const s = await settings();
  return (await s.get<Record<string, string>>("serveNames")) ?? {};
}

export async function setServeName(id: string, name: string): Promise<void> {
  const s = await settings();
  const map = (await s.get<Record<string, string>>("serveNames")) ?? {};
  const n = name.trim();
  if (n) map[id] = n;
  else delete map[id];
  await s.set("serveNames", map);
}

export async function notify(title: string, body: string) {
  if (!(await getNotifyEnabled())) return;
  let granted = await isPermissionGranted();
  if (!granted) {
    const p = await requestPermission();
    granted = p === "granted";
  }
  if (granted) {
    sendNotification({ title, body });
  }
}

export async function pickFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true,
    directory: false,
    title: "选择要发送的文件",
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickDirectory(title = "选择文件夹"): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title,
  });
  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

/** LocalSend-style: pick a folder to send (Taildrop accepts directory paths). */
export async function pickSendFolder(): Promise<string | null> {
  return pickDirectory("选择要发送的文件夹");
}

export function pathBaseName(p: string) {
  const norm = p.replace(/\\/g, "/");
  const i = norm.lastIndexOf("/");
  return i >= 0 ? norm.slice(i + 1) : norm;
}

export async function pickSavePath(defaultPath?: string): Promise<string | null> {
  return save({ defaultPath, title: "保存到" });
}

export async function checkForUpdate(): Promise<string> {
  try {
    const update = await check();
    if (!update) return "当前已是最新版本";
    await update.downloadAndInstall();
    await relaunch();
    return `已更新到 ${update.version}，正在重启…`;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
