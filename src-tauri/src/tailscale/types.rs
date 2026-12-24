use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct KernelInfo {
    pub bundled: bool,
    pub cli_path: String,
    pub daemon_path: String,
    pub version_file: String,
    pub ready: bool,
    pub detail: String,
    pub service_image: String,
    pub service_ours: bool,
    pub wintun_present: bool,
    pub firewall_ready: bool,
    pub local_api_fast: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PeerLocationView {
    pub country: String,
    pub country_code: String,
    pub city: String,
    pub city_code: String,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct CurrentTailnetView {
    pub name: String,
    pub magic_dns_suffix: String,
    pub magic_dns_enabled: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PeerView {
    pub id: String,
    pub hostname: String,
    pub dns_name: String,
    pub online: bool,
    pub active: bool,
    pub os: String,
    pub ips: Vec<String>,
    pub relay: String,
    pub cur_addr: String,
    pub peer_relay: String,
    pub path_kind: String,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub exit_node: bool,
    pub exit_node_option: bool,
    pub user_name: String,
    pub tags: Vec<String>,
    pub key_expiry: String,
    pub expired: bool,
    pub last_seen: String,
    pub is_self_user: bool,
    pub taildrop_target: bool,
    pub no_file_sharing_reason: String,
    pub protocol: String,
    pub is_post_quantum: bool,
    pub ssh_enabled: bool,
    pub allowed_ips: Vec<String>,
    pub primary_routes: Vec<String>,
    pub location: Option<PeerLocationView>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PrefsView {
    pub want_running: bool,
    pub corp_dns: bool,
    pub route_all: bool,
    pub run_ssh: bool,
    pub shields_up: bool,
    pub exit_node_id: String,
    pub exit_node_ip: String,
    pub exit_node_allow_lan_access: bool,
    pub advertise_routes: Vec<String>,
    pub advertise_exit_node: bool,
    pub advertise_connector: bool,
    pub relay_server_port: String,
    pub relay_server_static_endpoints: String,
    pub webclient: bool,
    pub logged_out: bool,
    pub hostname: String,
    pub control_url: String,
    pub auto_update_check: bool,
    pub auto_update_apply: bool,
    pub unattended: bool,
    pub nickname: String,
    pub snat_subnet_routes: bool,
    pub stateful_filtering: bool,
    pub ssh_server_supported: bool,
    pub auto_update_supported: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub login_name: String,
    pub display_name: String,
    pub profile_pic_url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PathSummary {
    pub online: u32,
    pub direct: u32,
    pub derp: u32,
    pub peer_relay: u32,
    pub idle: u32,
    pub offline: u32,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoginResultView {
    pub message: String,
    pub auth_url: String,
    pub browser_opened: bool,
    pub already_logged_in: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct StatusView {
    pub backend_state: String,
    pub version: String,
    pub tun: bool,
    pub self_host: String,
    pub self_dns: String,
    pub self_ips: Vec<String>,
    pub self_relay: String,
    pub magic_dns_suffix: String,
    pub peers: Vec<PeerView>,
    pub prefs: PrefsView,
    pub account: AccountView,
    pub path_summary: PathSummary,
    pub source: String,
    pub admin_url: String,
    pub auth_url: String,
    pub self_tags: Vec<String>,
    pub self_key_expiry: String,
    pub self_expired: bool,
    pub health: Vec<String>,
    pub cert_domains: Vec<String>,
    pub current_tailnet: Option<CurrentTailnetView>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ServeMappingView {
    pub id: String,
    pub host: String,
    pub listen_port: String,
    pub protocol: String,
    pub path: String,
    pub proxy: String,
    pub target_host: String,
    pub target_port: String,
    pub funnel: bool,
    pub kind: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ServeStatusView {
    pub raw_json: String,
    pub summary: String,
    #[serde(default)]
    pub mappings: Vec<ServeMappingView>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProfileView {
    pub id: String,
    pub nickname: String,
    pub tailnet: String,
    pub account: String,
    pub control_url: String,
    pub selected: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DriveShareView {
    pub name: String,
    pub path: String,
    pub as_user: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct WaitingFileView {
    pub name: String,
    pub size: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PathStatView {
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PingResultView {
    pub target: String,
    pub latency_ms: Option<f64>,
    pub direct: bool,
    pub endpoint: String,
    pub relay: String,
    pub raw: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct IpForwardHint {
    pub ok: bool,
    pub registry_persistent: bool,
    pub detail: String,
    pub steps: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct LockGuide {
    pub raw_status: String,
    pub enabled_guess: bool,
    pub node_key: String,
    pub signing_keys: Vec<String>,
    pub filtered_peers: Vec<String>,
    pub tips: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct LocalPortInfo {
    pub port: u16,
    pub bind_addr: String,
    pub pid: Option<u32>,
    pub process_name: String,
    pub hint: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct EndpointProbeView {
    pub ok: bool,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub detail: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DriveMountItem {
    pub letter: String,
    pub remote_url: String,
    pub status: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DriveMountsOverview {
    pub available_letters: Vec<String>,
    pub mounted: Vec<DriveMountItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebClientStatus {
    pub supported: bool,
    pub running: bool,
    pub start_type: String,
    pub basic_auth_level: u32,
    pub detail: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DoctorCheckItem {
    pub id: String,
    pub label: String,
    pub status: String,
    pub detail: String,
    pub fix_action: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DoctorReportView {
    pub score: u8,
    pub summary: String,
    pub checks: Vec<DoctorCheckItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct BuildMetadataView {
    pub app_version: String,
    pub git_sha: String,
    pub build_date: String,
    pub target_triple: String,
    pub repo_slug: String,
    pub bundled_kernel_version: String,
    pub wintun_version: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct GithubReleaseView {
    pub current_version: String,
    pub latest_tag: String,
    pub has_update: bool,
    pub published_at: String,
    pub notes: String,
    pub html_url: String,
    pub nsis_url: String,
    pub msi_url: String,
    pub sha256_url: String,
}

pub fn str_field(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

pub fn bool_field(v: &Value, key: &str) -> bool {
    v.get(key).and_then(|x| x.as_bool()).unwrap_or(false)
}

pub fn str_array_field(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default()
}
