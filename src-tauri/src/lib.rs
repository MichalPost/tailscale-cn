mod tailscale;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Emitter,
};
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

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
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
            "请先安装官方 Tailscale".into(),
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
    let about = MenuItem::with_id(app, "nav_about", "关于", true, None::<&str>)?;
    let admin = MenuItem::with_id(app, "admin", "打开管理后台…", true, None::<&str>)?;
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
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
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
        ])
        .setup(|app| {
            // Prefer bundled open-source kernel next to the installed app.
            if let Ok(resource) = app.path().resource_dir() {
                let kernel = resource.join("kernel");
                tailscale::set_kernel_dir(kernel);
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
