//! Remaining Tailscale Control API surface + generic raw caller.
//! Spec: https://api.tailscale.com/api/v2
#![allow(dead_code)]

use crate::api::{self, ApiAuth};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const API_BASE: &str = "https://api.tailscale.com/api/v2";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawCall {
    pub method: String,
    pub path: String,
    pub body: Option<String>,
    pub content_type: Option<String>,
    pub accept: Option<String>,
    pub if_match: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawCallResult {
    pub status: u16,
    pub body: String,
    pub etag: Option<String>,
}

fn tn(auth: &ApiAuth) -> String {
    let t = auth.tailnet.trim();
    if t.is_empty() {
        "-".into()
    } else {
        t.to_string()
    }
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("TailCN/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

/// Escape hatch: call any Control API path with the resolved Bearer token.
pub async fn raw_call(auth: ApiAuth, call: RawCall) -> Result<RawCallResult, String> {
    let token = api::resolve_token(&auth).await?;
    let method = call
        .method
        .parse::<reqwest::Method>()
        .map_err(|_| format!("不支持的 HTTP 方法：{}", call.method))?;
    let path = call.path.trim();
    if path.is_empty() {
        return Err("path 不能为空".into());
    }
    let url = if path.starts_with("http") {
        path.to_string()
    } else if path.starts_with('/') {
        format!("{API_BASE}{path}")
    } else {
        format!("{API_BASE}/{path}")
    };

    let mut req = client()?.request(method, &url).bearer_auth(&token);
    let ct = call
        .content_type
        .unwrap_or_else(|| "application/json".into());
    req = req.header("Content-Type", ct);
    if let Some(a) = call.accept {
        req = req.header("Accept", a);
    }
    if let Some(im) = call.if_match.filter(|s| !s.is_empty()) {
        req = req.header("If-Match", im);
    }
    if let Some(body) = call.body {
        req = req.body(body);
    }

    let resp = req.send().await.map_err(|e| format!("网络请求失败：{e}"))?;
    let status = resp.status().as_u16();
    let etag = resp
        .headers()
        .get("etag")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let body = resp.text().await.map_err(|e| e.to_string())?;
    if !(200..300).contains(&status) {
        let msg = serde_json::from_str::<Value>(&body)
            .ok()
            .and_then(|v| v.get("message")?.as_str().map(|s| s.to_string()))
            .unwrap_or_else(|| body.clone());
        return Err(format!("API {status}: {msg}"));
    }
    Ok(RawCallResult { status, body, etag })
}

async fn json_get(auth: &ApiAuth, path: &str) -> Result<String, String> {
    raw_call(
        auth.clone(),
        RawCall {
            method: "GET".into(),
            path: path.into(),
            body: None,
            content_type: None,
            accept: Some("application/json".into()),
            if_match: None,
        },
    )
    .await
    .map(|r| r.body)
}

async fn json_send(
    auth: &ApiAuth,
    method: &str,
    path: &str,
    body: Option<Value>,
) -> Result<String, String> {
    raw_call(
        auth.clone(),
        RawCall {
            method: method.into(),
            path: path.into(),
            body: body.map(|b| b.to_string()),
            content_type: Some("application/json".into()),
            accept: Some("application/json".into()),
            if_match: None,
        },
    )
    .await
    .map(|r| r.body)
}

pub async fn get_device(auth: ApiAuth, device_id: String) -> Result<String, String> {
    json_get(&auth, &format!("/device/{device_id}")).await
}

pub async fn set_device_ip(
    auth: ApiAuth,
    device_id: String,
    ipv4: String,
) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!("/device/{device_id}/ip"),
        Some(json!({ "ipv4": ipv4 })),
    )
    .await?;
    Ok(())
}

pub async fn get_device_attributes(auth: ApiAuth, device_id: String) -> Result<String, String> {
    json_get(&auth, &format!("/device/{device_id}/attributes")).await
}

pub async fn set_device_attribute(
    auth: ApiAuth,
    device_id: String,
    attribute_key: String,
    value: Value,
) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!("/device/{device_id}/attributes/{attribute_key}"),
        Some(json!({ "value": value })),
    )
    .await?;
    Ok(())
}

