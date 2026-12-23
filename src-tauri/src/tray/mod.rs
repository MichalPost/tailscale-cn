//! 系统托盘菜单构建、窗口焦点感知唤醒与全量节点状态指纹差异化刷新（≤395 行）。

pub mod actions;
pub use actions::handle_menu_event;

use crate::tailscale::{self, StatusView};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager,
};

static LAST_TRAY_HASH: AtomicU64 = AtomicU64::new(0);

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn toggle_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        let focused = window.is_focused().unwrap_or(false);
        if visible && !minimized && focused {
            let _ = window.hide();
        } else {
            show_main(app);
        }
    }
}

pub fn navigate(app: &AppHandle, page: &str) {
    show_main(app);
    let _ = app.emit("tray-navigate", page);
}

fn fingerprint_status(status: Option<&StatusView>) -> u64 {
    let mut h = DefaultHasher::new();
    match status {
        None => 0u8.hash(&mut h),
        Some(s) => {
            1u8.hash(&mut h);
            s.backend_state.hash(&mut h);
            s.self_host.hash(&mut h);
            s.self_ips.hash(&mut h);
            s.auth_url.is_empty().hash(&mut h);
            s.health.len().hash(&mut h);
            s.prefs.corp_dns.hash(&mut h);
            s.prefs.route_all.hash(&mut h);
            s.prefs.run_ssh.hash(&mut h);
            s.prefs.shields_up.hash(&mut h);
            s.prefs.webclient.hash(&mut h);
            s.prefs.unattended.hash(&mut h);
            s.prefs.exit_node_allow_lan_access.hash(&mut h);
            s.prefs.advertise_exit_node.hash(&mut h);
            s.prefs.exit_node_id.hash(&mut h);
            s.prefs.exit_node_ip.hash(&mut h);
            for p in &s.peers {
                p.id.hash(&mut h);
                p.hostname.hash(&mut h);
                p.online.hash(&mut h);
                p.exit_node.hash(&mut h);
                p.exit_node_option.hash(&mut h);
            }
        }
    }
    let val = h.finish();
    if val == 0 { 1 } else { val }
}

fn readable_backend_state(state: &str) -> &'static str {
    match state {
        "Running" => "运行中",
        "NeedsLogin" | "NeedsMachineAuth" => "等待登录授权",
        "Starting" => "正在启动",
        _ => "已断开",
    }
}

