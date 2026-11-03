mod api;
mod tailscale;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tailscale::{KernelInfo, ServeStatusView, StatusView};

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
    tailscale::login()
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
async fn api_test(token: String, tailnet: String) -> Result<String, String> {
    api::test_token(token, tailnet).await
}

#[tauri::command]
async fn api_list_devices(
    token: String,
    tailnet: String,
) -> Result<Vec<api::ApiDevice>, String> {
    api::list_devices(token, tailnet).await
}

#[tauri::command]
async fn api_delete_device(token: String, device_id: String) -> Result<(), String> {
    api::delete_device(token, device_id).await
}

#[tauri::command]
async fn api_authorize_device(
    token: String,
    device_id: String,
    authorized: bool,
) -> Result<(), String> {
    api::authorize_device(token, device_id, authorized).await
}

#[tauri::command]
async fn api_set_device_name(
    token: String,
    device_id: String,
    name: String,
) -> Result<(), String> {
    api::set_device_name(token, device_id, name).await
}

#[tauri::command]
async fn api_set_device_tags(
    token: String,
    device_id: String,
    tags: Vec<String>,
) -> Result<(), String> {
    api::set_device_tags(token, device_id, tags).await
}

#[tauri::command]
async fn api_expire_device(token: String, device_id: String) -> Result<(), String> {
    api::expire_device(token, device_id).await
}

#[tauri::command]
async fn api_set_device_key_expiry(
    token: String,
    device_id: String,
    key_expiry_disabled: bool,
) -> Result<(), String> {
    api::set_device_key_expiry(token, device_id, key_expiry_disabled).await
}

#[tauri::command]
async fn api_set_device_routes(
    token: String,
    device_id: String,
    routes: Vec<String>,
) -> Result<serde_json::Value, String> {
    api::set_device_routes(token, device_id, routes).await
}

#[tauri::command]
async fn api_get_dns(token: String, tailnet: String) -> Result<api::DnsView, String> {
    api::get_dns(token, tailnet).await
}

#[tauri::command]
async fn api_set_dns_nameservers(
    token: String,
    tailnet: String,
    nameservers: Vec<String>,
) -> Result<api::DnsView, String> {
    api::set_dns_nameservers(token, tailnet, nameservers).await
}

#[tauri::command]
async fn api_set_magic_dns(
    token: String,
    tailnet: String,
    magic_dns: bool,
) -> Result<api::DnsView, String> {
    api::set_magic_dns(token, tailnet, magic_dns).await
}

#[tauri::command]
async fn api_set_dns_search_paths(
    token: String,
    tailnet: String,
    search_paths: Vec<String>,
) -> Result<api::DnsView, String> {
    api::set_dns_search_paths(token, tailnet, search_paths).await
}

#[tauri::command]
async fn api_get_acl(
    token: String,
    tailnet: String,
) -> Result<(String, Option<String>), String> {
    api::get_acl(token, tailnet).await
}

#[tauri::command]
async fn api_set_acl(
    token: String,
    tailnet: String,
    acl: String,
    etag: Option<String>,
) -> Result<(String, Option<String>), String> {
    api::set_acl(token, tailnet, acl, etag).await
}

#[tauri::command]
async fn api_list_users(token: String, tailnet: String) -> Result<Vec<api::ApiUser>, String> {
    api::list_users(token, tailnet).await
}

#[tauri::command]
async fn api_list_keys(token: String, tailnet: String) -> Result<Vec<api::ApiKeyInfo>, String> {
    api::list_keys(token, tailnet).await
}

#[tauri::command]
async fn api_create_auth_key(
    token: String,
    tailnet: String,
    req: api::CreateAuthKeyRequest,
) -> Result<api::ApiKeyInfo, String> {
    api::create_auth_key(token, tailnet, req).await
}

#[tauri::command]
async fn api_delete_key(token: String, tailnet: String, key_id: String) -> Result<(), String> {
    api::delete_key(token, tailnet, key_id).await
}