pub async fn delete_device_attribute(
    auth: ApiAuth,
    device_id: String,
    attribute_key: String,
) -> Result<(), String> {
    json_send(
        &auth,
        "DELETE",
        &format!("/device/{device_id}/attributes/{attribute_key}"),
        None,
    )
    .await?;
    Ok(())
}

pub async fn get_split_dns(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/dns/split-dns", tn(&auth))).await
}

pub async fn put_split_dns(auth: ApiAuth, split_dns: Value) -> Result<String, String> {
    json_send(
        &auth,
        "PUT",
        &format!("/tailnet/{}/dns/split-dns", tn(&auth)),
        Some(split_dns),
    )
    .await
}

pub async fn get_dns_configuration(auth: ApiAuth) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/dns/configuration", tn(&auth)),
    )
    .await
}

pub async fn set_dns_configuration(auth: ApiAuth, body: Value) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/tailnet/{}/dns/configuration", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn preview_acl(
    auth: ApiAuth,
    preview_type: String,
    preview_for: String,
) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/tailnet/{}/acl/preview", tn(&auth)),
        Some(json!({
            "type": preview_type,
            "previewFor": preview_for,
        })),
    )
    .await
}

pub async fn validate_acl(auth: ApiAuth, acl: String) -> Result<String, String> {
    let path = format!("/tailnet/{}/acl/validate", tn(&auth));
    raw_call(
        auth,
        RawCall {
            method: "POST".into(),
            path,
            body: Some(acl),
            content_type: Some("application/hujson".into()),
            accept: Some("application/json".into()),
            if_match: None,
        },
    )
    .await
    .map(|r| r.body)
}

pub async fn set_user_role(auth: ApiAuth, user_id: String, role: String) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!("/users/{user_id}/role"),
        Some(json!({ "role": role })),
    )
    .await?;
    Ok(())
}

pub async fn approve_user(auth: ApiAuth, user_id: String) -> Result<(), String> {
    json_send(&auth, "POST", &format!("/users/{user_id}/approve"), None).await?;
    Ok(())
}

pub async fn suspend_user(auth: ApiAuth, user_id: String) -> Result<(), String> {
    json_send(&auth, "POST", &format!("/users/{user_id}/suspend"), None).await?;
    Ok(())
}

pub async fn restore_user(auth: ApiAuth, user_id: String) -> Result<(), String> {
    json_send(&auth, "POST", &format!("/users/{user_id}/restore"), None).await?;
    Ok(())
}

pub async fn delete_user(auth: ApiAuth, user_id: String) -> Result<(), String> {
    json_send(&auth, "POST", &format!("/users/{user_id}/delete"), None).await?;
    Ok(())
}

pub async fn list_user_invites(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/user-invites", tn(&auth))).await
}

pub async fn create_user_invite(auth: ApiAuth, body: Value) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/tailnet/{}/user-invites", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn delete_user_invite(auth: ApiAuth, invite_id: String) -> Result<(), String> {
    json_send(&auth, "DELETE", &format!("/user-invites/{invite_id}"), None).await?;
    Ok(())
}

pub async fn resend_user_invite(auth: ApiAuth, invite_id: String) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!("/user-invites/{invite_id}/resend"),
        None,
    )
    .await?;
    Ok(())
}

pub async fn list_device_invites(auth: ApiAuth, device_id: String) -> Result<String, String> {
    json_get(&auth, &format!("/device/{device_id}/device-invites")).await
}

pub async fn create_device_invite(
    auth: ApiAuth,
    device_id: String,
    body: Value,
) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/device/{device_id}/device-invites"),
        Some(body),
    )
    .await
}

