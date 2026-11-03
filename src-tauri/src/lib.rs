mod api;
mod api_ext;
mod tailscale;

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tailscale::{
    DriveShareView, IpForwardHint, KernelInfo, LockGuide, ProfileView, ServeStatusView, StatusView,
};

#[tauri::command]
fn ts_probe() -> Result<String, String> {
    tailscale::probe()
}

#[tauri::command]
fn ts_status() -> Result<StatusView, String> {
    tailscale::get_status()
}

#[tauri::command]
fn ts_set_running(want: bool) -> Result<String, String> {
    tailscale::set_running(want)
}

#[tauri::command]
fn ts_set_pref(flag: String, value: bool) -> Result<String, String> {
    tailscale::set_pref(&flag, value)
}

#[tauri::command]
fn ts_set_string_pref(flag: String, value: String) -> Result<String, String> {
    tailscale::set_string_pref(&flag, value)
}

#[tauri::command]
fn ts_set_exit_node(target: Option<String>) -> Result<String, String> {
    tailscale::set_exit_node(target)
}

#[tauri::command]
fn ts_ping(target: String) -> Result<String, String> {
    tailscale::ping_peer(&target)
}

#[tauri::command]
fn ts_login() -> Result<String, String> {
    let out = tailscale::login()?;
    if out.starts_with("http://") || out.starts_with("https://") {
        let _ = tauri_plugin_opener::open_url(&out, None::<&str>);
        return Ok(
            "已在系统浏览器打开登录页，用账号完成验证后，这台电脑会自动加入组网".into(),
        );
    }
    Ok(out)
}

#[tauri::command]
fn ts_logout() -> Result<String, String> {
    tailscale::logout()
}

#[tauri::command]
fn ts_version() -> Result<String, String> {
    tailscale::version()
}

#[tauri::command]
fn ts_netcheck() -> Result<String, String> {
    tailscale::netcheck()
}

#[tauri::command]
fn ts_exit_node_suggest() -> Result<String, String> {
    tailscale::exit_node_suggest()
}

#[tauri::command]
fn ts_file_targets() -> Result<String, String> {
    tailscale::file_targets()
}

#[tauri::command]
fn ts_file_send(paths: Vec<String>, target: String) -> Result<String, String> {
    tailscale::file_send(paths, target)
}

#[tauri::command]
fn ts_file_receive(dir: String, conflict: Option<String>) -> Result<String, String> {
    tailscale::file_receive(dir, conflict)
}

#[tauri::command]
fn ts_serve_status() -> Result<ServeStatusView, String> {
    tailscale::serve_status()
}

#[tauri::command]
fn ts_serve_set(target: String, funnel: bool) -> Result<String, String> {
    tailscale::serve_set(target, funnel)
}

#[tauri::command]
fn ts_serve_publish(target: String, path: String, funnel: bool) -> Result<String, String> {
    tailscale::serve_publish(target, path, funnel)
}

#[tauri::command]
fn ts_serve_reset(funnel: bool) -> Result<String, String> {
    tailscale::serve_reset(funnel)
}

#[tauri::command]
fn ts_kernel_info() -> KernelInfo {
    tailscale::kernel_info()
}

#[tauri::command]
fn ts_ensure_kernel() -> Result<String, String> {
    tailscale::ensure_kernel()
}

#[tauri::command]
fn ts_wake_kernel() -> Result<String, String> {
    tailscale::wake_kernel()
}

#[tauri::command]
fn ts_stop_kernel() -> Result<String, String> {
    tailscale::stop_kernel()
}

#[tauri::command]
async fn api_test(auth: api::ApiAuth) -> Result<String, String> {
    api::test_auth(auth).await
}

#[tauri::command]
async fn api_list_devices(auth: api::ApiAuth) -> Result<Vec<api::ApiDevice>, String> {
    api::list_devices(auth).await
}

#[tauri::command]
async fn api_delete_device(auth: api::ApiAuth, device_id: String) -> Result<(), String> {
    api::delete_device(auth, device_id).await
}

#[tauri::command]
async fn api_authorize_device(
    auth: api::ApiAuth,
    device_id: String,
    authorized: bool,
) -> Result<(), String> {
    api::authorize_device(auth, device_id, authorized).await
}

#[tauri::command]
async fn api_set_device_name(
    auth: api::ApiAuth,
    device_id: String,
    name: String,
) -> Result<(), String> {
    api::set_device_name(auth, device_id, name).await
}

