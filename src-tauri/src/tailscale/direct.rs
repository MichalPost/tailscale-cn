//! 单节点/全网并发 Disco 打洞升级直连、DERP 区域 ID 缓存与 UDP 端口无感重绑。

use crate::tailscale::cli::{cli_program, hidden_tokio_command, run_cli_timeout, SLOW_CLI_TIMEOUT};
use crate::tailscale::localapi;
use crate::tailscale::netcheck_parse::{
    parse_netcheck_json, parse_netcheck_text, NetcheckReportView,
};
use crate::tailscale::status::{get_status, invalidate_status_cache};
use crate::tailscale::types::{str_field, PeerView, PingResultView};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Semaphore;

const MAX_BATCH_PEERS: usize = 12;
const MAX_CONCURRENT_PINGS: usize = 4;
const DERP_ID_CACHE_TTL: Duration = Duration::from_secs(600);

static DERP_ID_MAP_CACHE: Mutex<Option<(Instant, HashMap<u64, (String, String)>)>> =
    Mutex::new(None);

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DirectUpgradeResultView {
    pub peer_id: String,
    pub hostname: String,
    pub target: String,
    pub before_path: String,
    pub before_relay: String,
    pub after_path: String,
    pub upgraded_to_direct: bool,
    pub before_latency_ms: Option<f64>,
    pub best_latency_ms: Option<f64>,
    pub speedup_ratio: Option<f64>,
    pub endpoint: String,
    pub relay: String,
    pub probes: Vec<PingResultView>,
    pub diagnosis: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct BatchDirectUpgradeReportView {
    pub total_attempted: usize,
    pub upgraded_count: usize,
    pub peer_relay_count: usize,
    pub still_derp_count: usize,
    pub results: Vec<DirectUpgradeResultView>,
}

fn parse_latency_token_ms(token: &str) -> Option<f64> {
    let s = token.trim().trim_end_matches(|c: char| matches!(c, ',' | ';'));
    if let Some(num) = s.strip_suffix("ms") {
        num.trim().parse::<f64>().ok()
    } else if let Some(num) = s.strip_suffix("µs").or_else(|| s.strip_suffix("us")) {
        num.trim().parse::<f64>().ok().map(|us| us / 1000.0)
    } else if let Some(num) = s.strip_suffix('s') {
        num.trim().parse::<f64>().ok().map(|sec| sec * 1000.0)
    } else {
        None
    }
}

pub fn parse_ping_line(target: &str, line: &str) -> PingResultView {
    let latency_ms = line.rsplit(" in ").next().and_then(parse_latency_token_ms);
    let via_part = line
        .split(" via ")
        .nth(1)
        .and_then(|v| v.split(" in ").next())
        .unwrap_or("")
        .trim();
    let lower_via = via_part.to_ascii_lowercase();
    let is_derp = via_part.starts_with("DERP(") || lower_via.contains("derp");
    let is_peer_relay = lower_via.starts_with("peer-relay(");

    let relay = if let Some(inner) = via_part.strip_prefix("DERP(") {
        inner.trim_end_matches(')').to_string()
    } else if is_peer_relay {
        via_part.to_string()
    } else {
        String::new()
    };
    let endpoint = if !is_derp && !is_peer_relay {
        via_part.to_string()
    } else {
        String::new()
    };

    PingResultView {
        target: target.to_string(),
        latency_ms,
        direct: !via_part.is_empty() && !is_derp && !is_peer_relay,
        endpoint,
        relay,
        raw: line.trim().to_string(),
    }
}

pub fn parse_ping_rounds(target: &str, raw: &str) -> Vec<PingResultView> {
    raw.lines()
        .filter(|l| l.contains("pong from"))
        .map(|l| parse_ping_line(target, l))
        .collect()
}

async fn get_derp_id_map() -> HashMap<u64, (String, String)> {
    if let Ok(guard) = DERP_ID_MAP_CACHE.lock() {
        if let Some((at, cached)) = guard.as_ref() {
            if !cached.is_empty() && at.elapsed() < DERP_ID_CACHE_TTL {
                return cached.clone();
            }
        }
    }
    let mut out = HashMap::new();
    if let Ok(raw) = localapi::get_json("/localapi/v0/derpmap").await {
        if let Some(regions) = raw.get("Regions").and_then(Value::as_object) {
            for (k, reg) in regions {
                let id = reg
                    .get("RegionID")
                    .and_then(Value::as_u64)
                    .or_else(|| k.parse::<u64>().ok());
                if let Some(rid) = id {
                    let code = str_field(reg, "RegionCode").to_ascii_lowercase();
                    let name = str_field(reg, "RegionName");
                    out.insert(rid, (code, name));
                }
            }
        }
    }
    if !out.is_empty() {
        if let Ok(mut guard) = DERP_ID_MAP_CACHE.lock() {
            *guard = Some((Instant::now(), out.clone()));
        }
    }
    out
}

pub async fn netcheck_structured() -> Result<NetcheckReportView, String> {
    let id_map = get_derp_id_map().await;
    if let Ok(raw) = run_cli_timeout(&["netcheck", "--format=json"], SLOW_CLI_TIMEOUT).await {
        if let Ok(val) = serde_json::from_str::<Value>(&raw) {
            return Ok(parse_netcheck_json(&val, &id_map));
        }
    }
    let text = run_cli_timeout(&["netcheck"], SLOW_CLI_TIMEOUT).await?;
    Ok(parse_netcheck_text(&text))
}

fn find_peer<'a>(peers: &'a [PeerView], target: &str) -> Option<&'a PeerView> {
    let t = target.trim().trim_end_matches('.').to_ascii_lowercase();
    peers.iter().find(|p| {
        p.hostname.to_ascii_lowercase() == t
            || p.dns_name.to_ascii_lowercase() == t
            || p.ips.iter().any(|ip| ip.eq_ignore_ascii_case(&t))
            || p.id.eq_ignore_ascii_case(&t)
    })
}