pub async fn delete_device_invite(auth: ApiAuth, invite_id: String) -> Result<(), String> {
    json_send(
        &auth,
        "DELETE",
        &format!("/device-invites/{invite_id}"),
        None,
    )
    .await?;
    Ok(())
}

pub async fn resend_device_invite(auth: ApiAuth, invite_id: String) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!("/device-invites/{invite_id}/resend"),
        None,
    )
    .await?;
    Ok(())
}

pub async fn list_webhooks(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/webhooks", tn(&auth))).await
}

pub async fn create_webhook(auth: ApiAuth, body: Value) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/tailnet/{}/webhooks", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn patch_webhook(auth: ApiAuth, endpoint_id: String, body: Value) -> Result<String, String> {
    json_send(&auth, "PATCH", &format!("/webhooks/{endpoint_id}"), Some(body)).await
}

pub async fn delete_webhook(auth: ApiAuth, endpoint_id: String) -> Result<(), String> {
    json_send(&auth, "DELETE", &format!("/webhooks/{endpoint_id}"), None).await?;
    Ok(())
}

pub async fn test_webhook(auth: ApiAuth, endpoint_id: String) -> Result<String, String> {
    json_send(&auth, "POST", &format!("/webhooks/{endpoint_id}/test"), None).await
}

pub async fn rotate_webhook(auth: ApiAuth, endpoint_id: String) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/webhooks/{endpoint_id}/rotate"),
        None,
    )
    .await
}

pub async fn get_contacts(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/contacts", tn(&auth))).await
}

pub async fn patch_contact(
    auth: ApiAuth,
    contact_type: String,
    email: String,
) -> Result<String, String> {
    json_send(
        &auth,
        "PATCH",
        &format!("/tailnet/{}/contacts/{contact_type}", tn(&auth)),
        Some(json!({ "email": email })),
    )
    .await
}

pub async fn resend_contact_verification(
    auth: ApiAuth,
    contact_type: String,
) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!(
            "/tailnet/{}/contacts/{contact_type}/resend-verification-email",
            tn(&auth)
        ),
        None,
    )
    .await?;
    Ok(())
}

pub async fn get_configuration_logs(auth: ApiAuth) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/logging/configuration", tn(&auth)),
    )
    .await
}

pub async fn get_network_logs(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/logging/network", tn(&auth))).await
}

pub async fn get_log_stream(auth: ApiAuth, log_type: String) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/logging/{log_type}/stream", tn(&auth)),
    )
    .await
}

pub async fn put_log_stream(
    auth: ApiAuth,
    log_type: String,
    body: Value,
) -> Result<String, String> {
    json_send(
        &auth,
        "PUT",
        &format!("/tailnet/{}/logging/{log_type}/stream", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn delete_log_stream(auth: ApiAuth, log_type: String) -> Result<(), String> {
    json_send(
        &auth,
        "DELETE",
        &format!("/tailnet/{}/logging/{log_type}/stream", tn(&auth)),
        None,
    )
    .await?;
    Ok(())
}

pub async fn get_log_stream_status(auth: ApiAuth, log_type: String) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/logging/{log_type}/stream/status", tn(&auth)),
    )
    .await
}

pub async fn list_services(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/services", tn(&auth))).await
}

pub async fn get_service(auth: ApiAuth, service_name: String) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/services/{service_name}", tn(&auth)),
    )
    .await
}

