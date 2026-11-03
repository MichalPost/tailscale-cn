//! Tailscale Control API (https://api.tailscale.com/api/v2)
//! Auth requires an API access token (tskey-api-…) or OAuth-derived token —
//! ordinary login passwords cannot call the API.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const API_BASE: &str = "https://api.tailscale.com/api/v2";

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
        .timeout(std::time::Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())
}

async fn request(
    token: &str,
    method: reqwest::Method,
    path: &str,
    body: Option<Value>,
    accept: Option<&str>,
) -> Result<(String, Option<String>), String> {
    let token = token.trim();
    if token.is_empty() {
        return Err("请先填写 API 访问令牌（在管理后台「密钥」页生成）".into());
    }
    if !(token.starts_with("tskey-api-")
        || token.starts_with("tskey-client-")
        || token.starts_with("tskey-auth-")
        || token.starts_with("tskey-"))
    {
        return Err("令牌格式看起来不对，应以 tskey- 开头".into());
    }

    let url = if path.starts_with("http") {
        path.to_string()
    } else {
        format!("{API_BASE}{}", if path.starts_with('/') { path.to_string() } else { format!("/{path}") })
    };

    let mut req = client()?
        .request(method, &url)
        .bearer_auth(token)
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

pub async fn test_token(token: String, tailnet: String) -> Result<String, String> {
    let tn = normalize_tailnet(&tailnet);
    let (raw, _) = request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/devices?fields=default"),
        None,
        None,
    )
    .await?;
    let devices = parse_devices(&raw)?;
    Ok(format!("凭证有效 · 组网内可见 {} 台设备", devices.len()))
}

pub async fn list_devices(token: String, tailnet: String) -> Result<Vec<ApiDevice>, String> {
    let tn = normalize_tailnet(&tailnet);
    let (raw, _) = request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/devices?fields=all"),
        None,
        None,
    )
    .await?;
    parse_devices(&raw)
}

pub async fn delete_device(token: String, device_id: String) -> Result<(), String> {
    request(
        &token,
        reqwest::Method::DELETE,
        &format!("/device/{device_id}"),
        None,
        None,
    )
    .await?;
    Ok(())
}