async fn run_ping_until_direct_raw(clean: &str) -> String {
    let mut cmd = hidden_tokio_command(cli_program());
    cmd.args(["ping", "--until-direct=true", "--timeout=2s", "-c", "4", clean]);
    match tokio::time::timeout(Duration::from_secs(11), cmd.output()).await {
        Ok(Ok(out)) => {
            let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            if !stdout.is_empty() {
                stdout
            } else {
                stderr
            }
        }
        _ => String::new(),
    }
}

pub async fn upgrade_peer_direct(target: String) -> Result<DirectUpgradeResultView, String> {
    let clean = target.trim();
    if clean.is_empty() || clean.starts_with('-') || clean.contains(char::is_whitespace) {
        return Err("无效的对端目标标识".into());
    }
    let (peer_id, hostname, before_path, before_relay) = get_status()
        .await
        .ok()
        .and_then(|s| {
            find_peer(&s.peers, clean).map(|p| {
                (
                    p.id.clone(),
                    p.hostname.clone(),
                    p.path_kind.clone(),
                    p.relay.clone(),
                )
            })
        })
        .unwrap_or_else(|| (String::new(), clean.to_string(), "unknown".into(), String::new()));

    let raw = run_ping_until_direct_raw(clean).await;

    let probes = parse_ping_rounds(clean, &raw);
    let before_latency_ms = probes.first().and_then(|p| p.latency_ms);
    let direct_probe = probes.iter().rev().find(|p| p.direct);
    let best_latency_ms = direct_probe
        .and_then(|p| p.latency_ms)
        .or_else(|| probes.iter().filter_map(|p| p.latency_ms).reduce(f64::min));
    let last_probe = probes.last();

    invalidate_status_cache();
    let after_path = get_status()
        .await
        .ok()
        .and_then(|s| find_peer(&s.peers, clean).map(|p| p.path_kind.clone()))
        .unwrap_or_else(|| {
            if direct_probe.is_some() {
                "direct".into()
            } else {
                before_path.clone()
            }
        });

    let upgraded_to_direct = direct_probe.is_some() || after_path == "direct";
    let endpoint = direct_probe.map(|p| p.endpoint.clone()).unwrap_or_default();
    let relay = last_probe
        .map(|p| p.relay.clone())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| before_relay.clone());
    let speedup_ratio = match (before_latency_ms, best_latency_ms) {
        (Some(b), Some(a)) if upgraded_to_direct && a > 0.05 && b > a => {
            Some(((b / a) * 10.0).round() / 10.0)
        }
        _ => None,
    };

    let diagnosis = if upgraded_to_direct {
        "已成功通过 Disco 打洞建立直连隧道。".into()
    } else if after_path == "peer-relay" || relay.to_ascii_lowercase().starts_with("peer-relay(") {
        "受限于双端 NAT 环境未能直连，已自动切换至低延迟节点中继 (Peer Relay)。".into()
    } else if probes.is_empty() {
        "未收到对端响应，请确认对端设备在线、未开启阻止传入连接 (Shields Up) 且访问控制策略已放行。".into()
    } else {
        "4 轮 Disco 打洞后仍走 DERP 中继，通常由双端对称型 Hard NAT 或 UDP 41641 被防火墙拦截导致，可配置节点中继或启用 IPv6。".into()
    };

    Ok(DirectUpgradeResultView {
        peer_id,
        hostname,
        target: clean.to_string(),
        before_path,
        before_relay,
        after_path,
        upgraded_to_direct,
        before_latency_ms,
        best_latency_ms,
        speedup_ratio,
        endpoint,
        relay,
        probes,
        diagnosis,
    })
}

