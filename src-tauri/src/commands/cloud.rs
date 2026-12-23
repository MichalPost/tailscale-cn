//! 云端控制面 API Tauri 命令薄封装层（≤220 行）。

use crate::api;

#[tauri::command]
pub fn api_clear_cache() {
    api::clear_oauth_cache();
}

#[tauri::command]
pub fn api_catalog() -> Vec<serde_json::Value> {
    api::api_catalog()
}

#[tauri::command]
pub async fn api_raw_call(
    auth: api::ApiAuth,
    call: api::RawCall,
) -> Result<api::RawCallResult, String> {
    api::raw_call(auth, call).await
}

#[tauri::command]
pub async fn api_test(auth: api::ApiAuth) -> Result<String, String> {
    api::test_auth(auth).await
}

#[tauri::command]
pub async fn api_list_devices(auth: api::ApiAuth) -> Result<Vec<api::ApiDevice>, String> {
    api::list_devices(auth).await
}

#[tauri::command]
pub async fn api_delete_device(auth: api::ApiAuth, device_id: String) -> Result<(), String> {
    api::delete_device(auth, device_id).await
}

#[tauri::command]
pub async fn api_authorize_device(
    auth: api::ApiAuth,
    device_id: String,
    authorized: bool,
) -> Result<(), String> {
    api::authorize_device(auth, device_id, authorized).await
}

#[tauri::command]
pub async fn api_set_device_name(
    auth: api::ApiAuth,
    device_id: String,
    name: String,
) -> Result<(), String> {
    api::set_device_name(auth, device_id, name).await
}

#[tauri::command]
pub async fn api_set_device_tags(
    auth: api::ApiAuth,
    device_id: String,
    tags: Vec<String>,
) -> Result<(), String> {
    api::set_device_tags(auth, device_id, tags).await
}

#[tauri::command]
pub async fn api_expire_device(auth: api::ApiAuth, device_id: String) -> Result<(), String> {
    api::expire_device(auth, device_id).await
}

#[tauri::command]
pub async fn api_set_device_key_expiry(
    auth: api::ApiAuth,
    device_id: String,
    key_expiry_disabled: bool,
) -> Result<(), String> {
    api::set_device_key_expiry(auth, device_id, key_expiry_disabled).await
}

#[tauri::command]
pub async fn api_set_device_routes(
    auth: api::ApiAuth,
    device_id: String,
    routes: Vec<String>,
) -> Result<serde_json::Value, String> {
    api::set_device_routes(auth, device_id, routes).await
}

#[tauri::command]
pub async fn api_set_device_ip(
    auth: api::ApiAuth,
    device_id: String,
    ipv4: String,
) -> Result<(), String> {
    api::set_device_ip(auth, device_id, ipv4).await
}

#[tauri::command]
pub async fn api_get_dns(auth: api::ApiAuth) -> Result<api::DnsView, String> {
    api::get_dns(auth).await
}

#[tauri::command]
pub async fn api_set_dns_nameservers(
    auth: api::ApiAuth,
    nameservers: Vec<String>,
) -> Result<api::DnsView, String> {
    api::set_dns_nameservers(auth, nameservers).await
}

#[tauri::command]
pub async fn api_set_magic_dns(
    auth: api::ApiAuth,
    magic_dns: bool,
) -> Result<api::DnsView, String> {
    api::set_magic_dns(auth, magic_dns).await
}

#[tauri::command]
pub async fn api_set_dns_search_paths(
    auth: api::ApiAuth,
    search_paths: Vec<String>,
) -> Result<api::DnsView, String> {
    api::set_dns_search_paths(auth, search_paths).await
}

#[tauri::command]
pub async fn api_get_acl(auth: api::ApiAuth) -> Result<(String, Option<String>), String> {
    api::get_acl(auth).await
}

#[tauri::command]
pub async fn api_set_acl(
    auth: api::ApiAuth,
    acl: String,
    etag: Option<String>,
) -> Result<(String, Option<String>), String> {
    api::set_acl(auth, acl, etag).await
}

#[tauri::command]
pub async fn api_validate_acl(auth: api::ApiAuth, acl: String) -> Result<String, String> {
    api::validate_acl(auth, acl).await
}

#[tauri::command]
pub async fn api_preview_acl(
    auth: api::ApiAuth,
    preview_type: String,
    preview_for: String,
) -> Result<String, String> {
    api::preview_acl(auth, preview_type, preview_for).await
}

#[tauri::command]
pub async fn api_list_users(auth: api::ApiAuth) -> Result<Vec<api::ApiUser>, String> {
    api::list_users(auth).await
}

#[tauri::command]
pub async fn api_set_user_role(
    auth: api::ApiAuth,
    user_id: String,
    role: String,
) -> Result<(), String> {
    api::set_user_role(auth, user_id, role).await
}

#[tauri::command]
pub async fn api_user_action(
    auth: api::ApiAuth,
    user_id: String,
    action: String,
) -> Result<(), String> {
    api::user_action(auth, user_id, action).await
}

#[tauri::command]
pub async fn api_list_keys(auth: api::ApiAuth) -> Result<Vec<api::ApiKeyInfo>, String> {
    api::list_keys(auth).await
}

#[tauri::command]
pub async fn api_create_auth_key(
    auth: api::ApiAuth,
    req: api::CreateAuthKeyRequest,
) -> Result<api::ApiKeyInfo, String> {
    api::create_auth_key(auth, req).await
}

#[tauri::command]
pub async fn api_delete_key(auth: api::ApiAuth, key_id: String) -> Result<(), String> {
    api::delete_key(auth, key_id).await
}

#[tauri::command]
pub async fn api_get_settings(auth: api::ApiAuth) -> Result<api::TailnetSettingsView, String> {
    api::get_settings(auth).await
}

#[tauri::command]
pub async fn api_patch_settings(
    auth: api::ApiAuth,
    patch: serde_json::Value,
) -> Result<api::TailnetSettingsView, String> {
    api::patch_settings(auth, patch).await
}
