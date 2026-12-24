//! 本机组网与桌面能力 IPC 命令薄封装层（≤320 行）。

pub mod cloud;
pub mod system;
pub use cloud::*;
pub use system::*;

use crate::tailscale::{
    self, DriveShareView, IpForwardHint, KernelInfo, LockGuide, LoginResultView, PingResultView,
    ProfileView, ServeStatusView, StatusView, WaitingFileView,
};
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut};

pub fn default_toggle_shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::ALT | Modifiers::SHIFT), Code::KeyT)
}

#[tauri::command]
pub async fn ts_probe() -> Result<String, String> {
    tailscale::probe().await
}

#[tauri::command]
pub async fn ts_status() -> Result<StatusView, String> {
    tailscale::get_status().await
}

#[tauri::command]
pub async fn ts_set_running(want: bool) -> Result<String, String> {
    tailscale::set_running(want).await
}

#[tauri::command]
pub async fn ts_set_pref(flag: String, value: bool) -> Result<String, String> {
    tailscale::set_pref(&flag, value).await
}

#[tauri::command]
pub async fn ts_set_string_pref(flag: String, value: String) -> Result<String, String> {
    tailscale::set_string_pref(&flag, value).await
}

#[tauri::command]
pub async fn ts_set_exit_node(target: Option<String>) -> Result<String, String> {
    tailscale::set_exit_node(target).await
}

#[tauri::command]
pub async fn ts_ping(target: String) -> Result<String, String> {
    tailscale::ping_peer(&target).await
}

#[tauri::command]
pub async fn ts_ping_detailed(target: String) -> Result<PingResultView, String> {
    tailscale::ping_peer_detailed(&target).await
}