pub fn build_tray_menu_from_status(
    app: &AppHandle,
    status_view: Option<&StatusView>,
) -> tauri::Result<Menu<tauri::Wry>> {
    let (state_label, host_label, running, prefs, peers) = match status_view {
        Some(s) => {
            let running = s.backend_state == "Running";
            let state = readable_backend_state(&s.backend_state);
            let ip = s.self_ips.first().cloned().unwrap_or_else(|| "—".into());
            let host = if s.self_host.is_empty() {
                format!("本机 ({ip})")
            } else {
                format!("本机：{} ({ip})", s.self_host)
            };
            (
                format!("TailCN · {state}"),
                host,
                running,
                Some(s.prefs.clone()),
                s.peers.clone(),
            )
        }
        None => (
            "TailCN · 服务未运行".into(),
            "组网服务未就绪".into(),
            false,
            None,
            Vec::new(),
        ),
    };

    let status = MenuItem::with_id(app, "status", state_label, false, None::<&str>)?;
    let device = MenuItem::with_id(app, "device_info", host_label, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let show = MenuItem::with_id(app, "show", "打开主控制台", true, None::<&str>)?;
    let topology = MenuItem::with_id(app, "nav_topology", "组网拓扑雷达…", true, None::<&str>)?;
    let need_login = status_view
        .map(|s| s.backend_state == "NeedsLogin" || s.prefs.logged_out || !s.auth_url.is_empty())
        .unwrap_or(false);
    let login_item = MenuItem::with_id(app, "browser_login", "浏览器登录…", true, None::<&str>)?;
    let toggle = MenuItem::with_id(
        app,
        "toggle",
        if running { "断开组网" } else { "连接组网" },
        status_view.is_some() && !need_login,
        None::<&str>,
    )?;
    let service_up = status_view.is_some();
    let start_svc = MenuItem::with_id(app, "kernel_start", "启动组网服务", !service_up, None::<&str>)?;
    let stop_svc = MenuItem::with_id(
        app,
        "kernel_stop",
        "停止组网服务",
        service_up && cfg!(windows),
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;

    let mut device_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = Vec::new();
    device_items.push(Box::new(MenuItem::with_id(
        app,
        "nav_devices",
        "打开网络设备列表…",
        true,
        None::<&str>,
    )?));
    device_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    let mut online: Vec<_> = peers.iter().filter(|p| p.online).collect();
    online.sort_by(|a, b| a.hostname.to_ascii_lowercase().cmp(&b.hostname.to_ascii_lowercase()));
    if online.is_empty() {
        device_items.push(Box::new(MenuItem::with_id(
            app,
            "dev_none",
            "暂无在线设备",
            false,
            None::<&str>,
        )?));
    } else {
        for (i, p) in online.iter().take(12).enumerate() {
            let label = if p.hostname.is_empty() {
                p.dns_name.clone()
            } else {
                p.hostname.clone()
            };
            let ip = p.ips.first().cloned().unwrap_or_default();
            let text = if ip.is_empty() {
                label
            } else {
                format!("{label}  ({ip})")
            };
            device_items.push(Box::new(MenuItem::with_id(
                app,
                format!("dev_ping:{i}:{ip}"),
                text,
                !ip.is_empty(),
                None::<&str>,
            )?));
        }
    }
    let device_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        device_items.iter().map(|b| b.as_ref()).collect();
    let devices_menu = Submenu::with_id_and_items(app, "menu_devices", "网络设备", true, &device_refs)?;

    let mut exit_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = Vec::new();
    exit_items.push(Box::new(MenuItem::with_id(
        app,
        "exit_clear",
        "不使用出口节点（本机直出）",
        true,
        None::<&str>,
    )?));
    exit_items.push(Box::new(MenuItem::with_id(
        app,
        "exit_auto",
        "自动选择出口节点",
        true,
        None::<&str>,
    )?));
    exit_items.push(Box::new(PredefinedMenuItem::separator(app)?));

    let mut exit_peers: Vec<_> = peers.iter().filter(|p| p.exit_node_option).collect();
    exit_peers.sort_by(|a, b| a.hostname.to_ascii_lowercase().cmp(&b.hostname.to_ascii_lowercase()));
    if exit_peers.is_empty() {
        exit_items.push(Box::new(MenuItem::with_id(
            app,
            "exit_none",
            "暂无可用出口节点",
            false,
            None::<&str>,
        )?));
    } else {
        for (i, p) in exit_peers.iter().take(15).enumerate() {
            let ip = p.ips.first().cloned().unwrap_or_default();
            let mark = if p.exit_node { "✓ " } else { "" };
            let text = format!("{mark}{}", if p.hostname.is_empty() { &ip } else { &p.hostname });
            exit_items.push(Box::new(MenuItem::with_id(
                app,
                format!("exit_set:{i}:{ip}"),
                text,
                p.online && !ip.is_empty(),
                None::<&str>,
            )?));
        }
    }
    exit_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    let lan = prefs.as_ref().map(|p| p.exit_node_allow_lan_access).unwrap_or(false);
    exit_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "exit_lan",
        "允许访问本机局域网",
        true,
        lan,
        None::<&str>,
    )?));
    let adv = prefs.as_ref().map(|p| p.advertise_exit_node).unwrap_or(false);
    exit_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "exit_advertise",
        "将本机设为出口节点",
        true,
        adv,
        None::<&str>,
    )?));
    exit_items.push(Box::new(MenuItem::with_id(
        app,
        "nav_exit",
        "打开出口节点设置…",
        true,
        None::<&str>,
    )?));
    let exit_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        exit_items.iter().map(|b| b.as_ref()).collect();
    let exit_menu = Submenu::with_id_and_items(app, "menu_exit", "出口节点", true, &exit_refs)?;

    let mut pref_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = Vec::new();
    let p = prefs.as_ref();
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_dns",
        "使用组网 DNS (MagicDNS)",
        true,
        p.map(|x| x.corp_dns).unwrap_or(false),
        None::<&str>,
    )?));
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_routes",
        "接受子网路由",
        true,
        p.map(|x| x.route_all).unwrap_or(false),
        None::<&str>,
    )?));
    #[cfg(not(windows))]
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_ssh",
        "Tailscale SSH 服务端",
        true,
        p.map(|x| x.run_ssh).unwrap_or(false),
        None::<&str>,
    )?));
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_shields",
        "阻止传入连接 (Shields Up)",
        true,
        p.map(|x| x.shields_up).unwrap_or(false),
        None::<&str>,
    )?));
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_webclient",
        "本机网页管理 (5252)",
        true,
        p.map(|x| x.webclient).unwrap_or(false),
        None::<&str>,
    )?));
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_unattended",
        "无人值守运行",
        true,
        p.map(|x| x.unattended).unwrap_or(false),
        None::<&str>,
    )?));
    pref_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    pref_items.push(Box::new(MenuItem::with_id(
        app,
        "nav_prefs",
        "更多偏好设置…",
        true,
        None::<&str>,
    )?));
    let pref_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        pref_items.iter().map(|b| b.as_ref()).collect();
    let prefs_menu = Submenu::with_id_and_items(app, "menu_prefs", "偏好设置", true, &pref_refs)?;

    let files = MenuItem::with_id(app, "nav_files", "文件快传 (Taildrop)", true, None::<&str>)?;
    let drive = MenuItem::with_id(app, "nav_drive", "共享网盘 (Taildrive)", true, None::<&str>)?;
    let serve = MenuItem::with_id(app, "nav_serve", "服务暴露 (Serve/Funnel)", true, None::<&str>)?;
    let tools = MenuItem::with_id(app, "nav_tools", "网络体检医生 & Lock", true, None::<&str>)?;
    let profiles = MenuItem::with_id(app, "nav_profiles", "多账号切换", true, None::<&str>)?;
    let sep3 = PredefinedMenuItem::separator(app)?;
    let cloud = MenuItem::with_id(app, "nav_cloud", "云端管理工作台", true, None::<&str>)?;
    let about = MenuItem::with_id(app, "nav_about", "关于 TailCN", true, None::<&str>)?;
    let admin = MenuItem::with_id(app, "admin", "打开网页管理后台…", true, None::<&str>)?;
    let sep4 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 TailCN", true, None::<&str>)?;

    let mut top: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        vec![&status, &device, &sep1, &show, &topology];
    if need_login {
        top.push(&login_item);
    }
    top.push(&toggle);
    top.push(&start_svc);
    top.push(&stop_svc);
    top.push(&sep2);
    top.push(&devices_menu);
    top.push(&exit_menu);
    top.push(&prefs_menu);
    top.push(&files);
    top.push(&drive);
    top.push(&serve);
    top.push(&tools);
    top.push(&profiles);
    top.push(&sep3);
    top.push(&cloud);
    top.push(&about);
    top.push(&admin);
    top.push(&sep4);
    top.push(&quit);
    Menu::with_items(app, &top)
}

pub async fn refresh_tray_async(app: &AppHandle, force: bool) {
    let status_opt = tailscale::get_status().await.ok();
    let hash = fingerprint_status(status_opt.as_ref());
    let prev = LAST_TRAY_HASH.load(Ordering::Relaxed);
    if !force && prev == hash {
        return;
    }
    LAST_TRAY_HASH.store(hash, Ordering::Relaxed);

    if let Ok(menu) = build_tray_menu_from_status(app, status_opt.as_ref()) {
        if let Some(tray) = app.tray_by_id("main-tray") {
            let _ = tray.set_menu(Some(menu));
            let tip = match &status_opt {
                Some(s) => format!(
                    "TailCN · {} · {} ({} 在线)",
                    readable_backend_state(&s.backend_state),
                    if s.self_host.is_empty() { "本机" } else { &s.self_host },
                    s.path_summary.online
                ),
                None => "TailCN · 服务未运行".into(),
            };
            let _ = tray.set_tooltip(Some(tip));
        }
    }
}