#[tauri::command]
async fn api_set_device_tags(
    auth: api::ApiAuth,
    device_id: String,
    tags: Vec<String>,
) -> Result<(), String> {
    api::set_device_tags(auth, device_id, tags).await
}

#[tauri::command]
async fn api_expire_device(auth: api::ApiAuth, device_id: String) -> Result<(), String> {
    api::expire_device(auth, device_id).await
}

#[tauri::command]
async fn api_set_device_key_expiry(
    auth: api::ApiAuth,
    device_id: String,
    key_expiry_disabled: bool,
) -> Result<(), String> {
    api::set_device_key_expiry(auth, device_id, key_expiry_disabled).await
}

#[tauri::command]
async fn api_set_device_routes(
    auth: api::ApiAuth,
    device_id: String,
    routes: Vec<String>,
) -> Result<serde_json::Value, String> {
    api::set_device_routes(auth, device_id, routes).await
}

#[tauri::command]
async fn api_get_dns(auth: api::ApiAuth) -> Result<api::DnsView, String> {
    api::get_dns(auth).await
}

#[tauri::command]
async fn api_set_dns_nameservers(
    auth: api::ApiAuth,
    nameservers: Vec<String>,
) -> Result<api::DnsView, String> {
    api::set_dns_nameservers(auth, nameservers).await
}

#[tauri::command]
async fn api_set_magic_dns(
    auth: api::ApiAuth,
    magic_dns: bool,
) -> Result<api::DnsView, String> {
    api::set_magic_dns(auth, magic_dns).await
}

#[tauri::command]
async fn api_set_dns_search_paths(
    auth: api::ApiAuth,
    search_paths: Vec<String>,
) -> Result<api::DnsView, String> {
    api::set_dns_search_paths(auth, search_paths).await
}

#[tauri::command]
async fn api_get_acl(auth: api::ApiAuth) -> Result<(String, Option<String>), String> {
    api::get_acl(auth).await
}

#[tauri::command]
async fn api_set_acl(
    auth: api::ApiAuth,
    acl: String,
    etag: Option<String>,
) -> Result<(String, Option<String>), String> {
    api::set_acl(auth, acl, etag).await
}

#[tauri::command]
async fn api_list_users(auth: api::ApiAuth) -> Result<Vec<api::ApiUser>, String> {
    api::list_users(auth).await
}

#[tauri::command]
async fn api_list_keys(auth: api::ApiAuth) -> Result<Vec<api::ApiKeyInfo>, String> {
    api::list_keys(auth).await
}

#[tauri::command]
async fn api_create_auth_key(
    auth: api::ApiAuth,
    req: api::CreateAuthKeyRequest,
) -> Result<api::ApiKeyInfo, String> {
    api::create_auth_key(auth, req).await
}

#[tauri::command]
async fn api_delete_key(auth: api::ApiAuth, key_id: String) -> Result<(), String> {
    api::delete_key(auth, key_id).await
}

#[tauri::command]
async fn api_get_settings(auth: api::ApiAuth) -> Result<api::TailnetSettingsView, String> {
    api::get_settings(auth).await
}

#[tauri::command]
async fn api_patch_settings(
    auth: api::ApiAuth,
    patch: serde_json::Value,
) -> Result<api::TailnetSettingsView, String> {
    api::patch_settings(auth, patch).await
}

#[tauri::command]
async fn api_raw_call(
    auth: api::ApiAuth,
    call: api_ext::RawCall,
) -> Result<api_ext::RawCallResult, String> {
    api_ext::raw_call(auth, call).await
}

#[tauri::command]
fn api_catalog() -> Vec<serde_json::Value> {
    api_ext::api_catalog()
}

#[tauri::command]
async fn api_validate_acl(auth: api::ApiAuth, acl: String) -> Result<String, String> {
    api_ext::validate_acl(auth, acl).await
}

#[tauri::command]
async fn api_preview_acl(
    auth: api::ApiAuth,
    preview_type: String,
    preview_for: String,
) -> Result<String, String> {
    api_ext::preview_acl(auth, preview_type, preview_for).await
}

#[tauri::command]
async fn api_set_device_ip(
    auth: api::ApiAuth,
    device_id: String,
    ipv4: String,
) -> Result<(), String> {
    api_ext::set_device_ip(auth, device_id, ipv4).await
}

