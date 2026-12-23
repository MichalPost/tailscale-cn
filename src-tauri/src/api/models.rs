use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fmt;

fn default_auth_mode() -> String {
    "token".into()
}

fn default_tailnet() -> String {
    "-".into()
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ApiAuth {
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
    #[serde(default)]
    pub scopes: String,
    #[serde(default)]
    pub tags: String,
}

impl fmt::Debug for ApiAuth {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ApiAuth")
            .field("mode", &self.mode)
            .field("token", &if self.token.is_empty() { "" } else { "[REDACTED]" })
            .field("client_id", &self.client_id)
            .field(
                "client_secret",
                &if self.client_secret.is_empty() { "" } else { "[REDACTED]" },
            )
            .field("tailnet", &self.tailnet)
            .field("scopes", &self.scopes)
            .field("tags", &self.tags)
            .finish()
    }
}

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

pub fn str_field(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

pub fn opt_str(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(|s| s.to_string())
}

pub fn bool_field(v: &Value, key: &str) -> bool {
    v.get(key).and_then(|x| x.as_bool()).unwrap_or(false)
}

pub fn str_array(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default()
}
