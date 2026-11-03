//! Tailscale Control API (https://api.tailscale.com/api/v2)
//! Auth: personal API access token (tskey-api-…) **or** OAuth client credentials
//! (trust credentials) exchanged at /oauth/token. Login passwords cannot call the API.
//! Docs: https://tailscale.com/docs/features/oauth-clients
//!       https://tailscale.com/docs/reference/trust-credentials

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const API_BASE: &str = "https://api.tailscale.com/api/v2";
const OAUTH_TOKEN_URL: &str = "https://api.tailscale.com/api/v2/oauth/token";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ApiAuth {
    /// `"token"` (personal API access token) or `"oauth"` (client credentials).
    #[serde(default = "default_auth_mode")]
    pub mode: String,
    #[serde(default)]
    pub token: String,
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
    #[serde(default = "default_tailnet")]
    pub tailnet: String,
    /// Optional space-delimited scopes when requesting an OAuth access token.
    #[serde(default)]
    pub scopes: String,
    /// Optional space-delimited tags (devices:core / auth_keys).
    #[serde(default)]
    pub tags: String,
}

fn default_auth_mode() -> String {
    "token".into()
}
fn default_tailnet() -> String {
    "-".into()
}

struct CachedOauth {
    key: String,
    access: String,
    expires_at: Instant,
}