pub fn open_browser_url(url: &str) -> Result<(), String> {
    let clean = url.trim();
    if !(clean.starts_with("http://") || clean.starts_with("https://")) {
        return Err("仅允许打开 http:// 或 https:// 网页链接".into());
    }
    if clean.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("链接包含非法空白或控制字符".into());
    }
    #[cfg(windows)]
    {
        if crate::tailscale::cli::hidden_std_command("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", clean])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
    }
    tauri_plugin_opener::open_url(clean, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn ts_open_url(url: String) -> Result<(), String> {
    open_browser_url(&url)
}

#[tauri::command]
pub async fn ts_login(login_server: Option<String>) -> Result<LoginResultView, String> {
    let out = tailscale::login(login_server).await?;
    if out.starts_with("http://") || out.starts_with("https://") {
        return match open_browser_url(&out) {
            Ok(()) => Ok(LoginResultView {
                message: "已在系统浏览器打开身份验证页，完成登录后本机将自动加入组网。".into(),
                auth_url: out,
                browser_opened: true,
                already_logged_in: false,
            }),
            Err(e) => Ok(LoginResultView {
                message: format!(
                    "已生成登录链接，但自动唤起浏览器失败（{e}）。请点击下方按钮打开或复制链接。"
                ),
                auth_url: out,
                browser_opened: false,
                already_logged_in: false,
            }),
        };
    }
    Ok(LoginResultView {
        already_logged_in: out.starts_with("已登录"),
        message: out,
        auth_url: String::new(),
        browser_opened: false,
    })
}

#[tauri::command]
pub async fn ts_force_reauth(login_server: Option<String>) -> Result<LoginResultView, String> {
    let out = tailscale::force_reauth(login_server).await?;
    if out.starts_with("http://") || out.starts_with("https://") {
        return match open_browser_url(&out) {
            Ok(()) => Ok(LoginResultView {
                message: "已在系统浏览器打开重新验证页面，完成后本机将自动更新会话。".into(),
                auth_url: out,
                browser_opened: true,
                already_logged_in: false,
            }),
            Err(e) => Ok(LoginResultView {
                message: format!(
                    "已生成重新验证链接，但自动唤起浏览器失败（{e}）。请点击下方按钮打开或复制链接。"
                ),
                auth_url: out,
                browser_opened: false,
                already_logged_in: false,
            }),
        };
    }
    Ok(LoginResultView {
        already_logged_in: out.starts_with("已登录"),
        message: out,
        auth_url: String::new(),
        browser_opened: false,
    })
}

#[tauri::command]
pub async fn ts_logout() -> Result<String, String> {
    tailscale::logout().await
}

#[tauri::command]
pub async fn ts_version() -> Result<String, String> {
    tailscale::version().await
}

#[tauri::command]
pub async fn ts_netcheck() -> Result<String, String> {
    tailscale::netcheck().await
}

#[tauri::command]
pub async fn ts_exit_node_suggest() -> Result<String, String> {
    tailscale::exit_node_suggest().await
}

#[tauri::command]
pub async fn ts_exit_node_list() -> Result<String, String> {
    tailscale::exit_node_list().await
}

#[tauri::command]
pub async fn ts_file_targets() -> Result<String, String> {
    tailscale::file_targets().await
}

#[tauri::command]
pub async fn ts_waiting_files() -> Result<Vec<WaitingFileView>, String> {
    tailscale::waiting_files().await
}

#[tauri::command]
pub fn ts_default_download_dir() -> String {
    tailscale::default_download_dir()
}

#[tauri::command]
pub async fn ts_file_send(paths: Vec<String>, target: String) -> Result<String, String> {
    tailscale::file_send(paths, target).await
}

#[tauri::command]
pub async fn ts_file_receive(dir: String, conflict: Option<String>) -> Result<String, String> {
    tailscale::file_receive(dir, conflict).await
}

#[tauri::command]
pub async fn ts_serve_status() -> Result<ServeStatusView, String> {
    tailscale::serve_status().await
}

#[tauri::command]
pub async fn ts_serve_set(target: String, funnel: bool) -> Result<String, String> {
    tailscale::serve_set(target, funnel).await
}

#[tauri::command]
pub async fn ts_serve_publish(
    target: String,
    path: String,
    funnel: bool,
    listen_port: Option<String>,
    protocol: Option<String>,
) -> Result<String, String> {
    tailscale::serve_publish(target, path, funnel, listen_port, protocol).await
}

#[tauri::command]
pub async fn ts_serve_remove(
    listen_port: String,
    protocol: String,
    path: String,
    funnel: bool,
) -> Result<String, String> {
    tailscale::serve_remove(listen_port, protocol, path, funnel).await
}

#[tauri::command]
pub async fn ts_serve_reset(funnel: bool) -> Result<String, String> {
    tailscale::serve_reset(funnel).await
}

#[tauri::command]
pub async fn ts_kernel_info() -> KernelInfo {
    tailscale::kernel_info().await
}

#[tauri::command]
pub async fn ts_ensure_kernel() -> Result<String, String> {
    tailscale::ensure_kernel().await
}

#[tauri::command]
pub async fn ts_wake_kernel() -> Result<String, String> {
    tailscale::wake_kernel().await
}

#[tauri::command]
pub async fn ts_stop_kernel() -> Result<String, String> {
    tailscale::stop_kernel().await
}

#[tauri::command]
pub async fn ts_list_profiles() -> Result<Vec<ProfileView>, String> {
    tailscale::list_profiles().await
}

#[tauri::command]
pub async fn ts_switch_profile(id: String) -> Result<String, String> {
    tailscale::switch_profile(id).await
}

#[tauri::command]
pub async fn ts_remove_profile(id: String) -> Result<String, String> {
    tailscale::remove_profile(id).await
}

#[tauri::command]
pub async fn ts_drive_list() -> Result<Vec<DriveShareView>, String> {
    tailscale::drive_list().await
}

#[tauri::command]
pub async fn ts_drive_share(name: String, path: String) -> Result<String, String> {
    tailscale::drive_share(name, path).await
}

#[tauri::command]
pub async fn ts_drive_unshare(name: String) -> Result<String, String> {
    tailscale::drive_unshare(name).await
}

#[tauri::command]
pub async fn ts_drive_rename(old_name: String, new_name: String) -> Result<String, String> {
    tailscale::drive_rename(old_name, new_name).await
}

#[tauri::command]
pub async fn ts_lock_status() -> Result<String, String> {
    tailscale::lock_status().await
}

#[tauri::command]
pub async fn ts_lock_guide() -> LockGuide {
    tailscale::lock_guide().await
}

#[tauri::command]
pub async fn ts_ip_addrs() -> Result<String, String> {
    tailscale::ip_addrs().await
}

#[tauri::command]
pub async fn ts_whois(target: String) -> Result<String, String> {
    tailscale::whois(target).await
}

#[tauri::command]
pub async fn ts_webclient_url() -> Result<String, String> {
    let s = tailscale::get_status().await?;
    Ok(tailscale::open_webclient_hint(&s))
}

#[tauri::command]
pub async fn ts_ip_forward_hint() -> IpForwardHint {
    tailscale::ip_forward_hint().await
}

#[tauri::command]
pub async fn ts_dns_query(name: String) -> Result<String, String> {
    tailscale::dns_query(name).await
}

#[tauri::command]
pub async fn ts_client_update_check() -> Result<String, String> {
    tailscale::client_update_check().await
}

#[tauri::command]
pub async fn ts_bugreport() -> Result<String, String> {
    tailscale::bugreport().await
}

#[tauri::command]
pub async fn ts_metrics_print() -> Result<String, String> {
    tailscale::metrics_print().await
}

#[tauri::command]
pub async fn ts_appc_routes() -> Result<String, String> {
    tailscale::appc_routes().await
}

#[tauri::command]
pub fn ts_set_shortcut_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let sc = default_toggle_shortcut();
    let mgr = app.global_shortcut();
    if enabled {
        if !mgr.is_registered(sc) {
            mgr.register(sc)
                .map_err(|e| format!("注册全局快捷键 Alt+Shift+T 失败：{e}"))?;
        }
        Ok(true)
    } else {
        if mgr.is_registered(sc) {
            mgr.unregister(sc)
                .map_err(|e| format!("注销全局快捷键失败：{e}"))?;
        }
        Ok(false)
    }
}

#[tauri::command]
pub fn ts_is_shortcut_enabled(app: AppHandle) -> bool {
    app.global_shortcut().is_registered(default_toggle_shortcut())
}
