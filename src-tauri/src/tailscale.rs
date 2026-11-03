//! Tailscale 本机桥接：CLI 优先（跨平台）；Windows 后续可换 Named Pipe LocalAPI。

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::process::Command;

#[derive(Debug, Serialize, Deserialize, Clone)]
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
}

#[derive(Debug, Serialize, Deserialize, Clone)]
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
    pub logged_out: bool,
    pub hostname: String,
    pub control_url: String,
    pub auto_update_check: bool,
    pub auto_update_apply: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub login_name: String,
    pub display_name: String,
    pub profile_pic_url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StatusView {
    pub backend_state: String,
    pub version: String,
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

fn run_cli(args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("tailscale");
    cmd.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd
        .output()
        .map_err(|e| format!("无法执行 tailscale：{e}。请先安装官方客户端并确保 CLI 在 PATH 中。"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else if !stdout.is_empty() {
            stdout
        } else {
            format!("tailscale {:?} 失败", args)
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

fn classify_path(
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

fn str_field(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn bool_field(v: &Value, key: &str) -> bool {
    v.get(key).and_then(|x| x.as_bool()).unwrap_or(false)
}

fn map_node(v: &Value, is_self: bool, user_name: &str) -> PeerView {
    let online = bool_field(v, "Online");
    let active = bool_field(v, "Active");
    let cur_addr = str_field(v, "CurAddr");
    let peer_relay = str_field(v, "PeerRelay");
    let ips = v
        .get("TailscaleIPs")
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    PeerView {
        id: str_field(v, "ID"),
        hostname: str_field(v, "HostName"),
        dns_name: str_field(v, "DNSName").trim_end_matches('.').to_string(),
        online,
        active,
        os: str_field(v, "OS"),
        ips,
        relay: str_field(v, "Relay"),
        cur_addr: cur_addr.clone(),
        peer_relay: peer_relay.clone(),
        path_kind: classify_path(online, active, &cur_addr, &peer_relay, is_self).to_string(),
        rx_bytes: v.get("RxBytes").and_then(|x| x.as_u64()).unwrap_or(0),
        tx_bytes: v.get("TxBytes").and_then(|x| x.as_u64()).unwrap_or(0),
        exit_node: bool_field(v, "ExitNode"),
        exit_node_option: bool_field(v, "ExitNodeOption"),
        user_name: user_name.to_string(),
    }
}

fn empty_prefs() -> PrefsView {
    PrefsView {
        want_running: false,
        corp_dns: false,
        route_all: false,
        run_ssh: false,
        shields_up: false,
        exit_node_id: String::new(),
        exit_node_ip: String::new(),
        exit_node_allow_lan_access: false,
        advertise_routes: vec![],
        logged_out: false,
        hostname: String::new(),
        control_url: String::new(),
        auto_update_check: false,
        auto_update_apply: false,
    }
}

fn load_prefs() -> PrefsView {
    let Ok(text) = run_cli(&["debug", "prefs"]) else {
        return empty_prefs();
    };
    let Ok(v) = serde_json::from_str::<Value>(&text) else {
        return empty_prefs();
    };
    let advertise = v
        .get("AdvertiseRoutes")
        .and_then(|x| x.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let auto = v.get("AutoUpdate").cloned().unwrap_or(Value::Null);
    PrefsView {
        want_running: bool_field(&v, "WantRunning"),
        corp_dns: bool_field(&v, "CorpDNS"),
        route_all: bool_field(&v, "RouteAll"),
        run_ssh: bool_field(&v, "RunSSH"),
        shields_up: bool_field(&v, "ShieldsUp"),
        exit_node_id: str_field(&v, "ExitNodeID"),
        exit_node_ip: str_field(&v, "ExitNodeIP"),
        exit_node_allow_lan_access: bool_field(&v, "ExitNodeAllowLANAccess"),
        advertise_routes: advertise,
        logged_out: bool_field(&v, "LoggedOut"),
        hostname: str_field(&v, "Hostname"),
        control_url: str_field(&v, "ControlURL"),
        auto_update_check: auto
            .get("Check")
            .and_then(|x| x.as_bool())
            .unwrap_or(false),
        auto_update_apply: auto
            .get("Apply")
            .and_then(|x| x.as_bool())
            .unwrap_or(false),
    }
}

fn resolve_user(raw: &Value, user_id: Option<u64>) -> AccountView {
    let mut account = AccountView {
        login_name: String::new(),
        display_name: String::new(),
        profile_pic_url: String::new(),
    };
    if let Some(map) = raw.get("User").and_then(|x| x.as_object()) {
        let pick = if let Some(id) = user_id {
            map.values().find(|u| u.get("ID").and_then(|x| x.as_u64()) == Some(id))
        } else {
            map.values().next()
        };
        if let Some(u) = pick {
            account.login_name = str_field(u, "LoginName");
            account.display_name = str_field(u, "DisplayName");
            account.profile_pic_url = str_field(u, "ProfilePicURL");
        }
    }
    account
}

fn summarize(peers: &[PeerView], self_online: bool) -> PathSummary {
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

pub fn get_status() -> Result<StatusView, String> {
    let text = run_cli(&["status", "--json"])?;
    let raw: Value =
        serde_json::from_str(&text).map_err(|e| format!("解析 status JSON 失败：{e}"))?;

    let self_node = raw.get("Self").cloned().unwrap_or(Value::Null);
    let user_id = self_node.get("UserID").and_then(|x| x.as_u64());
    let account = resolve_user(&raw, user_id);
    let self_view = map_node(&self_node, true, &account.display_name);

    let mut peers = Vec::new();
    if let Some(map) = raw.get("Peer").and_then(|x| x.as_object()) {
        for (_k, v) in map {
            let uid = v.get("UserID").and_then(|x| x.as_u64());
            let name = resolve_user(&raw, uid).display_name;
            peers.push(map_node(v, false, &name));
        }
    }
    peers.sort_by(|a, b| {
        b.online
            .cmp(&a.online)
            .then(a.hostname.to_lowercase().cmp(&b.hostname.to_lowercase()))
    });

    let prefs = load_prefs();
    let self_online = raw
        .get("BackendState")
        .and_then(|x| x.as_str())
        == Some("Running");
    let path_summary = summarize(&peers, self_online);

    Ok(StatusView {
        backend_state: str_field(&raw, "BackendState"),
        version: str_field(&raw, "Version"),
        self_host: self_view.hostname,
        self_dns: self_view.dns_name,
        self_ips: self_view.ips,
        self_relay: self_view.relay,
        magic_dns_suffix: str_field(&raw, "MagicDNSSuffix")
            .trim_end_matches('.')
            .to_string(),
        peers,
        prefs,
        account,
        path_summary,
        source: "cli".into(),
    })
}

pub fn set_running(want: bool) -> Result<String, String> {
    if want {
        run_cli(&["up"])
    } else {
        run_cli(&["down"])
    }
}

pub fn set_pref(flag: &str, value: bool) -> Result<String, String> {
    let allowed = [
        "accept-routes",
        "accept-dns",
        "ssh",
        "shields-up",
        "exit-node-allow-lan-access",
        "advertise-exit-node",
    ];
    if !allowed.contains(&flag) {
        return Err(format!("不支持的偏好：{flag}"));
    }
    let arg = format!("--{flag}={}", if value { "true" } else { "false" });
    run_cli(&["set", &arg])
}

pub fn set_exit_node(target: Option<String>) -> Result<String, String> {
    match target {
        Some(t) if !t.trim().is_empty() => {
            let arg = format!("--exit-node={}", t.trim());
            run_cli(&["set", &arg])
        }
        _ => run_cli(&["set", "--exit-node="]),
    }
}

pub fn ping_peer(target: &str) -> Result<String, String> {
    run_cli(&["ping", "-c", "1", "--timeout", "3s", target])
}

pub fn login() -> Result<String, String> {
    // 非交互：拉起浏览器登录流
    run_cli(&["login"])
}

pub fn logout() -> Result<String, String> {
    run_cli(&["logout"])
}

pub fn probe() -> Result<String, String> {
    run_cli(&["version", "--short"]).or_else(|_| {
        let v = run_cli(&["version"])?;
        Ok(v.lines().next().unwrap_or("ok").to_string())
    })
}

pub fn version() -> Result<String, String> {
    run_cli(&["version"])
}