pub async fn batch_upgrade_direct() -> Result<BatchDirectUpgradeReportView, String> {
    let status = get_status().await?;
    let mut candidates: Vec<(u8, String)> = status
        .peers
        .into_iter()
        .filter(|p| p.online && matches!(p.path_kind.as_str(), "derp" | "idle" | "peer-relay"))
        .filter_map(|p| {
            let prio = match p.path_kind.as_str() {
                "derp" => 0,
                "idle" => 1,
                _ => 2,
            };
            let target = p
                .ips
                .first()
                .cloned()
                .filter(|s| !s.is_empty())
                .or_else(|| (!p.dns_name.is_empty()).then_some(p.dns_name))
                .or_else(|| (!p.hostname.is_empty()).then_some(p.hostname))?;
            Some((prio, target))
        })
        .collect();
    candidates.sort_by_key(|(prio, _)| *prio);
    candidates.truncate(MAX_BATCH_PEERS);

    let total_attempted = candidates.len();
    let sem = Arc::new(Semaphore::new(MAX_CONCURRENT_PINGS));
    let mut handles = Vec::with_capacity(total_attempted);
    for (_, target) in candidates {
        let permit_sem = Arc::clone(&sem);
        handles.push(tokio::spawn(async move {
            let _permit = permit_sem.acquire_owned().await.ok()?;
            upgrade_peer_direct(target).await.ok()
        }));
    }

    let mut results = Vec::with_capacity(total_attempted);
    for h in handles {
        if let Ok(Some(item)) = h.await {
            results.push(item);
        }
    }
    let upgraded_count = results.iter().filter(|r| r.upgraded_to_direct).count();
    let peer_relay_count = results
        .iter()
        .filter(|r| !r.upgraded_to_direct && r.after_path == "peer-relay")
        .count();
    let still_derp_count = results
        .len()
        .saturating_sub(upgraded_count + peer_relay_count);

    Ok(BatchDirectUpgradeReportView {
        total_attempted,
        upgraded_count,
        peer_relay_count,
        still_derp_count,
        results,
    })
}

pub async fn rebind_and_punch() -> Result<String, String> {
    let mut steps = Vec::new();
    if localapi::request("POST", "/localapi/v0/debug?action=rebind", None)
        .await
        .is_ok()
    {
        steps.push("LocalAPI UDP 端口重绑成功");
    } else if run_cli_timeout(&["debug", "rebind"], Duration::from_secs(6))
        .await
        .is_ok()
    {
        steps.push("CLI UDP 端口重绑成功");
    }
    if localapi::request("POST", "/localapi/v0/debug?action=restun", None)
        .await
        .is_ok()
    {
        steps.push("STUN 映射重探测已触发");
    } else if run_cli_timeout(&["debug", "restun"], Duration::from_secs(6))
        .await
        .is_ok()
    {
        steps.push("CLI STUN 映射重探测已触发");
    }
    invalidate_status_cache();
    if steps.is_empty() {
        let _ = netcheck_structured().await;
        return Ok("已执行深度 STUN 网络重检并刷新组网缓存（保持登录态不断连）。".into());
    }
    let _ = run_cli_timeout(&["netcheck", "--format=json"], Duration::from_secs(8)).await;
    Ok(format!(
        "{}；已刷新状态缓存并更新本机公网端点（保持在线不断连）。",
        steps.join("，")
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distinguishes_direct_derp_and_peer_relay_ping_rounds() {
        let raw = "\
pong from nas (100.64.0.9) via DERP(hkg) in 88ms
pong from nas (100.64.0.9) via peer-relay(198.51.100.10:40000:vni:7) in 29ms
pong from nas (100.64.0.9) via 203.0.113.5:41641 in 11ms";
        let rounds = parse_ping_rounds("nas", raw);
        assert_eq!(rounds.len(), 3);
        assert!(!rounds[0].direct);
        assert_eq!(rounds[0].relay, "hkg");
        assert!(!rounds[1].direct);
        assert!(rounds[1].relay.starts_with("peer-relay("));
        assert!(rounds[2].direct);
        assert_eq!(rounds[2].endpoint, "203.0.113.5:41641");
        assert_eq!(rounds[2].latency_ms, Some(11.0));
    }

    #[test]
    fn extracts_derp_pongs_even_with_direct_not_established_line() {
        let raw = "pong from node (100.64.0.9) via DERP(sfo) in 180ms\ndirect connection not established";
        let rounds = parse_ping_rounds("node", raw);
        assert_eq!(rounds.len(), 1);
        assert!(!rounds[0].direct);
        assert_eq!(rounds[0].relay, "sfo");
        assert_eq!(rounds[0].latency_ms, Some(180.0));
    }
}