pub async fn put_service(
    auth: ApiAuth,
    service_name: String,
    body: Value,
) -> Result<String, String> {
    json_send(
        &auth,
        "PUT",
        &format!("/tailnet/{}/services/{service_name}", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn delete_service(auth: ApiAuth, service_name: String) -> Result<(), String> {
    json_send(
        &auth,
        "DELETE",
        &format!("/tailnet/{}/services/{service_name}", tn(&auth)),
        None,
    )
    .await?;
    Ok(())
}

pub async fn list_service_devices(auth: ApiAuth, service_name: String) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/services/{service_name}/devices", tn(&auth)),
    )
    .await
}

pub async fn set_service_device_approved(
    auth: ApiAuth,
    service_name: String,
    device_id: String,
    approved: bool,
) -> Result<(), String> {
    json_send(
        &auth,
        "POST",
        &format!(
            "/tailnet/{}/services/{service_name}/device/{device_id}/approved",
            tn(&auth)
        ),
        Some(json!({ "approved": approved })),
    )
    .await?;
    Ok(())
}

pub async fn list_oauth_apps(auth: ApiAuth) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/oauth-apps", tn(&auth))).await
}

pub async fn get_oauth_app(auth: ApiAuth, app_id: String) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/oauth-apps/{app_id}", tn(&auth))).await
}