static OAUTH_CACHE: Mutex<Option<CachedOauth>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiDevice {
    pub id: String,
    pub node_id: String,
    pub hostname: String,
    pub name: String,
    pub user: String,
    pub os: String,
    pub addresses: Vec<String>,
    pub authorized: bool,
    pub connected_to_control: bool,
    pub last_seen: Option<String>,
    pub client_version: String,
    pub update_available: bool,
    pub tags: Vec<String>,
    pub is_external: bool,
    pub key_expiry_disabled: bool,
    pub expires: Option<String>,
    pub advertised_routes: Vec<String>,
    pub enabled_routes: Vec<String>,
    pub blocks_incoming_connections: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiUser {
    pub id: String,
    pub login_name: String,
    pub display_name: String,
    pub profile_pic_url: String,
    pub role: String,
    pub status: String,
    pub created: String,
    pub last_seen: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiKeyInfo {
    pub id: String,
    pub key: Option<String>,
    pub key_type: String,
    pub description: String,
    pub created: String,
    pub expires: Option<String>,
    pub revoked: Option<String>,
    pub invalid: Option<bool>,
    pub scopes: Vec<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsView {
    pub nameservers: Vec<String>,
    pub magic_dns: bool,
    pub search_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TailnetSettingsView {
    pub devices_approval_on: Option<bool>,
    pub devices_auto_updates_on: Option<bool>,
    pub devices_key_duration_days: Option<i64>,
    pub users_approval_on: Option<bool>,
    pub network_flow_logging_on: Option<bool>,
    pub https_enabled: Option<bool>,
    pub posture_identity_collection_on: Option<bool>,
    pub acls_externally_managed_on: Option<bool>,
    pub acls_external_link: Option<String>,
    pub route_selection: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAuthKeyRequest {
    pub description: String,
    pub reusable: bool,
    pub ephemeral: bool,
    pub preauthorized: bool,
    pub tags: Vec<String>,
    pub expiry_seconds: Option<i64>,
}

fn normalize_tailnet(tailnet: &str) -> String {
    let t = tailnet.trim();
    if t.is_empty() {
        "-".into()
    } else {
        t.to_string()
    }
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("TailCN/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())
}

fn uses_oauth(auth: &ApiAuth) -> bool {
    auth.mode.eq_ignore_ascii_case("oauth")
        || (auth.token.trim().is_empty()
            && !auth.client_id.trim().is_empty()
            && !auth.client_secret.trim().is_empty())
}

/// Resolve a Bearer access token from personal API key or OAuth client credentials.
pub async fn resolve_token(auth: &ApiAuth) -> Result<String, String> {
    if uses_oauth(auth) {
        return oauth_access_token(auth).await;
    }
    let token = auth.token.trim();
    if token.is_empty() {
        return Err(
            "请填写 API 访问令牌，或改用 OAuth 客户端（信任凭证）ID / 密钥".into(),
        );
    }
    if !token.starts_with("tskey-") {
        return Err("令牌格式看起来不对，应以 tskey- 开头".into());
    }
    Ok(token.to_string())
}

async fn oauth_access_token(auth: &ApiAuth) -> Result<String, String> {
    let client_id = auth.client_id.trim();
    let client_secret = auth.client_secret.trim();
    if client_id.is_empty() || client_secret.is_empty() {
        return Err("OAuth 模式需要客户端 ID 和客户端密钥（信任凭证）".into());
    }
    let scopes = auth.scopes.trim();
    let tags = auth.tags.trim();
    let cache_key = format!("{client_id}|{scopes}|{tags}");

    if let Ok(guard) = OAUTH_CACHE.lock() {
        if let Some(cached) = guard.as_ref() {
            if cached.key == cache_key && Instant::now() < cached.expires_at {
                return Ok(cached.access.clone());
            }
        }
    }

    let mut form = vec![
        ("client_id", client_id.to_string()),
        ("client_secret", client_secret.to_string()),
    ];
    if !scopes.is_empty() {
        form.push(("scope", scopes.to_string()));
    }
    if !tags.is_empty() {
        form.push(("tags", tags.to_string()));
    }

    let resp = client()?
        .post(OAUTH_TOKEN_URL)
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("OAuth 换票失败：{e}"))?;
    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("OAuth 换票 {status}: {text}"));
    }
    let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let access = v
        .get("access_token")
        .and_then(|x| x.as_str())
        .ok_or_else(|| "OAuth 响应缺少 access_token".to_string())?
        .to_string();
    let expires_in = v
        .get("expires_in")
        .and_then(|x| x.as_u64())
        .unwrap_or(3600);
    // Refresh ~60s early; token lifetime is 1 hour per docs.
    let ttl = expires_in.saturating_sub(60).max(30);

    if let Ok(mut guard) = OAUTH_CACHE.lock() {
        *guard = Some(CachedOauth {
            key: cache_key,
            access: access.clone(),
            expires_at: Instant::now() + Duration::from_secs(ttl),
        });
    }
    Ok(access)
}

async fn request(
    auth: &ApiAuth,
    method: reqwest::Method,
    path: &str,
    body: Option<Value>,
    accept: Option<&str>,
) -> Result<(String, Option<String>), String> {
    let token = resolve_token(auth).await?;

    let url = if path.starts_with("http") {
        path.to_string()
    } else {
        format!(
            "{API_BASE}{}",
            if path.starts_with('/') {
                path.to_string()
            } else {
                format!("/{path}")
            }
        )
    };

    let mut req = client()?
        .request(method, &url)
        .bearer_auth(&token)
        .header("Content-Type", "application/json");

    if let Some(a) = accept {
        req = req.header("Accept", a);
    }
    if let Some(b) = body {
        req = req.json(&b);
    }

    let resp = req.send().await.map_err(|e| format!("网络请求失败：{e}"))?;
    let status = resp.status();
    let etag = resp
        .headers()
        .get("etag")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let text = resp.text().await.map_err(|e| e.to_string())?;

    if !status.is_success() {
        let msg = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|v| {
                v.get("message")
                    .and_then(|m| m.as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or(text);
        return Err(format!("API {status}: {msg}"));
    }
    Ok((text, etag))
}

fn parse_devices(raw: &str) -> Result<Vec<ApiDevice>, String> {
    let v: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let arr = v
        .get("devices")
        .and_then(|d| d.as_array())
        .ok_or_else(|| "响应缺少 devices".to_string())?;
    let mut out = Vec::with_capacity(arr.len());
    for d in arr {
        out.push(ApiDevice {
            id: str_field(d, "id"),
            node_id: str_field(d, "nodeId"),
            hostname: str_field(d, "hostname"),
            name: str_field(d, "name"),
            user: str_field(d, "user"),
            os: str_field(d, "os"),
            addresses: str_array(d, "addresses"),
            authorized: bool_field(d, "authorized"),
            connected_to_control: bool_field(d, "connectedToControl"),
            last_seen: opt_str(d, "lastSeen"),
            client_version: str_field(d, "clientVersion"),
            update_available: bool_field(d, "updateAvailable"),
            tags: str_array(d, "tags"),
            is_external: bool_field(d, "isExternal"),
            key_expiry_disabled: bool_field(d, "keyExpiryDisabled"),
            expires: opt_str(d, "expires"),
            advertised_routes: str_array(d, "advertisedRoutes"),
            enabled_routes: str_array(d, "enabledRoutes"),
            blocks_incoming_connections: bool_field(d, "blocksIncomingConnections"),
        });
    }
    Ok(out)
}

fn parse_users(raw: &str) -> Result<Vec<ApiUser>, String> {
    let v: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let arr = v
        .get("users")
        .and_then(|d| d.as_array())
        .ok_or_else(|| "响应缺少 users".to_string())?;
    Ok(arr
        .iter()
        .map(|u| ApiUser {
            id: str_field(u, "id"),
            login_name: str_field(u, "loginName"),
            display_name: str_field(u, "displayName"),
            profile_pic_url: str_field(u, "profilePicUrl"),
            role: str_field(u, "role"),
            status: str_field(u, "status"),
            created: str_field(u, "created"),
            last_seen: opt_str(u, "lastSeen"),
        })
        .collect())
}

fn parse_keys(raw: &str) -> Result<Vec<ApiKeyInfo>, String> {
    let v: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let arr = v
        .get("keys")
        .and_then(|d| d.as_array())
        .ok_or_else(|| "响应缺少 keys".to_string())?;
    Ok(arr.iter().map(map_key).collect())
}

fn map_key(k: &Value) -> ApiKeyInfo {
    ApiKeyInfo {
        id: str_field(k, "id"),
        key: opt_str(k, "key"),
        key_type: str_field(k, "keyType"),
        description: str_field(k, "description"),
        created: str_field(k, "created"),
        expires: opt_str(k, "expires"),
        revoked: opt_str(k, "revoked"),
        invalid: k.get("invalid").and_then(|x| x.as_bool()),
        scopes: str_array(k, "scopes"),
        tags: str_array(k, "tags"),
    }
}

fn str_field(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn opt_str(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(|s| s.to_string())
}

fn bool_field(v: &Value, key: &str) -> bool {
    v.get(key).and_then(|x| x.as_bool()).unwrap_or(false)
}

fn str_array(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default()
}

pub async fn test_auth(auth: ApiAuth) -> Result<String, String> {
    let kind = if uses_oauth(&auth) {
        "OAuth 客户端"
    } else {
        "API 访问令牌"
    };
    let tn = normalize_tailnet(&auth.tailnet);
    let (raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/devices?fields=default"),
        None,
        None,
    )
    .await?;
    let devices = parse_devices(&raw)?;
    Ok(format!(
        "{kind}有效 · 组网内可见 {} 台设备",
        devices.len()
    ))
}

pub async fn list_devices(auth: ApiAuth) -> Result<Vec<ApiDevice>, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let (raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/devices?fields=all"),
        None,
        None,
    )
    .await?;
    parse_devices(&raw)
}

pub async fn delete_device(auth: ApiAuth, device_id: String) -> Result<(), String> {
    request(
        &auth,
        reqwest::Method::DELETE,
        &format!("/device/{device_id}"),
        None,
        None,
    )
    .await?;
    Ok(())
}

pub async fn authorize_device(
    auth: ApiAuth,
    device_id: String,
    authorized: bool,
) -> Result<(), String> {
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/device/{device_id}/authorized"),
        Some(json!({ "authorized": authorized })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_name(
    auth: ApiAuth,
    device_id: String,
    name: String,
) -> Result<(), String> {
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/device/{device_id}/name"),
        Some(json!({ "name": name })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_tags(
    auth: ApiAuth,
    device_id: String,
    tags: Vec<String>,
) -> Result<(), String> {
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/device/{device_id}/tags"),
        Some(json!({ "tags": tags })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn expire_device(auth: ApiAuth, device_id: String) -> Result<(), String> {
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/device/{device_id}/expire"),
        None,
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_key_expiry(
    auth: ApiAuth,
    device_id: String,
    key_expiry_disabled: bool,
) -> Result<(), String> {
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/device/{device_id}/key"),
        Some(json!({ "keyExpiryDisabled": key_expiry_disabled })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_routes(
    auth: ApiAuth,
    device_id: String,
    routes: Vec<String>,
) -> Result<Value, String> {
    let (raw, _) = request(
        &auth,
        reqwest::Method::POST,
        &format!("/device/{device_id}/routes"),
        Some(json!({ "routes": routes })),
        None,
    )
    .await?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub async fn get_dns(auth: ApiAuth) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let (ns_raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/dns/nameservers"),
        None,
        None,
    )
    .await?;
    let (pref_raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/dns/preferences"),
        None,
        None,
    )
    .await?;
    let (search_raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/dns/searchpaths"),
        None,
        None,
    )
    .await?;

    let ns: Value = serde_json::from_str(&ns_raw).map_err(|e| e.to_string())?;
    let pref: Value = serde_json::from_str(&pref_raw).map_err(|e| e.to_string())?;
    let search: Value = serde_json::from_str(&search_raw).map_err(|e| e.to_string())?;

    Ok(DnsView {
        nameservers: str_array(&ns, "dns"),
        magic_dns: bool_field(&pref, "magicDNS"),
        search_paths: str_array(&search, "searchPaths"),
    })
}

pub async fn set_dns_nameservers(
    auth: ApiAuth,
    nameservers: Vec<String>,
) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/dns/nameservers"),
        Some(json!({ "dns": nameservers })),
        None,
    )
    .await?;
    get_dns(auth).await
}

pub async fn set_magic_dns(auth: ApiAuth, magic_dns: bool) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/dns/preferences"),
        Some(json!({ "magicDNS": magic_dns })),
        None,
    )
    .await?;
    get_dns(auth).await
}

pub async fn set_dns_search_paths(
    auth: ApiAuth,
    search_paths: Vec<String>,
) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    request(
        &auth,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/dns/searchpaths"),
        Some(json!({ "searchPaths": search_paths })),
        None,
    )
    .await?;
    get_dns(auth).await
}

pub async fn get_acl(auth: ApiAuth) -> Result<(String, Option<String>), String> {
    let tn = normalize_tailnet(&auth.tailnet);
    request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/acl"),
        None,
        Some("application/hujson"),
    )
    .await
}

pub async fn set_acl(
    auth: ApiAuth,
    acl: String,
    etag: Option<String>,
) -> Result<(String, Option<String>), String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let token = resolve_token(&auth).await?;
    let url = format!("{API_BASE}/tailnet/{tn}/acl");
    let mut req = client()?
        .request(reqwest::Method::POST, &url)
        .bearer_auth(&token)
        .header("Content-Type", "application/hujson")
        .header("Accept", "application/hujson")
        .body(acl);

    if let Some(tag) = etag.filter(|t| !t.is_empty()) {
        req = req.header("If-Match", tag);
    }

    let resp = req.send().await.map_err(|e| format!("网络请求失败：{e}"))?;
    let status = resp.status();
    let new_etag = resp
        .headers()
        .get("etag")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let text = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("API {status}: {text}"));
    }
    Ok((text, new_etag))
}

pub async fn list_users(auth: ApiAuth) -> Result<Vec<ApiUser>, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let (raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/users?type=member&role=all"),
        None,
        None,
    )
    .await?;
    parse_users(&raw)
}

pub async fn list_keys(auth: ApiAuth) -> Result<Vec<ApiKeyInfo>, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let (raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/keys?all=true"),
        None,
        None,
    )
    .await?;
    parse_keys(&raw)
}

pub async fn create_auth_key(
    auth: ApiAuth,
    req: CreateAuthKeyRequest,
) -> Result<ApiKeyInfo, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let mut body = json!({
        "keyType": "auth",
        "description": req.description,
        "capabilities": {
            "devices": {
                "create": {
                    "reusable": req.reusable,
                    "ephemeral": req.ephemeral,
                    "preauthorized": req.preauthorized,
                    "tags": req.tags,
                }
            }
        }
    });
    if let Some(sec) = req.expiry_seconds {
        body["expirySeconds"] = json!(sec);
    }
    let (raw, _) = request(
        &auth,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/keys"),
        Some(body),
        None,
    )
    .await?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(map_key(&v))
}

pub async fn delete_key(auth: ApiAuth, key_id: String) -> Result<(), String> {
    let tn = normalize_tailnet(&auth.tailnet);
    request(
        &auth,
        reqwest::Method::DELETE,
        &format!("/tailnet/{tn}/keys/{key_id}"),
        None,
        None,
    )
    .await?;
    Ok(())
}

pub async fn get_settings(auth: ApiAuth) -> Result<TailnetSettingsView, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    let (raw, _) = request(
        &auth,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/settings"),
        None,
        None,
    )
    .await?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(TailnetSettingsView {
        devices_approval_on: v.get("devicesApprovalOn").and_then(|x| x.as_bool()),
        devices_auto_updates_on: v.get("devicesAutoUpdatesOn").and_then(|x| x.as_bool()),
        devices_key_duration_days: v.get("devicesKeyDurationDays").and_then(|x| x.as_i64()),
        users_approval_on: v.get("usersApprovalOn").and_then(|x| x.as_bool()),
        network_flow_logging_on: v.get("networkFlowLoggingOn").and_then(|x| x.as_bool()),
        https_enabled: v.get("httpsEnabled").and_then(|x| x.as_bool()),
        posture_identity_collection_on: v
            .get("postureIdentityCollectionOn")
            .and_then(|x| x.as_bool()),
        acls_externally_managed_on: v
            .get("aclsExternallyManagedOn")
            .and_then(|x| x.as_bool()),
        acls_external_link: opt_str(&v, "aclsExternalLink"),
        route_selection: opt_str(&v, "routeSelection"),
    })
}

pub async fn patch_settings(
    auth: ApiAuth,
    patch: Value,
) -> Result<TailnetSettingsView, String> {
    let tn = normalize_tailnet(&auth.tailnet);
    request(
        &auth,
        reqwest::Method::PATCH,
        &format!("/tailnet/{tn}/settings"),
        Some(patch),
        None,
    )
    .await?;
    get_settings(auth).await
}
