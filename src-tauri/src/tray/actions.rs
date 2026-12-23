//! Linux AppIndicator 原生托盘回退菜单与 IPv4/IPv6 安全的菜单标识解析器。

#[cfg(target_os = "linux")]
use crate::tailscale::{self, StatusView};
#[cfg(target_os = "linux")]
use crate::tray::{navigate, readable_backend_state, refresh_tray_async, show_main};
#[cfg(target_os = "linux")]
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    AppHandle, Emitter,
};

#[cfg(any(target_os = "linux", test))]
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

#[cfg(target_os = "linux")]
pub fn build_linux_fallback_menu(
    app: &AppHandle,
    status_view: Option<&StatusView>,
) -> tauri::Result<Menu<tauri::Wry>> {
    let (header, running) = match status_view {
        Some(s) => (
            format!(
                "TailCN · {}（直连 {} / 中继 {}）",
                readable_backend_state(&s.backend_state),
                s.path_summary.direct,
                s.path_summary.derp
            ),
            s.backend_state == "Running",
        ),
        None => ("TailCN · 组网服务未运行".into(), false),
    };
    let status = MenuItem::with_id(app, "status", header, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let show = MenuItem::with_id(app, "show", "打开主控制台", true, None::<&str>)?;
    let direct = MenuItem::with_id(app, "nav_direct", "直连攻坚工作台…", true, None::<&str>)?;
    let topology = MenuItem::with_id(app, "nav_topology", "组网拓扑雷达…", true, None::<&str>)?;
    let toggle = MenuItem::with_id(
        app,
        "toggle",
        if running { "断开组网" } else { "连接组网" },
        true,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 TailCN", true, None::<&str>)?;
    Menu::with_items(app, &[&status, &sep1, &show, &direct, &topology, &toggle, &sep2, &quit])
}

#[cfg(target_os = "linux")]
pub fn handle_menu_event(app: &AppHandle, id: &str) {
    match id {
        "show" => show_main(app),
        "nav_direct" => navigate(app, "direct"),
        "nav_topology" => navigate(app, "topology"),
        "quit" => app.exit(0),
        "toggle" => {
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = tailscale::wake_kernel().await;
                let want = tailscale::get_status_arc()
                    .await
                    .map(|s| s.backend_state != "Running")
                    .unwrap_or(true);
                let _ = tailscale::set_running(want).await;
                tailscale::invalidate_status_cache();
                refresh_tray_async(&handle, true).await;
                let _ = handle.emit("tray-refresh", ());
            });
        }
        _ => {}
    }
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
