//! 状态读取与路径分类（O(U+P) 用户索引、零 `Value::clone` 借用解析、`sort_by_cached_key` 排序与 `Arc<StatusView>` 内存缓存）。

use crate::tailscale::cli::{daemon_program, run_cli_async, run_cli_status_json, DEFAULT_CLI_TIMEOUT};
use crate::tailscale::localapi;
use crate::tailscale::types::{
    bool_field, str_array_field, str_field, AccountView, CurrentTailnetView, PathSummary,
    PeerLocationView, PeerView, PrefsView, StatusView,
};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

static STATUS_CACHE: Mutex<Option<(Instant, Arc<StatusView>)>> = Mutex::new(None);
static STATUS_FLIGHT_GATE: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();
static DERP_MAP_CACHE: Mutex<Option<(Instant, HashMap<String, String>)>> = Mutex::new(None);

const STATUS_CACHE_TTL: Duration = Duration::from_millis(750);
const DERP_MAP_CACHE_TTL: Duration = Duration::from_secs(600);

fn status_gate() -> &'static tokio::sync::Mutex<()> {
    STATUS_FLIGHT_GATE.get_or_init(|| tokio::sync::Mutex::new(()))
}

fn read_cached_status() -> Option<Arc<StatusView>> {
    let guard = STATUS_CACHE.lock().ok()?;
    let (at, cached) = guard.as_ref()?;
    if at.elapsed() < STATUS_CACHE_TTL {
        Some(Arc::clone(cached))
    } else {
        None
    }
}

pub fn invalidate_status_cache() {
    if let Ok(mut g) = STATUS_CACHE.lock() {
        *g = None;
    }
}

pub fn classify_path(
    online: bool,
    active: bool,
    cur_addr: &str,
    peer_relay: &str,
    is_self: bool,
) -> &'static str {
    if is_self {
        return "self";
    }
    if !online {
        return "offline";
    }
    if !peer_relay.is_empty() {
        return "peer-relay";
    }
    if !cur_addr.is_empty() {
        return "direct";
    }
    if active {
        return "derp";
    }
    "idle"
}

fn parse_location(v: &Value) -> Option<PeerLocationView> {
    let loc = v.get("Location")?.as_object()?;
    let country = loc.get("Country").and_then(Value::as_str).unwrap_or("").to_string();
    let city = loc.get("City").and_then(Value::as_str).unwrap_or("").to_string();
    if country.is_empty() && city.is_empty() { return None; }
    Some(PeerLocationView {
        country,
        country_code: loc.get("CountryCode").and_then(Value::as_str).unwrap_or("").to_string(),
        city,
        city_code: loc.get("CityCode").and_then(Value::as_str).unwrap_or("").to_string(),
        latitude: loc.get("Latitude").and_then(Value::as_f64),
        longitude: loc.get("Longitude").and_then(Value::as_f64),
    })
}

