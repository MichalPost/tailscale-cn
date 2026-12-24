mod api;
mod commands;
mod tailscale;
mod tray;

use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, ShortcutState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main(app);
        }));
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["tray"])
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state == ShortcutState::Pressed
                        && shortcut.matches(Modifiers::ALT | Modifiers::SHIFT, Code::KeyT)
                    {
                        tray::toggle_main(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            commands::ts_probe,
            commands::ts_status,
            commands::ts_derp_map,
            commands::ts_netcheck_structured,
            commands::ts_upgrade_peer_direct,
            commands::ts_batch_upgrade_direct,
            commands::ts_rebind_and_punch,
            commands::ts_set_running,
            commands::ts_set_pref,
            commands::ts_set_string_pref,
            commands::ts_set_exit_node,
            commands::ts_ping,
            commands::ts_ping_detailed,
            commands::ts_open_url,
            commands::ts_login,
            commands::ts_force_reauth,
            commands::ts_logout,
            commands::ts_version,
            commands::ts_netcheck,
            commands::ts_exit_node_suggest,
            commands::ts_exit_node_list,
            commands::ts_file_targets,
            commands::ts_waiting_files,
            commands::ts_stat_paths,
            commands::ts_default_download_dir,
            commands::ts_file_send,
            commands::ts_file_receive,
            commands::ts_serve_status,
            commands::ts_serve_set,
            commands::ts_serve_publish,
            commands::ts_serve_remove,
            commands::ts_serve_reset,
            commands::ts_scan_local_ports,
            commands::ts_probe_endpoint,
            commands::ts_kernel_info,
            commands::ts_ensure_kernel,
            commands::ts_wake_kernel,
            commands::ts_stop_kernel,
            commands::ts_list_profiles,
            commands::ts_switch_profile,
            commands::ts_remove_profile,
            commands::ts_drive_list,
            commands::ts_drive_share,
            commands::ts_drive_unshare,
            commands::ts_drive_rename,
            commands::ts_webclient_status,
            commands::ts_ensure_webclient,
            commands::ts_drive_mounts,
            commands::ts_drive_mount_letter,
            commands::ts_drive_unmount_letter,
            commands::ts_lock_status,
            commands::ts_lock_guide,
            commands::ts_lock_action,
            commands::ts_ip_addrs,
            commands::ts_whois,
            commands::ts_webclient_url,
            commands::ts_ip_forward_hint,
            commands::ts_enable_ip_forward,
            commands::ts_fix_clash_bypass,
            commands::ts_dns_query,
            commands::ts_client_update_check,
            commands::ts_bugreport,
            commands::ts_metrics_print,
            commands::ts_appc_routes,
            commands::ts_quick_connect,
            commands::ts_doctor_run,
            commands::ts_build_metadata,
            commands::ts_check_github_release,
            commands::ts_set_shortcut_enabled,
            commands::ts_is_shortcut_enabled,
            commands::ts_tray_navigate,
            commands::ts_tray_hide,
            commands::ts_tray_quit,
            commands::api_clear_cache,
            commands::api_catalog,
            commands::api_raw_call,
            commands::api_test,
            commands::api_list_devices,
            commands::api_delete_device,
            commands::api_authorize_device,
            commands::api_set_device_name,
            commands::api_set_device_tags,
            commands::api_expire_device,
            commands::api_set_device_key_expiry,
            commands::api_set_device_routes,
            commands::api_set_device_ip,
            commands::api_get_dns,
            commands::api_set_dns_nameservers,
            commands::api_set_magic_dns,
            commands::api_set_dns_search_paths,
            commands::api_get_acl,
            commands::api_set_acl,
            commands::api_validate_acl,
            commands::api_preview_acl,
            commands::api_list_users,
            commands::api_set_user_role,
            commands::api_user_action,
            commands::api_list_keys,
            commands::api_create_auth_key,
            commands::api_delete_key,
            commands::api_get_settings,
            commands::api_patch_settings,
        ])
        .setup(|app| {
            if let Ok(resource) = app.path().resource_dir() {
                tailscale::set_kernel_dir(resource.join("kernel"));
            }

            let shortcut = commands::default_toggle_shortcut();
            let _ = app.global_shortcut().register(shortcut);

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .tooltip("TailCN · Tailscale 中文控制中心")
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left | MouseButton::Right,
                        button_state: MouseButtonState::Up,
                        position,
                        ..
                    } => {
                        tray::toggle_tray_flyout(tray.app_handle(), position.x, position.y);
                    }
                    TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        tray::show_main(tray.app_handle());
                    }
                    _ => {}
                });

            #[cfg(target_os = "linux")]
            {
                let initial_menu = tray::actions::build_linux_fallback_menu(app.handle(), None)?;
                tray_builder = tray_builder
                    .menu(&initial_menu)
                    .on_menu_event(|app, event| {
                        tray::actions::handle_menu_event(app, event.id().as_ref());
                    });
            }

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            let autostart_hidden = std::env::args().any(|a| a == "--autostart");
            if !autostart_hidden {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.emit("window-visibility", true);
                }
            }

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = tailscale::wake_kernel().await;
                tray::refresh_tray_async(&handle, true).await;
                loop {
                    tokio::time::sleep(std::time::Duration::from_secs(20)).await;
                    tray::refresh_tray_async(&handle, false).await;
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| match window.label() {
            "tray" => match event {
                tauri::WindowEvent::Focused(false) => {
                    tray::mark_tray_blur();
                    let _ = window.emit("tray-visibility", false);
                    let _ = window.hide();
                }
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    tray::mark_tray_blur();
                    let _ = window.emit("tray-visibility", false);
                    let _ = window.hide();
                    api.prevent_close();
                }
                _ => {}
            },
            "main" => {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    let _ = window.emit("window-visibility", false);
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| {
            eprintln!("TailCN runtime exited with error: {e}");
        });
}
