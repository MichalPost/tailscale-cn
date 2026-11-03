mod tailscale;

use tailscale::StatusView;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            ts_probe,
            ts_status,
            ts_set_running,
            ts_set_pref,
            ts_set_exit_node,
            ts_ping,
            ts_login,
            ts_logout,
            ts_version,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