fn map_node(v: &Value, is_self: bool, user_name: &str, is_self_user: bool) -> PeerView {
    let online = bool_field(v, "Online");
    let active = bool_field(v, "Active");
    let cur_addr = str_field(v, "CurAddr");
    let peer_relay = str_field(v, "PeerRelay");
    let ips = str_array_field(v, "TailscaleIPs");
    let tags = str_array_field(v, "Tags");
    let no_share_reason = str_field(v, "NoFileSharingReason");
    let taildrop_target =
        !is_self && online && is_self_user && tags.is_empty() && no_share_reason.is_empty();

    let protocol = {
        let p = str_field(v, "Protocol");
        if !p.is_empty() {
            p
        } else {
            str_field(v, "LastProtocol")
        }
    };
    let is_post_quantum = protocol.contains("pqh");
    let ssh_enabled = v
        .get("sshHostKeys")
        .and_then(Value::as_array)
        .map(|a| !a.is_empty())
        .unwrap_or(false);
    let path_kind = classify_path(online, active, &cur_addr, &peer_relay, is_self).to_string();

    PeerView {
        id: str_field(v, "ID"),
        hostname: str_field(v, "HostName"),
        dns_name: str_field(v, "DNSName").trim_end_matches('.').to_string(),
        online,
        active,
        os: str_field(v, "OS"),
        ips,
        relay: str_field(v, "Relay"),
        cur_addr,
        peer_relay,
        path_kind,
        rx_bytes: v.get("RxBytes").and_then(Value::as_u64).unwrap_or(0),
        tx_bytes: v.get("TxBytes").and_then(Value::as_u64).unwrap_or(0),
        exit_node: bool_field(v, "ExitNode"),
        exit_node_option: bool_field(v, "ExitNodeOption"),
        user_name: user_name.to_string(),
        tags,
        key_expiry: str_field(v, "KeyExpiry"),
        expired: bool_field(v, "Expired"),
        last_seen: str_field(v, "LastSeen"),
        is_self_user,
        taildrop_target,
        no_file_sharing_reason: no_share_reason,
        protocol,
        is_post_quantum,
        ssh_enabled,
        allowed_ips: str_array_field(v, "AllowedIPs"),
        primary_routes: str_array_field(v, "PrimaryRoutes"),
        location: parse_location(v),
    }
}