pub async fn authorize_device(
    token: String,
    device_id: String,
    authorized: bool,
) -> Result<(), String> {
    request(
        &token,
        reqwest::Method::POST,
        &format!("/device/{device_id}/authorized"),
        Some(json!({ "authorized": authorized })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_name(
    token: String,
    device_id: String,
    name: String,
) -> Result<(), String> {
    request(
        &token,
        reqwest::Method::POST,
        &format!("/device/{device_id}/name"),
        Some(json!({ "name": name })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_tags(
    token: String,
    device_id: String,
    tags: Vec<String>,
) -> Result<(), String> {
    request(
        &token,
        reqwest::Method::POST,
        &format!("/device/{device_id}/tags"),
        Some(json!({ "tags": tags })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn expire_device(token: String, device_id: String) -> Result<(), String> {
    request(
        &token,
        reqwest::Method::POST,
        &format!("/device/{device_id}/expire"),
        None,
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_key_expiry(
    token: String,
    device_id: String,
    key_expiry_disabled: bool,
) -> Result<(), String> {
    request(
        &token,
        reqwest::Method::POST,
        &format!("/device/{device_id}/key"),
        Some(json!({ "keyExpiryDisabled": key_expiry_disabled })),
        None,
    )
    .await?;
    Ok(())
}

pub async fn set_device_routes(
    token: String,
    device_id: String,
    routes: Vec<String>,
) -> Result<Value, String> {
    let (raw, _) = request(
        &token,
        reqwest::Method::POST,
        &format!("/device/{device_id}/routes"),
        Some(json!({ "routes": routes })),
        None,
    )
    .await?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub async fn get_dns(token: String, tailnet: String) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&tailnet);
    let (ns_raw, _) = request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/dns/nameservers"),
        None,
        None,
    )
    .await?;
    let (pref_raw, _) = request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/dns/preferences"),
        None,
        None,
    )
    .await?;
    let (search_raw, _) = request(
        &token,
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
    token: String,
    tailnet: String,
    nameservers: Vec<String>,
) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&tailnet);
    request(
        &token,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/dns/nameservers"),
        Some(json!({ "dns": nameservers })),
        None,
    )
    .await?;
    get_dns(token, tn).await
}

pub async fn set_magic_dns(
    token: String,
    tailnet: String,
    magic_dns: bool,
) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&tailnet);
    request(
        &token,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/dns/preferences"),
        Some(json!({ "magicDNS": magic_dns })),
        None,
    )
    .await?;
    get_dns(token, tn).await
}

pub async fn set_dns_search_paths(
    token: String,
    tailnet: String,
    search_paths: Vec<String>,
) -> Result<DnsView, String> {
    let tn = normalize_tailnet(&tailnet);
    request(
        &token,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/dns/searchpaths"),
        Some(json!({ "searchPaths": search_paths })),
        None,
    )
    .await?;
    get_dns(token, tn).await
}

pub async fn get_acl(token: String, tailnet: String) -> Result<(String, Option<String>), String> {
    let tn = normalize_tailnet(&tailnet);
    request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/acl"),
        None,
        Some("application/hujson"),
    )
    .await
}

pub async fn set_acl(
    token: String,
    tailnet: String,
    acl: String,
    etag: Option<String>,
) -> Result<(String, Option<String>), String> {
    let tn = normalize_tailnet(&tailnet);
    let token_trim = token.trim().to_string();
    let url = format!("{API_BASE}/tailnet/{tn}/acl");
    let mut req = client()?
        .request(reqwest::Method::POST, &url)
        .bearer_auth(&token_trim)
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

pub async fn list_users(token: String, tailnet: String) -> Result<Vec<ApiUser>, String> {
    let tn = normalize_tailnet(&tailnet);
    let (raw, _) = request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/users?type=member&role=all"),
        None,
        None,
    )
    .await?;
    parse_users(&raw)
}

pub async fn list_keys(token: String, tailnet: String) -> Result<Vec<ApiKeyInfo>, String> {
    let tn = normalize_tailnet(&tailnet);
    let (raw, _) = request(
        &token,
        reqwest::Method::GET,
        &format!("/tailnet/{tn}/keys?all=true"),
        None,
        None,
    )
    .await?;
    parse_keys(&raw)
}

pub async fn create_auth_key(
    token: String,
    tailnet: String,
    req: CreateAuthKeyRequest,
) -> Result<ApiKeyInfo, String> {
    let tn = normalize_tailnet(&tailnet);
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
        &token,
        reqwest::Method::POST,
        &format!("/tailnet/{tn}/keys"),
        Some(body),
        None,
    )
    .await?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(map_key(&v))
}

pub async fn delete_key(token: String, tailnet: String, key_id: String) -> Result<(), String> {
    let tn = normalize_tailnet(&tailnet);
    request(
        &token,
        reqwest::Method::DELETE,
        &format!("/tailnet/{tn}/keys/{key_id}"),
        None,
        None,
    )
    .await?;
    Ok(())
}

pub async fn get_settings(
    token: String,
    tailnet: String,
) -> Result<TailnetSettingsView, String> {
    let tn = normalize_tailnet(&tailnet);
    let (raw, _) = request(
        &token,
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
    token: String,
    tailnet: String,
    patch: Value,
) -> Result<TailnetSettingsView, String> {
    let tn = normalize_tailnet(&tailnet);
    request(
        &token,
        reqwest::Method::PATCH,
        &format!("/tailnet/{tn}/settings"),
        Some(patch),
        None,
    )
    .await?;
    get_settings(token, tn).await
}