pub async fn create_oauth_app(auth: ApiAuth, body: Value) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/tailnet/{}/oauth-apps", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn put_oauth_app(auth: ApiAuth, app_id: String, body: Value) -> Result<String, String> {
    json_send(
        &auth,
        "PUT",
        &format!("/tailnet/{}/oauth-apps/{app_id}", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn delete_oauth_app(auth: ApiAuth, app_id: String) -> Result<(), String> {
    json_send(
        &auth,
        "DELETE",
        &format!("/tailnet/{}/oauth-apps/{app_id}", tn(&auth)),
        None,
    )
    .await?;
    Ok(())
}

pub async fn list_posture_integrations(auth: ApiAuth) -> Result<String, String> {
    json_get(
        &auth,
        &format!("/tailnet/{}/posture/integrations", tn(&auth)),
    )
    .await
}

pub async fn get_posture_integration(auth: ApiAuth, id: String) -> Result<String, String> {
    json_get(&auth, &format!("/posture/integrations/{id}")).await
}

pub async fn create_posture_integration(auth: ApiAuth, body: Value) -> Result<String, String> {
    json_send(
        &auth,
        "POST",
        &format!("/tailnet/{}/posture/integrations", tn(&auth)),
        Some(body),
    )
    .await
}

pub async fn patch_posture_integration(
    auth: ApiAuth,
    id: String,
    body: Value,
) -> Result<String, String> {
    json_send(&auth, "PATCH", &format!("/posture/integrations/{id}"), Some(body)).await
}

pub async fn delete_posture_integration(auth: ApiAuth, id: String) -> Result<(), String> {
    json_send(&auth, "DELETE", &format!("/posture/integrations/{id}"), None).await?;
    Ok(())
}

pub async fn get_key(auth: ApiAuth, key_id: String) -> Result<String, String> {
    json_get(&auth, &format!("/tailnet/{}/keys/{key_id}", tn(&auth))).await
}

pub async fn get_device_routes(auth: ApiAuth, device_id: String) -> Result<String, String> {
    json_get(&auth, &format!("/device/{device_id}/routes")).await
}

/// Catalog of Control API paths for the advanced console UI.
pub fn api_catalog() -> Vec<Value> {
    vec![
        json!({"group":"Devices","method":"GET","path":"/tailnet/{tailnet}/devices?fields=all"}),
        json!({"group":"Devices","method":"GET","path":"/device/{deviceId}"}),
        json!({"group":"Devices","method":"DELETE","path":"/device/{deviceId}"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/authorized"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/name"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/tags"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/key"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/expire"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/ip"}),
        json!({"group":"Devices","method":"GET","path":"/device/{deviceId}/routes"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/routes"}),
        json!({"group":"Devices","method":"GET","path":"/device/{deviceId}/attributes"}),
        json!({"group":"Devices","method":"POST","path":"/device/{deviceId}/attributes/{attributeKey}"}),
        json!({"group":"Devices","method":"DELETE","path":"/device/{deviceId}/attributes/{attributeKey}"}),
        json!({"group":"Devices","method":"PATCH","path":"/tailnet/{tailnet}/device-attributes"}),
        json!({"group":"DNS","method":"GET","path":"/tailnet/{tailnet}/dns/nameservers"}),
        json!({"group":"DNS","method":"POST","path":"/tailnet/{tailnet}/dns/nameservers"}),
        json!({"group":"DNS","method":"GET","path":"/tailnet/{tailnet}/dns/preferences"}),
        json!({"group":"DNS","method":"POST","path":"/tailnet/{tailnet}/dns/preferences"}),
        json!({"group":"DNS","method":"GET","path":"/tailnet/{tailnet}/dns/searchpaths"}),
        json!({"group":"DNS","method":"POST","path":"/tailnet/{tailnet}/dns/searchpaths"}),
        json!({"group":"DNS","method":"GET","path":"/tailnet/{tailnet}/dns/split-dns"}),
        json!({"group":"DNS","method":"PUT","path":"/tailnet/{tailnet}/dns/split-dns"}),
        json!({"group":"DNS","method":"PATCH","path":"/tailnet/{tailnet}/dns/split-dns"}),
        json!({"group":"DNS","method":"GET","path":"/tailnet/{tailnet}/dns/configuration"}),
        json!({"group":"DNS","method":"POST","path":"/tailnet/{tailnet}/dns/configuration"}),
        json!({"group":"Policy","method":"GET","path":"/tailnet/{tailnet}/acl"}),
        json!({"group":"Policy","method":"POST","path":"/tailnet/{tailnet}/acl"}),
        json!({"group":"Policy","method":"POST","path":"/tailnet/{tailnet}/acl/preview"}),
        json!({"group":"Policy","method":"POST","path":"/tailnet/{tailnet}/acl/validate"}),
        json!({"group":"Keys","method":"GET","path":"/tailnet/{tailnet}/keys?all=true"}),
        json!({"group":"Keys","method":"POST","path":"/tailnet/{tailnet}/keys"}),
        json!({"group":"Keys","method":"GET","path":"/tailnet/{tailnet}/keys/{keyId}"}),
        json!({"group":"Keys","method":"DELETE","path":"/tailnet/{tailnet}/keys/{keyId}"}),
        json!({"group":"Users","method":"GET","path":"/tailnet/{tailnet}/users"}),
        json!({"group":"Users","method":"GET","path":"/users/{userId}"}),
        json!({"group":"Users","method":"POST","path":"/users/{userId}/role"}),
        json!({"group":"Users","method":"POST","path":"/users/{userId}/approve"}),
        json!({"group":"Users","method":"POST","path":"/users/{userId}/suspend"}),
        json!({"group":"Users","method":"POST","path":"/users/{userId}/restore"}),
        json!({"group":"Users","method":"POST","path":"/users/{userId}/delete"}),
        json!({"group":"Invites","method":"GET","path":"/tailnet/{tailnet}/user-invites"}),
        json!({"group":"Invites","method":"POST","path":"/tailnet/{tailnet}/user-invites"}),
        json!({"group":"Invites","method":"DELETE","path":"/user-invites/{userInviteId}"}),
        json!({"group":"Invites","method":"POST","path":"/user-invites/{userInviteId}/resend"}),
        json!({"group":"Invites","method":"GET","path":"/device/{deviceId}/device-invites"}),
        json!({"group":"Invites","method":"POST","path":"/device/{deviceId}/device-invites"}),
        json!({"group":"Invites","method":"DELETE","path":"/device-invites/{deviceInviteId}"}),
        json!({"group":"Invites","method":"POST","path":"/device-invites/{deviceInviteId}/resend"}),
        json!({"group":"Invites","method":"POST","path":"/device-invites/-/accept"}),
        json!({"group":"Webhooks","method":"GET","path":"/tailnet/{tailnet}/webhooks"}),
        json!({"group":"Webhooks","method":"POST","path":"/tailnet/{tailnet}/webhooks"}),
        json!({"group":"Webhooks","method":"GET","path":"/webhooks/{endpointId}"}),
        json!({"group":"Webhooks","method":"PATCH","path":"/webhooks/{endpointId}"}),
        json!({"group":"Webhooks","method":"DELETE","path":"/webhooks/{endpointId}"}),
        json!({"group":"Webhooks","method":"POST","path":"/webhooks/{endpointId}/test"}),
        json!({"group":"Webhooks","method":"POST","path":"/webhooks/{endpointId}/rotate"}),
        json!({"group":"Contacts","method":"GET","path":"/tailnet/{tailnet}/contacts"}),
        json!({"group":"Contacts","method":"PATCH","path":"/tailnet/{tailnet}/contacts/{contactType}"}),
        json!({"group":"Contacts","method":"POST","path":"/tailnet/{tailnet}/contacts/{contactType}/resend-verification-email"}),
        json!({"group":"Settings","method":"GET","path":"/tailnet/{tailnet}/settings"}),
        json!({"group":"Settings","method":"PATCH","path":"/tailnet/{tailnet}/settings"}),
        json!({"group":"Logging","method":"GET","path":"/tailnet/{tailnet}/logging/configuration"}),
        json!({"group":"Logging","method":"GET","path":"/tailnet/{tailnet}/logging/network"}),
        json!({"group":"Logging","method":"GET","path":"/tailnet/{tailnet}/logging/{logType}/stream"}),
        json!({"group":"Logging","method":"PUT","path":"/tailnet/{tailnet}/logging/{logType}/stream"}),
        json!({"group":"Logging","method":"DELETE","path":"/tailnet/{tailnet}/logging/{logType}/stream"}),
        json!({"group":"Logging","method":"GET","path":"/tailnet/{tailnet}/logging/{logType}/stream/status"}),
        json!({"group":"Services","method":"GET","path":"/tailnet/{tailnet}/services"}),
        json!({"group":"Services","method":"GET","path":"/tailnet/{tailnet}/services/{serviceName}"}),
        json!({"group":"Services","method":"PUT","path":"/tailnet/{tailnet}/services/{serviceName}"}),
        json!({"group":"Services","method":"DELETE","path":"/tailnet/{tailnet}/services/{serviceName}"}),
        json!({"group":"Services","method":"GET","path":"/tailnet/{tailnet}/services/{serviceName}/devices"}),
        json!({"group":"Services","method":"POST","path":"/tailnet/{tailnet}/services/{serviceName}/device/{deviceId}/approved"}),
        json!({"group":"OAuthApps","method":"GET","path":"/tailnet/{tailnet}/oauth-apps"}),
        json!({"group":"OAuthApps","method":"POST","path":"/tailnet/{tailnet}/oauth-apps"}),
        json!({"group":"OAuthApps","method":"GET","path":"/tailnet/{tailnet}/oauth-apps/{appId}"}),
        json!({"group":"OAuthApps","method":"PUT","path":"/tailnet/{tailnet}/oauth-apps/{appId}"}),
        json!({"group":"OAuthApps","method":"DELETE","path":"/tailnet/{tailnet}/oauth-apps/{appId}"}),
        json!({"group":"Posture","method":"GET","path":"/tailnet/{tailnet}/posture/integrations"}),
        json!({"group":"Posture","method":"POST","path":"/tailnet/{tailnet}/posture/integrations"}),
        json!({"group":"Posture","method":"GET","path":"/posture/integrations/{id}"}),
        json!({"group":"Posture","method":"PATCH","path":"/posture/integrations/{id}"}),
        json!({"group":"Posture","method":"DELETE","path":"/posture/integrations/{id}"}),
        json!({"group":"OAuth","method":"POST","path":"/oauth/token"}),
    ]
}