pub fn parse_prefs_value(v: &Value) -> PrefsView {
    let advertise = str_array_field(v, "AdvertiseRoutes");
    let auto = v.get("AutoUpdate");
    let relay_port = v
        .get("RelayServerPort")
        .and_then(|x| {
            if let Some(n) = x.as_u64() {
                if n == 0 { None } else { Some(n.to_string()) }
            } else {
                x.as_str().map(|s| s.to_string())
            }
        })
        .unwrap_or_default();

    let static_eps = v
        .get("RelayServerStaticEndpoints")
        .and_then(|x| {
            if let Some(arr) = x.as_array() {
                let items: Vec<&str> = arr.iter().filter_map(Value::as_str).collect();
                Some(items.join(","))
            } else {
                x.as_str().map(|s| s.to_string())
            }
        })
        .unwrap_or_default();

    let snat = v
        .get("NoSNAT")
        .and_then(Value::as_bool)
        .map(|no_snat| !no_snat)
        .unwrap_or(true);
    let stateful = v
        .get("NoStatefulFiltering")
        .and_then(Value::as_bool)
        .map(|no_sf| !no_sf)
        .unwrap_or(false);

    PrefsView {
        want_running: bool_field(v, "WantRunning"),
        corp_dns: bool_field(v, "CorpDNS"),
        route_all: bool_field(v, "RouteAll"),
        run_ssh: bool_field(v, "RunSSH"),
        shields_up: bool_field(v, "ShieldsUp"),
        exit_node_id: str_field(v, "ExitNodeID"),
        exit_node_ip: str_field(v, "ExitNodeIP"),
        exit_node_allow_lan_access: bool_field(v, "ExitNodeAllowLANAccess"),
        advertise_routes: advertise,
        advertise_exit_node: bool_field(v, "AdvertiseExitNode"),
        advertise_connector: bool_field(v, "AdvertiseConnector"),
        relay_server_port: relay_port,
        relay_server_static_endpoints: static_eps,
        webclient: bool_field(v, "RunWebClient") || bool_field(v, "WebClient"),
        logged_out: bool_field(v, "LoggedOut"),
        hostname: str_field(v, "Hostname"),
        control_url: str_field(v, "ControlURL"),
        auto_update_check: auto
            .and_then(|a| a.get("Check"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        auto_update_apply: auto
            .and_then(|a| a.get("Apply"))
            .and_then(Value::as_bool)
            .unwrap_or(false),
        unattended: bool_field(v, "ForceDaemon") || bool_field(v, "Unattended"),
        nickname: str_field(v, "Nickname"),
        snat_subnet_routes: snat,
        stateful_filtering: stateful,
        ssh_server_supported: !cfg!(windows),
        auto_update_supported: daemon_program().is_none(),
    }
}

fn index_users(raw: &Value) -> (HashMap<u64, AccountView>, Option<AccountView>) {
    let mut index = HashMap::new();
    let mut fallback = None;
    if let Some(map) = raw.get("User").and_then(Value::as_object) {
        index.reserve(map.len());
        for (k, u) in map {
            let acct = AccountView {
                login_name: str_field(u, "LoginName"),
                display_name: str_field(u, "DisplayName"),
                profile_pic_url: str_field(u, "ProfilePicURL"),
            };
            if fallback.is_none() { fallback = Some(acct.clone()); }
            if let Some(id) = u.get("ID").and_then(Value::as_u64).or_else(|| k.parse::<u64>().ok()) {
                index.insert(id, acct);
            }
        }
    }
    (index, fallback)
}

pub fn summarize(peers: &[PeerView], self_online: bool) -> PathSummary {
    let mut s = PathSummary {
        online: if self_online { 1 } else { 0 },
        ..Default::default()
    };
    for p in peers {
        if p.online {
            s.online += 1;
        }
        match p.path_kind.as_str() {
            "direct" => s.direct += 1,
            "derp" => s.derp += 1,
            "peer-relay" => s.peer_relay += 1,
            "idle" => s.idle += 1,
            "offline" => s.offline += 1,
            _ => {}
        }
    }
    s
}

fn admin_console_url(control_url: &str) -> String {
    let base = if control_url.trim().is_empty() {
        "https://login.tailscale.com"
    } else {
        control_url.trim_end_matches('/')
    };
    if base.contains("login.tailscale.com") || base.contains("controlplane.tailscale.com") {
        "https://login.tailscale.com/admin/machines".into()
    } else {
        format!("{base}/admin")
    }
}

fn extract_account_from_profile_obj(v: &Value) -> Option<AccountView> {
    let login_name = str_field(v, "LoginName");
    let display_name = str_field(v, "DisplayName");
    if login_name.is_empty() && display_name.is_empty() {
        return None;
    }
    Some(AccountView { login_name, display_name, profile_pic_url: str_field(v, "ProfilePicURL") })
}

fn extract_account_from_prefs(prefs_val: &Value) -> Option<AccountView> {
    ["/Config/UserProfile", "/Persist/UserProfile"]
        .into_iter()
        .find_map(|ptr| prefs_val.pointer(ptr).and_then(extract_account_from_profile_obj))
}

fn extract_tailnet_from_profile(profile_val: &Value) -> Option<CurrentTailnetView> {
    let np = profile_val.get("NetworkProfile")?;
    let name = { let d = str_field(np, "DisplayName"); if !d.is_empty() { d } else { str_field(np, "DomainName") } };
    let magic = str_field(np, "MagicDNSName").trim_end_matches('.').to_string();
    if name.is_empty() && magic.is_empty() { return None; }
    Some(CurrentTailnetView { name, magic_dns_suffix: magic, magic_dns_enabled: false })
}

fn build_status_view(
    raw: Value,
    prefs_val: Option<Value>,
    current_profile: Option<Value>,
    source: &str,
) -> StatusView {
    let prefs = prefs_val.as_ref().map(parse_prefs_value).unwrap_or_else(|| PrefsView {
        ssh_server_supported: !cfg!(windows),
        auto_update_supported: daemon_program().is_none(),
        ..Default::default()
    });
    let (user_map, first_user) = index_users(&raw);
    let empty_val = Value::Null;
    let self_node = raw.get("Self").unwrap_or(&empty_val);
    let self_uid = self_node.get("UserID").and_then(Value::as_u64);
    let mut account = self_uid
        .and_then(|id| user_map.get(&id).cloned())
        .or(first_user)
        .unwrap_or_default();
    if !prefs.logged_out && account.login_name.is_empty() && account.display_name.is_empty() {
        account = current_profile
            .as_ref()
            .and_then(|p| p.get("UserProfile"))
            .and_then(extract_account_from_profile_obj)
            .or_else(|| prefs_val.as_ref().and_then(extract_account_from_prefs))
            .unwrap_or(account);
    }
    let self_view = map_node(self_node, true, &account.display_name, true);

    let mut peers = Vec::new();
    if let Some(map) = raw.get("Peer").and_then(Value::as_object) {
        peers.reserve(map.len());
        for (_k, v) in map {
            let uid = v.get("UserID").and_then(Value::as_u64);
            let label = uid
                .and_then(|id| user_map.get(&id))
                .map(|u| if !u.display_name.is_empty() { u.display_name.as_str() } else { u.login_name.as_str() })
                .unwrap_or("");
            peers.push(map_node(v, false, label, self_uid.is_some() && uid == self_uid));
        }
    }
    peers.sort_by_cached_key(|p| (!p.online, p.hostname.to_ascii_lowercase()));

    let mut current_tailnet = raw.get("CurrentTailnet").and_then(|ct| {
        if ct.is_null() { return None; }
        Some(CurrentTailnetView {
            name: str_field(ct, "Name"),
            magic_dns_suffix: str_field(ct, "MagicDNSSuffix").trim_end_matches('.').to_string(),
            magic_dns_enabled: bool_field(ct, "MagicDNSEnabled"),
        })
    });
    if !prefs.logged_out && current_tailnet.is_none() {
        current_tailnet = current_profile.as_ref().and_then(extract_tailnet_from_profile);
    }

    let magic_dns_suffix = current_tailnet
        .as_ref()
        .map(|ct| ct.magic_dns_suffix.clone())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| str_field(&raw, "MagicDNSSuffix").trim_end_matches('.').to_string());

    let backend_state = str_field(&raw, "BackendState");
    let path_summary = summarize(&peers, backend_state == "Running");
    StatusView {
        backend_state,
        version: str_field(&raw, "Version"),
        tun: bool_field(&raw, "TUN"),
        self_host: self_view.hostname,
        self_dns: self_view.dns_name,
        self_ips: self_view.ips,
        self_relay: self_view.relay,
        magic_dns_suffix,
        peers,
        admin_url: admin_console_url(&prefs.control_url),
        prefs,
        account,
        path_summary,
        source: source.to_string(),
        auth_url: str_field(&raw, "AuthURL"),
        self_tags: self_view.tags,
        self_key_expiry: self_view.key_expiry,
        self_expired: self_view.expired,
        health: str_array_field(&raw, "Health"),
        cert_domains: str_array_field(&raw, "CertDomains"),
        current_tailnet,
    }
}

pub async fn get_status_arc() -> Result<Arc<StatusView>, String> {
    if let Some(hit) = read_cached_status() {
        return Ok(hit);
    }

    let _flight = status_gate().lock().await;
    if let Some(hit) = read_cached_status() {
        return Ok(hit);
    }

    let view = if let (Ok(raw_status), prefs_res) = tokio::join!(
        localapi::get_json("/localapi/v0/status"),
        localapi::get_json("/localapi/v0/prefs")
    ) {
        let user_empty = raw_status
            .get("User")
            .and_then(Value::as_object)
            .map(|m| m.is_empty())
            .unwrap_or(true);
        let current_profile = if user_empty {
            localapi::get_json("/localapi/v0/profiles/current").await.ok()
        } else {
            None
        };
        build_status_view(raw_status, prefs_res.ok(), current_profile, "localapi")
    } else {
        let (st_res, pr_res) = tokio::join!(
            run_cli_status_json(DEFAULT_CLI_TIMEOUT),
            run_cli_async(&["debug", "prefs"])
        );
        let text = st_res?;
        let raw: Value =
            serde_json::from_str(&text).map_err(|e| format!("解析组网状态 JSON 失败：{e}"))?;
        let prefs_val = pr_res
            .ok()
            .and_then(|t| serde_json::from_str::<Value>(&t).ok());
        build_status_view(raw, prefs_val, None, "cli")
    };

    let arc = Arc::new(view);
    if let Ok(mut guard) = STATUS_CACHE.lock() {
        *guard = Some((Instant::now(), Arc::clone(&arc)));
    }
    Ok(arc)
}

pub async fn get_status() -> Result<StatusView, String> {
    let arc = get_status_arc().await?;
    Ok((*arc).clone())
}

/// 从 LocalAPI `/localapi/v0/derpmap` 拉取当前生效的 DERP 中继区域代码 -> 城市名称映射（带 10 分钟内存缓存避免 ~90KB JSON 重复反序列化）。
pub async fn get_derp_map() -> Result<HashMap<String, String>, String> {
    if let Ok(guard) = DERP_MAP_CACHE.lock() {
        if let Some((at, cached)) = guard.as_ref() {
            if !cached.is_empty() && at.elapsed() < DERP_MAP_CACHE_TTL {
                return Ok(cached.clone());
            }
        }
    }

    let raw = localapi::get_json("/localapi/v0/derpmap").await?;
    let mut out = HashMap::new();
    if let Some(regions) = raw.get("Regions").and_then(Value::as_object) {
        for (_id, reg) in regions {
            let code = str_field(reg, "RegionCode").to_ascii_lowercase();
            let name = str_field(reg, "RegionName");
            if !code.is_empty() && !name.is_empty() {
                out.insert(code, name);
            }
        }
    }
    if !out.is_empty() {
        if let Ok(mut guard) = DERP_MAP_CACHE.lock() {
            *guard = Some((Instant::now(), out.clone()));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_peer_paths_accurately() {
        assert_eq!(classify_path(false, false, "", "", true), "self");
        assert_eq!(classify_path(false, true, "1.2.3.4:41641", "", false), "offline");
        assert_eq!(classify_path(true, true, "", "peer:1234", false), "peer-relay");
        assert_eq!(classify_path(true, true, "198.51.100.2:41641", "", false), "direct");
        assert_eq!(classify_path(true, true, "", "", false), "derp");
        assert_eq!(classify_path(true, false, "", "", false), "idle");
    }

    #[test]
    fn hydrates_account_and_tailnet_when_nostate_and_logged_in() {
        let raw = serde_json::json!({ "BackendState": "NoState", "User": null, "Self": { "HostName": "WIN" } });
        let prefs = serde_json::json!({ "LoggedOut": false, "Config": { "UserProfile": { "LoginName": "u@gh", "DisplayName": "U" } } });
        let prof = serde_json::json!({ "NetworkProfile": { "DisplayName": "u.github", "MagicDNSName": "tail1.ts.net." } });
        let v = build_status_view(raw, Some(prefs), Some(prof), "localapi");
        assert_eq!(v.account.login_name, "u@gh");
        assert_eq!(v.current_tailnet.as_ref().map(|t| t.name.as_str()), Some("u.github"));
        assert_eq!(v.magic_dns_suffix, "tail1.ts.net");
    }

    #[test]
    fn does_not_hydrate_account_when_logged_out() {
        let raw = serde_json::json!({ "BackendState": "NeedsLogin", "User": null, "Self": { "HostName": "WIN" } });
        let prefs = serde_json::json!({ "LoggedOut": true, "Config": { "UserProfile": { "LoginName": "u@gh", "DisplayName": "U" } } });
        let prof = serde_json::json!({ "UserProfile": { "LoginName": "u@gh" }, "NetworkProfile": { "DisplayName": "u.github" } });
        let v = build_status_view(raw, Some(prefs), Some(prof), "localapi");
        assert!(v.account.login_name.is_empty());
        assert!(v.current_tailnet.is_none());
    }
}
