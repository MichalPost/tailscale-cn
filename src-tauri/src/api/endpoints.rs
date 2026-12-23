//! 云端控制面业务端点实现（并发 DNS 读取、设备/策略/用户/密钥全生命周期管理）。

use crate::api::client::{encode_segment, encoded_tailnet, send_api_call, uses_oauth};
use crate::api::models::{
    bool_field, opt_str, str_array, str_field, ApiAuth, ApiDevice, ApiKeyInfo, ApiUser,
    CreateAuthKeyRequest, DnsView, RawCall, RawCallResult, TailnetSettingsView,
};
use serde_json::{json, Value};

async fn get_json_str(auth: &ApiAuth, path: String) -> Result<String, String> {
    send_api_call(
        auth,
        RawCall {
            method: "GET".into(),
            path,
            body: None,
            content_type: None,
            accept: Some("application/json".into()),
            if_match: None,
        },
    )
    .await
    .map(|r| r.body)
}

async fn send_json_val(
    auth: &ApiAuth,
    method: &str,
    path: String,
    body: Option<Value>,
) -> Result<String, String> {
    send_api_call(
        auth,
        RawCall {
            method: method.into(),
            path,
            body: body.map(|b| b.to_string()),
            content_type: Some("application/json".into()),
            accept: Some("application/json".into()),
            if_match: None,
        },
    )
    .await
    .map(|r| r.body)
}

fn parse_devices(raw: &str) -> Result<Vec<ApiDevice>, String> {
    let v: Value = serde_json::from_str(raw).map_err(|e| e.to_string())?;
    let arr = v
        .get("devices")
        .and_then(|d| d.as_array())
        .ok_or_else(|| "响应缺少 devices 字段".to_string())?;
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
        .ok_or_else(|| "响应缺少 users 字段".to_string())?;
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

pub async fn raw_call(auth: ApiAuth, call: RawCall) -> Result<RawCallResult, String> {
    send_api_call(&auth, call).await
}

pub async fn test_auth(auth: ApiAuth) -> Result<String, String> {
    let kind = if uses_oauth(&auth) {
        "OAuth 客户端凭证"
    } else {
        "API 访问令牌"
    };
    let tn = encoded_tailnet(&auth);
    let raw = get_json_str(&auth, format!("/tailnet/{tn}/devices?fields=default")).await?;
    let devices = parse_devices(&raw)?;
    Ok(format!("{kind}验证通过 · 组网内可见 {} 台设备", devices.len()))
}

pub async fn list_devices(auth: ApiAuth) -> Result<Vec<ApiDevice>, String> {
    let tn = encoded_tailnet(&auth);
    let raw = get_json_str(&auth, format!("/tailnet/{tn}/devices?fields=all")).await?;
    parse_devices(&raw)
}

pub async fn delete_device(auth: ApiAuth, device_id: String) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(&auth, "DELETE", format!("/device/{id}"), None).await?;
    Ok(())
}

pub async fn authorize_device(
    auth: ApiAuth,
    device_id: String,
    authorized: bool,
) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(
        &auth,
        "POST",
        format!("/device/{id}/authorized"),
        Some(json!({ "authorized": authorized })),
    )
    .await?;
    Ok(())
}

pub async fn set_device_name(auth: ApiAuth, device_id: String, name: String) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(
        &auth,
        "POST",
        format!("/device/{id}/name"),
        Some(json!({ "name": name })),
    )
    .await?;
    Ok(())
}

pub async fn set_device_tags(
    auth: ApiAuth,
    device_id: String,
    tags: Vec<String>,
) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(
        &auth,
        "POST",
        format!("/device/{id}/tags"),
        Some(json!({ "tags": tags })),
    )
    .await?;
    Ok(())
}

pub async fn expire_device(auth: ApiAuth, device_id: String) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(&auth, "POST", format!("/device/{id}/expire"), None).await?;
    Ok(())
}

pub async fn set_device_key_expiry(
    auth: ApiAuth,
    device_id: String,
    key_expiry_disabled: bool,
) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(
        &auth,
        "POST",
        format!("/device/{id}/key"),
        Some(json!({ "keyExpiryDisabled": key_expiry_disabled })),
    )
    .await?;
    Ok(())
}