#[tauri::command]
async fn api_get_settings(
    token: String,
    tailnet: String,
) -> Result<api::TailnetSettingsView, String> {
    api::get_settings(token, tailnet).await
}

#[tauri::command]
async fn api_patch_settings(
    token: String,
    tailnet: String,
    patch: serde_json::Value,
) -> Result<api::TailnetSettingsView, String> {
    api::patch_settings(token, tailnet, patch).await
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
    let (state_label, host_label, running) = match tailscale::get_status() {
        Ok(s) => {
            let running = s.backend_state == "Running";
            let state = if running { "已连接" } else { "未连接" };
            let ip = s.self_ips.first().cloned().unwrap_or_else(|| "—".into());
            let host = if s.self_host.is_empty() {
                format!("本机 ({ip})")
            } else {
                format!("本机：{} ({ip})", s.self_host)
            };
            (format!("TailCN · {state}"), host, running)
        }
        Err(_) => (
            "TailCN · 状态未知".into(),
            "组网服务未就绪".into(),
            false,
        ),
    };

    let status = MenuItem::with_id(app, "status", state_label, false, None::<&str>)?;
    let device = MenuItem::with_id(app, "device_info", host_label, false, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let show = MenuItem::with_id(app, "show", "打开主窗口", true, None::<&str>)?;
    let toggle = MenuItem::with_id(
        app,
        "toggle",
        if running { "断开连接" } else { "连接" },
        true,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let devices = MenuItem::with_id(app, "nav_devices", "网络设备", true, None::<&str>)?;
    let exit_nodes = MenuItem::with_id(app, "nav_exit", "出口节点", true, None::<&str>)?;
    let prefs = MenuItem::with_id(app, "nav_prefs", "偏好设置", true, None::<&str>)?;
    let files = MenuItem::with_id(app, "nav_files", "文件传输", true, None::<&str>)?;
    let serve = MenuItem::with_id(app, "nav_serve", "服务分享", true, None::<&str>)?;
    let sep3 = PredefinedMenuItem::separator(app)?;
    let cloud = MenuItem::with_id(app, "nav_cloud", "云端管理", true, None::<&str>)?;
    let about = MenuItem::with_id(app, "nav_about", "关于", true, None::<&str>)?;
    let admin = MenuItem::with_id(app, "admin", "打开网页后台…", true, None::<&str>)?;
    let sep4 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    Menu::with_items(
        app,
        &[
            &status,
            &device,
            &sep1,
            &show,
            &toggle,
            &sep2,
            &devices,
            &exit_nodes,
            &prefs,
            &files,
            &serve,
            &cloud,
            &sep3,
            &about,
            &admin,
            &sep4,
            &quit,
        ],
    )
}

fn refresh_tray(app: &AppHandle) {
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
            ts_serve_reset,
            ts_kernel_info,
            ts_ensure_kernel,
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
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main(app),
                    "toggle" => {
                        let want = tailscale::get_status()
                            .map(|s| s.backend_state != "Running")
                            .unwrap_or(true);
                        let _ = tailscale::set_running(want);
                        refresh_tray(app);
                        let _ = app.emit("tray-refresh", ());
                    }
                    "nav_devices" => navigate(app, "devices"),
                    "nav_exit" => navigate(app, "exit"),
                    "nav_prefs" => navigate(app, "prefs"),
                    "nav_files" => navigate(app, "files"),
                    "nav_serve" => navigate(app, "serve"),
                    "nav_cloud" => navigate(app, "cloud"),
                    "nav_about" => navigate(app, "about"),
                    "admin" => {
                        let url = tailscale::get_status()
                            .map(|s| s.admin_url)
                            .unwrap_or_else(|_| {
                                "https://login.tailscale.com/admin/machines".into()
                            });
                        let _ = tauri_plugin_opener::open_url(url, None::<&str>);
                    }
                    "quit" => app.exit(0),
                    _ => {}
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
