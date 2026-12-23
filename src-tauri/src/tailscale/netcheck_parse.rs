//! `tailscale netcheck --format=json` 与文本回退的结构化解析、亚太中文城市映射及对称型 NAT / 防火墙阻碍判定。

use crate::tailscale::types::{bool_field, str_field};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DerpRegionLatencyView {
    pub region_id: u64,
    pub region_code: String,
    pub region_name: String,
    pub latency_ms: f64,
    pub preferred: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct NetcheckReportView {
    pub udp: bool,
    pub ipv4: bool,
    pub ipv6: bool,
    pub ipv4_can_send: bool,
    pub ipv6_can_send: bool,
    pub mapping_varies_by_dest_ip: Option<bool>,
    pub upnp: Option<bool>,
    pub pmp: Option<bool>,
    pub pcp: Option<bool>,
    pub captive_portal: Option<bool>,
    pub preferred_derp_id: u64,
    pub preferred_derp_code: String,
    pub preferred_derp_name: String,
    pub preferred_derp_latency_ms: Option<f64>,
    pub global_v4: String,
    pub global_v6: String,
    pub derp_latencies: Vec<DerpRegionLatencyView>,
    pub nat_kind: String,
    pub nat_kind_label: String,
    pub direct_blockers: Vec<String>,
    pub source: String,
}

pub fn localize_derp_city(code: &str, raw_name: &str) -> String {
    match code.to_ascii_lowercase().as_str() {
        "hkg" => "中国香港 (HKG)".into(),
        "tok" => "日本东京 (TOK)".into(),
        "sin" => "新加坡 (SIN)".into(),
        "seo" => "韩国首尔 (SEO)".into(),
        "tpe" => "中国台北 (TPE)".into(),
        "syd" => "澳大利亚悉尼 (SYD)".into(),
        "lax" => "美国洛杉矶 (LAX)".into(),
        "sfo" => "美国旧金山 (SFO)".into(),
        "sea" => "美国西雅图 (SEA)".into(),
        "nyc" => "美国纽约 (NYC)".into(),
        "fra" => "德国法兰克福 (FRA)".into(),
        "lhr" => "英国伦敦 (LHR)".into(),
        "ams" => "荷兰阿姆斯特丹 (AMS)".into(),
        _ if !raw_name.is_empty() && !code.is_empty() => {
            format!("{raw_name} ({})", code.to_ascii_uppercase())
        }
        _ if !raw_name.is_empty() => raw_name.to_string(),
        _ if !code.is_empty() => code.to_ascii_uppercase(),
        _ => String::new(),
    }
}

fn parse_opt_bool(v: &Value, key: &str) -> Option<bool> {
    match v.get(key)? {
        Value::Bool(b) => Some(*b),
        Value::String(s) => match s.trim().to_ascii_lowercase().as_str() {
            "true" => Some(true),
            "false" => Some(false),
            _ => None,
        },
        _ => None,
    }
}

pub fn classify_nat_and_blockers(report: &mut NetcheckReportView) {
    let mut blockers = Vec::new();
    if !report.udp {
        report.nat_kind = "udp-blocked".into();
        report.nat_kind_label = "UDP 受阻".into();
        blockers.push("UDP STUN 探测失败，防火墙或校园/企业网关可能拦截了 UDP 流量，连接将被迫回退 DERP 中继（TCP 443）。".into());
    } else if report.mapping_varies_by_dest_ip == Some(true) {
        if report.ipv6 {
            report.nat_kind = "ipv6-direct".into();
            report.nat_kind_label = "IPv6 双栈直连（IPv4 对称 NAT）".into();
        } else {
            report.nat_kind = "hard-symmetric".into();
            report.nat_kind_label = "对称型 Hard NAT".into();
        }
        blockers.push("检测到 IPv4 对称型 NAT（MappingVariesByDestIP=true），公网端口随目标变化；若对端同样为对称 NAT，建议启用 IPv6、放行端口映射或配置节点中继 (Peer Relay)。".into());
    } else if report.ipv6 && !report.global_v6.is_empty() {
        report.nat_kind = "ipv6-direct".into();
        report.nat_kind_label = "IPv6 + 全锥形易打洞 NAT".into();
    } else {
        report.nat_kind = "easy".into();
        report.nat_kind_label = "全锥形 / 易打洞 NAT".into();
    }
    if report.captive_portal == Some(true) {
        blockers.push("检测到强制网页认证网关（Captive Portal），请先完成当前 Wi-Fi 登录认证。".into());
    }
    if !report.ipv4 && !report.ipv6 {
        blockers.push("未获得有效的公网 IPv4/IPv6 STUN 映射，请检查物理网卡与本机防火墙规则。".into());
    } else if !report.ipv6 {
        blockers.push("当前网络未检测到公网 IPv6 直连能力；双端均为对称型 Hard NAT 时无法利用 IPv6 绕过打洞限制。".into());
    }
    if report.upnp == Some(false) && report.pmp == Some(false) && report.pcp == Some(false) {
        blockers.push("上级路由器未开启 UPnP / NAT-PMP / PCP 自动端口映射，可在光猫/路由器开启 UPnP 或手动映射 UDP 41641。".into());
    }
    report.direct_blockers = blockers;
}

pub fn parse_netcheck_json(
    raw: &Value,
    id_map: &HashMap<u64, (String, String)>,
) -> NetcheckReportView {
    let preferred_id = raw.get("PreferredDERP").and_then(Value::as_u64).unwrap_or(0);
    let (pref_code, pref_raw_name) = id_map.get(&preferred_id).cloned().unwrap_or_default();
    let preferred_name = if preferred_id > 0 {
        let loc = localize_derp_city(&pref_code, &pref_raw_name);
        if loc.is_empty() {
            format!("DERP #{preferred_id}")
        } else {
            loc
        }
    } else {
        String::new()
    };

    let mut derp_latencies = Vec::new();
    if let Some(obj) = raw.get("RegionLatency").and_then(Value::as_object) {
        for (k, v) in obj {
            if let (Ok(rid), Some(ns)) = (k.parse::<u64>(), v.as_f64()) {
                let (code, name) = id_map.get(&rid).cloned().unwrap_or_default();
                let loc = localize_derp_city(&code, &name);
                derp_latencies.push(DerpRegionLatencyView {
                    region_id: rid,
                    region_code: code,
                    region_name: if loc.is_empty() { format!("DERP #{rid}") } else { loc },
                    latency_ms: (ns / 1_000_000.0 * 10.0).round() / 10.0,
                    preferred: rid == preferred_id && preferred_id > 0,
                });
            }
        }
    }
    derp_latencies.sort_by(|a, b| a.latency_ms.total_cmp(&b.latency_ms));
    let preferred_latency = derp_latencies
        .iter()
        .find(|d| d.preferred)
        .or_else(|| derp_latencies.first())
        .map(|d| d.latency_ms);

    let mut report = NetcheckReportView {
        udp: bool_field(raw, "UDP"),
        ipv4: bool_field(raw, "IPv4"),
        ipv6: bool_field(raw, "IPv6"),
        ipv4_can_send: bool_field(raw, "IPv4CanSend"),
        ipv6_can_send: bool_field(raw, "IPv6CanSend"),
        mapping_varies_by_dest_ip: parse_opt_bool(raw, "MappingVariesByDestIP"),
        upnp: parse_opt_bool(raw, "UPnP"),
        pmp: parse_opt_bool(raw, "PMP"),
        pcp: parse_opt_bool(raw, "PCP"),
        captive_portal: parse_opt_bool(raw, "CaptivePortal"),
        preferred_derp_id: preferred_id,
        preferred_derp_code: pref_code,
        preferred_derp_name: preferred_name,
        preferred_derp_latency_ms: preferred_latency,
        global_v4: str_field(raw, "GlobalV4"),
        global_v6: str_field(raw, "GlobalV6"),
        derp_latencies,
        source: "json".into(),
        ..Default::default()
    };
    classify_nat_and_blockers(&mut report);
    report
}

pub fn parse_netcheck_text(text: &str) -> NetcheckReportView {
    let mut r = NetcheckReportView {
        source: "text-fallback".into(),
        ..Default::default()
    };
    for line in text.lines() {
        let l = line.trim().trim_start_matches('*').trim();
        let Some((k, v)) = l.split_once(':') else {
            continue;
        };
        let val = v.trim();
        let lower = val.to_ascii_lowercase();
        let tri = match lower.as_str() {
            "true" => Some(true),
            "false" => Some(false),
            _ => None,
        };
        match k.trim() {
            "UDP" => r.udp = lower.starts_with("true") || lower.starts_with("yes"),
            "IPv4" => {
                r.ipv4 = lower.starts_with("yes");
                r.ipv4_can_send = r.ipv4;
                if let Some((_, addr)) = val.split_once(',') {
                    r.global_v4 = addr.trim().into();
                }
            }
            "IPv6" => {
                r.ipv6 = lower.starts_with("yes");
                r.ipv6_can_send = r.ipv6;
                if let Some((_, addr)) = val.split_once(',') {
                    r.global_v6 = addr.trim().into();
                }
            }
            "MappingVariesByDestIP" => r.mapping_varies_by_dest_ip = tri,
            "UPnP" => r.upnp = tri,
            "PMP" => r.pmp = tri,
            "PCP" => r.pcp = tri,
            "CaptivePortal" => r.captive_portal = tri,
            "Nearest DERP" => r.preferred_derp_name = val.to_string(),
            _ => {}
        }
    }
    classify_nat_and_blockers(&mut r);
    r
}