pub async fn set_device_routes(
    auth: ApiAuth,
    device_id: String,
    routes: Vec<String>,
) -> Result<Value, String> {
    let id = encode_segment(&device_id);
    let raw = send_json_val(
        &auth,
        "POST",
        format!("/device/{id}/routes"),
        Some(json!({ "routes": routes })),
    )
    .await?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub async fn set_device_ip(auth: ApiAuth, device_id: String, ipv4: String) -> Result<(), String> {
    let id = encode_segment(&device_id);
    send_json_val(
        &auth,
        "POST",
        format!("/device/{id}/ip"),
        Some(json!({ "ipv4": ipv4 })),
    )
    .await?;
    Ok(())
}

/// 并发复用连接池拉取三项 DNS 配置，消除原有 3 次串行等待。
pub async fn get_dns(auth: ApiAuth) -> Result<DnsView, String> {
    let tn = encoded_tailnet(&auth);
    let (ns_raw, pref_raw, search_raw) = tokio::try_join!(
        get_json_str(&auth, format!("/tailnet/{tn}/dns/nameservers")),
        get_json_str(&auth, format!("/tailnet/{tn}/dns/preferences")),
        get_json_str(&auth, format!("/tailnet/{tn}/dns/searchpaths"))
    )?;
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
    let tn = encoded_tailnet(&auth);
    send_json_val(
        &auth,
        "POST",
        format!("/tailnet/{tn}/dns/nameservers"),
        Some(json!({ "dns": nameservers })),
    )
    .await?;
    get_dns(auth).await
}

pub async fn set_magic_dns(auth: ApiAuth, magic_dns: bool) -> Result<DnsView, String> {
    let tn = encoded_tailnet(&auth);
    send_json_val(
        &auth,
        "POST",
        format!("/tailnet/{tn}/dns/preferences"),
        Some(json!({ "magicDNS": magic_dns })),
    )
    .await?;
    get_dns(auth).await
}

pub async fn set_dns_search_paths(
    auth: ApiAuth,
    search_paths: Vec<String>,
) -> Result<DnsView, String> {
    let tn = encoded_tailnet(&auth);
    send_json_val(
        &auth,
        "POST",
        format!("/tailnet/{tn}/dns/searchpaths"),
        Some(json!({ "searchPaths": search_paths })),
    )
    .await?;
    get_dns(auth).await
}

pub async fn get_acl(auth: ApiAuth) -> Result<(String, Option<String>), String> {
    let tn = encoded_tailnet(&auth);
    let r = send_api_call(
        &auth,
        RawCall {
            method: "GET".into(),
            path: format!("/tailnet/{tn}/acl"),
            body: None,
            content_type: None,
            accept: Some("application/hujson".into()),
            if_match: None,
        },
    )
    .await?;
    Ok((r.body, r.etag))
}

pub async fn set_acl(
    auth: ApiAuth,
    acl: String,
    etag: Option<String>,
) -> Result<(String, Option<String>), String> {
    let tn = encoded_tailnet(&auth);
    let r = send_api_call(
        &auth,
        RawCall {
            method: "POST".into(),
            path: format!("/tailnet/{tn}/acl"),
            body: Some(acl),
            content_type: Some("application/hujson".into()),
            accept: Some("application/hujson".into()),
            if_match: etag,
        },
    )
    .await?;
    Ok((r.body, r.etag))
}

pub async fn validate_acl(auth: ApiAuth, acl: String) -> Result<String, String> {
    let tn = encoded_tailnet(&auth);
    send_api_call(
        &auth,
        RawCall {
            method: "POST".into(),
            path: format!("/tailnet/{tn}/acl/validate"),
            body: Some(acl),
            content_type: Some("application/hujson".into()),
            accept: Some("application/json".into()),
            if_match: None,
        },
    )
    .await
    .map(|r| r.body)
}

pub async fn preview_acl(
    auth: ApiAuth,
    preview_type: String,
    preview_for: String,
) -> Result<String, String> {
    let tn = encoded_tailnet(&auth);
    send_json_val(
        &auth,
        "POST",
        format!("/tailnet/{tn}/acl/preview"),
        Some(json!({
            "type": preview_type,
            "previewFor": preview_for,
        })),
    )
    .await
}

pub async fn list_users(auth: ApiAuth) -> Result<Vec<ApiUser>, String> {
    let tn = encoded_tailnet(&auth);
    let raw = get_json_str(&auth, format!("/tailnet/{tn}/users?type=member&role=all")).await?;
    parse_users(&raw)
}

pub async fn set_user_role(auth: ApiAuth, user_id: String, role: String) -> Result<(), String> {
    let uid = encode_segment(&user_id);
    send_json_val(
        &auth,
        "POST",
        format!("/users/{uid}/role"),
        Some(json!({ "role": role })),
    )
    .await?;
    Ok(())
}

pub async fn user_action(auth: ApiAuth, user_id: String, action: String) -> Result<(), String> {
    let sub = match action.as_str() {
        "approve" | "suspend" | "restore" | "delete" => action.as_str(),
        _ => return Err(format!("未知用户管理操作：{action}")),
    };
    let uid = encode_segment(&user_id);
    send_json_val(&auth, "POST", format!("/users/{uid}/{sub}"), None).await?;
    Ok(())
}

pub async fn list_keys(auth: ApiAuth) -> Result<Vec<ApiKeyInfo>, String> {
    let tn = encoded_tailnet(&auth);
    let raw = get_json_str(&auth, format!("/tailnet/{tn}/keys?all=true")).await?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let arr = v
        .get("keys")
        .and_then(|d| d.as_array())
        .ok_or_else(|| "响应缺少 keys 字段".to_string())?;
    Ok(arr.iter().map(map_key).collect())
}

pub async fn create_auth_key(
    auth: ApiAuth,
    req: CreateAuthKeyRequest,
) -> Result<ApiKeyInfo, String> {
    let tn = encoded_tailnet(&auth);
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
    let raw = send_json_val(&auth, "POST", format!("/tailnet/{tn}/keys"), Some(body)).await?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(map_key(&v))
}

pub async fn delete_key(auth: ApiAuth, key_id: String) -> Result<(), String> {
    let tn = encoded_tailnet(&auth);
    let kid = encode_segment(&key_id);
    send_json_val(&auth, "DELETE", format!("/tailnet/{tn}/keys/{kid}"), None).await?;
    Ok(())
}

pub async fn get_settings(auth: ApiAuth) -> Result<TailnetSettingsView, String> {
    let tn = encoded_tailnet(&auth);
    let raw = get_json_str(&auth, format!("/tailnet/{tn}/settings")).await?;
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
        acls_externally_managed_on: v.get("aclsExternallyManagedOn").and_then(|x| x.as_bool()),
        acls_external_link: opt_str(&v, "aclsExternalLink"),
        route_selection: opt_str(&v, "routeSelection"),
    })
}

pub async fn patch_settings(auth: ApiAuth, patch: Value) -> Result<TailnetSettingsView, String> {
    let tn = encoded_tailnet(&auth);
    send_json_val(&auth, "PATCH", format!("/tailnet/{tn}/settings"), Some(patch)).await?;
    get_settings(auth).await
}