#[tauri::command]
async fn api_set_user_role(
    auth: api::ApiAuth,
    user_id: String,
    role: String,
) -> Result<(), String> {
    api_ext::set_user_role(auth, user_id, role).await
}

#[tauri::command]
async fn api_user_action(
    auth: api::ApiAuth,
    user_id: String,
    action: String,
) -> Result<(), String> {
    match action.as_str() {
        "approve" => api_ext::approve_user(auth, user_id).await,
        "suspend" => api_ext::suspend_user(auth, user_id).await,
        "restore" => api_ext::restore_user(auth, user_id).await,
        "delete" => api_ext::delete_user(auth, user_id).await,
        _ => Err(format!("未知用户操作：{action}")),
    }
}

#[tauri::command]
fn ts_list_profiles() -> Result<Vec<ProfileView>, String> {
    tailscale::list_profiles()
}

#[tauri::command]
fn ts_switch_profile(id: String) -> Result<String, String> {
    tailscale::switch_profile(id)
}

#[tauri::command]
fn ts_remove_profile(id: String) -> Result<String, String> {
    tailscale::remove_profile(id)
}

#[tauri::command]
fn ts_drive_list() -> Result<Vec<DriveShareView>, String> {
    tailscale::drive_list()
}

#[tauri::command]
fn ts_drive_share(name: String, path: String) -> Result<String, String> {
    tailscale::drive_share(name, path)
}

#[tauri::command]
fn ts_drive_unshare(name: String) -> Result<String, String> {
    tailscale::drive_unshare(name)
}

#[tauri::command]
fn ts_drive_rename(old_name: String, new_name: String) -> Result<String, String> {
    tailscale::drive_rename(old_name, new_name)
}

#[tauri::command]
fn ts_lock_status() -> Result<String, String> {
    tailscale::lock_status()
}

#[tauri::command]
fn ts_ip_addrs() -> Result<String, String> {
    tailscale::ip_addrs()
}

#[tauri::command]
fn ts_whois(target: String) -> Result<String, String> {
    tailscale::whois(target)
}

#[tauri::command]
fn ts_webclient_url() -> Result<String, String> {
    let s = tailscale::get_status()?;
    Ok(tailscale::open_webclient_hint(&s))
}

#[tauri::command]
fn ts_ip_forward_hint() -> IpForwardHint {
    tailscale::ip_forward_hint()
}

#[tauri::command]
fn ts_dns_query(name: String) -> Result<String, String> {
    tailscale::dns_query(name)
}

#[tauri::command]
fn ts_lock_guide() -> LockGuide {
    tailscale::lock_guide()
}

#[tauri::command]
fn ts_client_update_check() -> Result<String, String> {
    tailscale::client_update_check()
}

#[tauri::command]
fn ts_bugreport() -> Result<String, String> {
    tailscale::bugreport()
}

#[tauri::command]
fn ts_force_reauth() -> Result<String, String> {
    let out = tailscale::force_reauth()?;
    if out.starts_with("http://") || out.starts_with("https://") {
        let _ = tauri_plugin_opener::open_url(&out, None::<&str>);
        return Ok("已打开浏览器重新验证账号".into());
    }
    Ok(out)
}

#[tauri::command]
fn ts_exit_node_list() -> Result<String, String> {
    tailscale::exit_node_list()
}

#[tauri::command]
fn ts_metrics_print() -> Result<String, String> {
    tailscale::metrics_print()
}

#[tauri::command]
fn ts_appc_routes() -> Result<String, String> {
    tailscale::appc_routes()
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            show_main(app);
        }
    }
}

fn navigate(app: &AppHandle, page: &str) {
    show_main(app);
    let _ = app.emit("tray-navigate", page);
}

fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let status_view = tailscale::get_status().ok();
    let (state_label, host_label, running, prefs, peers) = match &status_view {
        Some(s) => {
            let running = s.backend_state == "Running";
            let state = if running { "已连接" } else { "未连接" };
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
            "TailCN · 状态未知".into(),
            "组网服务未就绪".into(),
            false,
            None,
            Vec::new(),
        ),
    };

    let status = MenuItem::with_id(app, "status", state_label, false, None::<&str>)?;
    let device = MenuItem::with_id(app, "device_info", host_label, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let show = MenuItem::with_id(app, "show", "打开主窗口", true, None::<&str>)?;
    let need_login = status_view
        .as_ref()
        .map(|s| {
            s.backend_state == "NeedsLogin"
                || s.prefs.logged_out
                || !s.auth_url.is_empty()
        })
        .unwrap_or(false);
    let login_item = MenuItem::with_id(
        app,
        "browser_login",
        "浏览器登录…",
        true,
        None::<&str>,
    )?;
    let toggle = MenuItem::with_id(
        app,
        "toggle",
        if running { "断开连接" } else { "连接" },
        true,
        None::<&str>,
    )?;
    let service_up = status_view.is_some()
        && status_view
            .as_ref()
            .map(|s| s.backend_state != "NoState")
            .unwrap_or(false);
    let start_svc = MenuItem::with_id(
        app,
        "kernel_start",
        "启动组网服务",
        !service_up,
        None::<&str>,
    )?;
    let stop_svc = MenuItem::with_id(
        app,
        "kernel_stop",
        "停止组网服务",
        service_up,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;

    // —— 网络设备子菜单（在线节点快捷入口）——
    let mut device_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = Vec::new();
    let open_devices = MenuItem::with_id(app, "nav_devices", "打开设备页…", true, None::<&str>)?;
    device_items.push(Box::new(open_devices));
    let dsep = PredefinedMenuItem::separator(app)?;
    device_items.push(Box::new(dsep));
    let mut online: Vec<_> = peers.iter().filter(|p| p.online).collect();
    online.sort_by(|a, b| a.hostname.to_lowercase().cmp(&b.hostname.to_lowercase()));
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
            let tip = p.ips.first().cloned().unwrap_or_default();
            let text = if tip.is_empty() {
                label
            } else {
                format!("{label}  ({tip})")
            };
            device_items.push(Box::new(MenuItem::with_id(
                app,
                format!("dev_ping:{i}:{}", p.ips.first().cloned().unwrap_or_default()),
                text,
                !p.ips.is_empty(),
                None::<&str>,
            )?));
        }
    }
    let device_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        device_items.iter().map(|b| b.as_ref()).collect();
    let devices_menu = Submenu::with_id_and_items(app, "menu_devices", "网络设备", true, &device_refs)?;

    // —— 出口节点子菜单（对齐官方托盘结构；不含商业 Mullvad）——
    let mut exit_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = Vec::new();
    let clear_exit = MenuItem::with_id(app, "exit_clear", "不使用出口节点", true, None::<&str>)?;
    exit_items.push(Box::new(clear_exit));
    let auto_exit = MenuItem::with_id(app, "exit_auto", "自动选择出口 (auto:any)", true, None::<&str>)?;
    exit_items.push(Box::new(auto_exit));
    exit_items.push(Box::new(PredefinedMenuItem::separator(app)?));

    let mut exit_peers: Vec<_> = peers.iter().filter(|p| p.exit_node_option).collect();
    exit_peers.sort_by(|a, b| a.hostname.to_lowercase().cmp(&b.hostname.to_lowercase()));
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
    let lan = prefs
        .as_ref()
        .map(|p| p.exit_node_allow_lan_access)
        .unwrap_or(false);
    exit_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "exit_lan",
        "允许局域网访问",
        true,
        lan,
        None::<&str>,
    )?));
    let adv = prefs
        .as_ref()
        .map(|p| p.advertise_exit_node)
        .unwrap_or(false);
    exit_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "exit_advertise",
        "本机作为出口节点",
        true,
        adv,
        None::<&str>,
    )?));
    exit_items.push(Box::new(MenuItem::with_id(
        app,
        "nav_exit",
        "打开出口设置页…",
        true,
        None::<&str>,
    )?));
    let exit_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        exit_items.iter().map(|b| b.as_ref()).collect();
    let exit_menu = Submenu::with_id_and_items(app, "menu_exit", "出口节点", true, &exit_refs)?;

    // —— 偏好子菜单 ——
    let mut pref_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = Vec::new();
    let p = prefs.as_ref();
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_dns",
        "使用组网 DNS",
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
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_ssh",
        "启用 SSH",
        true,
        p.map(|x| x.run_ssh).unwrap_or(false),
        None::<&str>,
    )?));
    // Match official tray: "Allow incoming connections" == !ShieldsUp
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_shields",
        "允许外来连接",
        true,
        p.map(|x| !x.shields_up).unwrap_or(true),
        None::<&str>,
    )?));
    pref_items.push(Box::new(CheckMenuItem::with_id(
        app,
        "pref_webclient",
        "简易网页管理",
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
        "更多偏好…",
        true,
        None::<&str>,
    )?));
    let pref_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        pref_items.iter().map(|b| b.as_ref()).collect();
    let prefs_menu = Submenu::with_id_and_items(app, "menu_prefs", "偏好设置", true, &pref_refs)?;

    let files = MenuItem::with_id(app, "nav_files", "文件传输", true, None::<&str>)?;
    let drive = MenuItem::with_id(app, "nav_drive", "文件夹共享", true, None::<&str>)?;
    let serve = MenuItem::with_id(app, "nav_serve", "服务分享", true, None::<&str>)?;
    let profiles = MenuItem::with_id(app, "nav_profiles", "切换账号", true, None::<&str>)?;
    let sep3 = PredefinedMenuItem::separator(app)?;
    let cloud = MenuItem::with_id(app, "nav_cloud", "云端管理", true, None::<&str>)?;
    let about = MenuItem::with_id(app, "nav_about", "关于", true, None::<&str>)?;
    let admin = MenuItem::with_id(app, "admin", "打开网页后台…", true, None::<&str>)?;
    let sep4 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    // Build menu; insert browser login when not yet authenticated.
    let mut top: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        vec![&status, &device, &sep1, &show];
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
    top.push(&profiles);
    top.push(&sep3);
    top.push(&cloud);
    top.push(&about);
    top.push(&admin);
    top.push(&sep4);
    top.push(&quit);
    Menu::with_items(app, &top)
}

