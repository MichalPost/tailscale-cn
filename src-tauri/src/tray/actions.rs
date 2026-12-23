//! 系统托盘异步动作分发器与 IPv4/IPv6 安全的菜单标识解析器。

use crate::tailscale;
use crate::tray::{navigate, refresh_tray_async, show_main};
use tauri::{AppHandle, Emitter};

pub fn extract_indexed_menu_target<'a>(id: &'a str, prefix: &str) -> Option<&'a str> {
    let rest = id.strip_prefix(prefix)?;
    let (_idx, target) = rest.split_once(':')?;
    let trimmed = target.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

pub fn handle_menu_event(app: &AppHandle, id: &str) {
    match id {
        "show" => show_main(app),
        "nav_topology" => navigate(app, "topology"),
        "nav_devices" => navigate(app, "devices"),
        "nav_exit" => navigate(app, "exit"),
        "nav_prefs" => navigate(app, "prefs"),
        "nav_files" => navigate(app, "files"),
        "nav_drive" => navigate(app, "drive"),
        "nav_serve" => navigate(app, "serve"),
        "nav_tools" => navigate(app, "tools"),
        "nav_profiles" => navigate(app, "profiles"),
        "nav_cloud" => navigate(app, "cloud"),
        "nav_about" => navigate(app, "about"),
        "quit" => app.exit(0),
        other => {
            let handle = app.clone();
            let action = other.to_string();
            tauri::async_runtime::spawn(async move {
                dispatch_async_tray_action(&handle, &action).await;
            });
        }
    }
}

async fn dispatch_async_tray_action(app: &AppHandle, id: &str) {
    match id {
        "browser_login" => match tailscale::login(None).await {
            Ok(out) if out.starts_with("http://") || out.starts_with("https://") => {
                let _ = tauri_plugin_opener::open_url(&out, None::<&str>);
            }
            Ok(_) => {}
            Err(_) => navigate(app, "account"),
        },
        "toggle" => {
            let _ = tailscale::wake_kernel().await;
            let want = tailscale::get_status()
                .await
                .map(|s| s.backend_state != "Running")
                .unwrap_or(true);
            let _ = tailscale::set_running(want).await;
        }
        "kernel_start" => {
            let _ = tailscale::ensure_kernel().await;
        }
        "kernel_stop" => {
            let _ = tailscale::stop_kernel().await;
        }
        "exit_clear" => {
            let _ = tailscale::set_exit_node(None).await;
        }
        "exit_auto" => {
            let _ = tailscale::set_string_pref("exit-node", "auto:any".into()).await;
        }
        "exit_lan" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.exit_node_allow_lan_access)
                .unwrap_or(false);
            let _ = tailscale::set_pref("exit-node-allow-lan-access", !cur).await;
        }
        "exit_advertise" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.advertise_exit_node)
                .unwrap_or(false);
            let _ = tailscale::set_pref("advertise-exit-node", !cur).await;
        }
        "pref_dns" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.corp_dns)
                .unwrap_or(true);
            let _ = tailscale::set_pref("accept-dns", !cur).await;
        }
        "pref_routes" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.route_all)
                .unwrap_or(false);
            let _ = tailscale::set_pref("accept-routes", !cur).await;
        }
        "pref_ssh" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.run_ssh)
                .unwrap_or(false);
            let _ = tailscale::set_pref("ssh", !cur).await;
        }
        "pref_shields" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.shields_up)
                .unwrap_or(false);
            let _ = tailscale::set_pref("shields-up", !cur).await;
        }
        "pref_webclient" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.webclient)
                .unwrap_or(false);
            let _ = tailscale::set_pref("webclient", !cur).await;
        }
        "pref_unattended" => {
            let cur = tailscale::get_status()
                .await
                .map(|s| s.prefs.unattended)
                .unwrap_or(false);
            let _ = tailscale::set_pref("unattended", !cur).await;
        }
        "admin" => {
            let url = tailscale::get_status()
                .await
                .map(|s| s.admin_url)
                .unwrap_or_else(|_| "https://login.tailscale.com/admin/machines".into());
            let _ = tauri_plugin_opener::open_url(url, None::<&str>);
            return;
        }
        other if other.starts_with("exit_set:") => {
            if let Some(ip) = extract_indexed_menu_target(other, "exit_set:") {
                let _ = tailscale::set_exit_node(Some(ip.to_string())).await;
            }
        }
        other if other.starts_with("dev_ping:") => {
            if let Some(ip) = extract_indexed_menu_target(other, "dev_ping:") {
                let _ = tailscale::ping_peer(ip).await;
                navigate(app, "devices");
                return;
            }
        }
        _ => return,
    }
    tailscale::invalidate_status_cache();
    refresh_tray_async(app, true).await;
    let _ = app.emit("tray-refresh", ());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_ipv4_and_ipv6_in_menu_ids() {
        assert_eq!(
            extract_indexed_menu_target("exit_set:0:100.64.0.8", "exit_set:"),
            Some("100.64.0.8")
        );
        assert_eq!(
            extract_indexed_menu_target("dev_ping:3:fd7a:115c:a1e0::1", "dev_ping:"),
            Some("fd7a:115c:a1e0::1")
        );
    }
}