fn refresh_tray(app: &AppHandle) {
    // Do not auto wake here — user may have intentionally stopped the service.
    if let Ok(menu) = build_tray_menu(app) {
        if let Some(tray) = app.tray_by_id("main-tray") {
            let _ = tray.set_menu(Some(menu));
        }
        if let Ok(s) = tailscale::get_status() {
            let tip = format!(
                "TailCN · {} · {}",
                if s.backend_state == "Running" {
                    "已连接"
                } else {
                    "未连接"
                },
                if s.self_host.is_empty() {
                    "本机"
                } else {
                    &s.self_host
                }
            );
            if let Some(tray) = app.tray_by_id("main-tray") {
                let _ = tray.set_tooltip(Some(tip));
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // single-instance must be registered first.
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }));
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state == ShortcutState::Pressed
                        && shortcut.matches(Modifiers::CONTROL | Modifiers::SHIFT, Code::KeyT)
                    {
                        toggle_main(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            ts_probe,
            ts_status,
            ts_set_running,
            ts_set_pref,
            ts_set_string_pref,
            ts_set_exit_node,
            ts_ping,
            ts_login,
            ts_logout,
            ts_version,
            ts_netcheck,
            ts_exit_node_suggest,
            ts_file_targets,
            ts_file_send,
            ts_file_receive,
            ts_serve_status,
            ts_serve_set,
            ts_serve_publish,
            ts_serve_reset,
            ts_kernel_info,
            ts_ensure_kernel,
            ts_wake_kernel,
            ts_stop_kernel,
            ts_list_profiles,
            ts_switch_profile,
            ts_remove_profile,
            ts_drive_list,
            ts_drive_share,
            ts_drive_unshare,
            ts_drive_rename,
            ts_lock_status,
            ts_ip_addrs,
            ts_whois,
            ts_webclient_url,
            ts_ip_forward_hint,
            ts_dns_query,
            ts_lock_guide,
            ts_client_update_check,
            ts_bugreport,
            ts_force_reauth,
            ts_exit_node_list,
            ts_metrics_print,
            ts_appc_routes,
            api_test,
            api_list_devices,
            api_delete_device,
            api_authorize_device,
            api_set_device_name,
            api_set_device_tags,
            api_expire_device,
            api_set_device_key_expiry,
            api_set_device_routes,
            api_get_dns,
            api_set_dns_nameservers,
            api_set_magic_dns,
            api_set_dns_search_paths,
            api_get_acl,
            api_set_acl,
            api_list_users,
            api_list_keys,
            api_create_auth_key,
            api_delete_key,
            api_get_settings,
            api_patch_settings,
            api_raw_call,
            api_catalog,
            api_validate_acl,
            api_preview_acl,
            api_set_device_ip,
            api_set_user_role,
            api_user_action,
        ])
        .setup(|app| {
            if let Ok(resource) = app.path().resource_dir() {
                tailscale::set_kernel_dir(resource.join("kernel"));
            }

            // Global shortcut: Ctrl+Shift+T show/hide
            let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyT);
            if let Err(e) = app.global_shortcut().register(shortcut) {
                eprintln!("global shortcut register failed: {e}");
            }

            let _ = tailscale::wake_kernel();
            let menu = build_tray_menu(app.handle())?;
            let icon = app
                .default_window_icon()
                .cloned()
                .expect("missing default window icon");

            let _tray = TrayIconBuilder::with_id("main-tray")
                .icon(icon)
                .menu(&menu)
                .tooltip("TailCN")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| {
                    let id = event.id().as_ref();
                    match id {
                        "show" => show_main(app),
                        "browser_login" => {
                            match tailscale::login() {
                                Ok(out) if out.starts_with("http://") || out.starts_with("https://") => {
                                    let _ = tauri_plugin_opener::open_url(&out, None::<&str>);
                                }
                                Ok(_) => {}
                                Err(_) => navigate(app, "account"),
                            }
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "toggle" => {
                            let _ = tailscale::wake_kernel();
                            let want = tailscale::get_status()
                                .map(|s| s.backend_state != "Running")
                                .unwrap_or(true);
                            let _ = tailscale::set_running(want);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "kernel_start" => {
                            let _ = tailscale::ensure_kernel();
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "kernel_stop" => {
                            let _ = tailscale::stop_kernel();
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "nav_devices" => navigate(app, "devices"),
                        "nav_exit" => navigate(app, "exit"),
                        "nav_prefs" => navigate(app, "prefs"),
                        "nav_files" => navigate(app, "files"),
                        "nav_drive" => navigate(app, "drive"),
                        "nav_serve" => navigate(app, "serve"),
                        "nav_profiles" => navigate(app, "profiles"),
                        "nav_cloud" => navigate(app, "cloud"),
                        "nav_about" => navigate(app, "about"),
                        "exit_clear" => {
                            let _ = tailscale::set_exit_node(None);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "exit_auto" => {
                            let _ = tailscale::set_string_pref(
                                "exit-node",
                                "auto:any".into(),
                            );
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "exit_lan" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.exit_node_allow_lan_access)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref(
                                "exit-node-allow-lan-access",
                                !cur,
                            );
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "exit_advertise" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.advertise_exit_node)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref("advertise-exit-node", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "pref_dns" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.corp_dns)
                                .unwrap_or(true);
                            let _ = tailscale::set_pref("accept-dns", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "pref_routes" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.route_all)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref("accept-routes", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "pref_ssh" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.run_ssh)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref("ssh", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "pref_shields" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.shields_up)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref("shields-up", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "pref_webclient" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.webclient)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref("webclient", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "pref_unattended" => {
                            let cur = tailscale::get_status()
                                .map(|s| s.prefs.unattended)
                                .unwrap_or(false);
                            let _ = tailscale::set_pref("unattended", !cur);
                            refresh_tray(app);
                            let _ = app.emit("tray-refresh", ());
                        }
                        "admin" => {
                            let url = tailscale::get_status()
                                .map(|s| s.admin_url)
                                .unwrap_or_else(|_| {
                                    "https://login.tailscale.com/admin/machines".into()
                                });
                            let _ = tauri_plugin_opener::open_url(url, None::<&str>);
                        }
                        "quit" => app.exit(0),
                        other if other.starts_with("exit_set:") => {
                            if let Some(ip) = other.rsplit(':').next() {
                                if !ip.is_empty() {
                                    let _ = tailscale::set_exit_node(Some(ip.to_string()));
                                    refresh_tray(app);
                                    let _ = app.emit("tray-refresh", ());
                                }
                            }
                        }
                        other if other.starts_with("dev_ping:") => {
                            if let Some(ip) = other.rsplit(':').next() {
                                if !ip.is_empty() {
                                    let _ = tailscale::ping_peer(ip);
                                    navigate(app, "devices");
                                }
                            }
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;

            let handle = app.handle().clone();
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(20));
                    refresh_tray(&handle);
                }
            });

            // Ensure main window is shown after state restore (visible:false at create).
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
