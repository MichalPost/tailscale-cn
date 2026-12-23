//! Serve（仅组网分享）与 Funnel（公网暴露）管理。
//! 修复现代 CLI `--set-path=` 位置参数错误、监听端口丢失、非默认端口 URL 漏拼、以及单条映射无法独立关闭的缺陷。

use crate::tailscale::cli::run_cli_async;
use crate::tailscale::localapi;
use crate::tailscale::types::{ServeMappingView, ServeStatusView};
use serde_json::Value;

const FUNNEL_ALLOWED_PORTS: &[&str] = &["443", "8443", "10000"];

fn parse_proxy(proxy: &str) -> (String, String) {
    let p = proxy.trim();
    if p.is_empty() || p == "—" {
        return ("—".into(), "—".into());
    }
    let stripped = p
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .trim_start_matches("https+insecure://");
    let authority = stripped.split('/').next().unwrap_or(stripped);
    if let Some((host, port)) = authority.rsplit_once(':') {
        if !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
            let host = if host.is_empty() { "127.0.0.1" } else { host };
            return (host.to_string(), port.to_string());
        }
    }
    if authority.chars().all(|c| c.is_ascii_digit()) {
        return ("127.0.0.1".into(), authority.to_string());
    }
    (p.to_string(), "—".into())
}

fn format_web_url(scheme: &str, host: &str, port: &str, path: &str) -> String {
    let default_port = (scheme == "https" && port == "443") || (scheme == "http" && port == "80");
    if default_port {
        format!("{scheme}://{host}{path}")
    } else {
        format!("{scheme}://{host}:{port}{path}")
    }
}

pub fn collect_serve_mappings(v: &Value) -> Vec<ServeMappingView> {
    let mut out = Vec::new();
    let allow = v
        .get("AllowFunnel")
        .and_then(|x| x.as_object())
        .cloned()
        .unwrap_or_default();
    let tcp_map = v
        .get("TCP")
        .and_then(|x| x.as_object())
        .cloned()
        .unwrap_or_default();

    if let Some(web) = v.get("Web").and_then(|x| x.as_object()) {
        for (host_port, cfg) in web {
            let funnel = allow
                .get(host_port)
                .and_then(|x| x.as_bool())
                .unwrap_or(false);
            let (host, listen_port) = host_port
                .rsplit_once(':')
                .map(|(h, p)| (h.to_string(), p.to_string()))
                .unwrap_or_else(|| (host_port.clone(), "443".into()));

            let is_http = tcp_map
                .get(&listen_port)
                .and_then(|t| t.get("HTTP"))
                .and_then(|b| b.as_bool())
                .unwrap_or(listen_port == "80");
            let protocol = if is_http { "http" } else { "https" };

            if let Some(handlers) = cfg.get("Handlers").and_then(|x| x.as_object()) {
                for (path, h) in handlers {
                    let (proxy, target_host, target_port) =
                        if let Some(px) = h.get("Proxy").and_then(|x| x.as_str()) {
                            let (th, tp) = parse_proxy(px);
                            (px.to_string(), th, tp)
                        } else if let Some(fp) = h.get("Path").and_then(|x| x.as_str()) {
                            (fp.to_string(), "本地静态目录".into(), "—".into())
                        } else if let Some(txt) = h.get("Text").and_then(|x| x.as_str()) {
                            let preview: String = txt.chars().take(24).collect();
                            (format!("text:{preview}"), "固定文本响应".into(), "—".into())
                        } else {
                            ("—".into(), "—".into(), "—".into())
                        };

                    let url = format_web_url(protocol, &host, &listen_port, path);
                    out.push(ServeMappingView {
                        id: format!("{host_port}|{path}|{proxy}"),
                        host: host.clone(),
                        listen_port: listen_port.clone(),
                        protocol: protocol.to_string(),
                        path: path.clone(),
                        proxy,
                        target_host,
                        target_port,
                        funnel,
                        kind: if funnel {
                            "公网暴露 (Funnel)".into()
                        } else {
                            "仅组网 (Serve)".into()
                        },
                        url,
                    });
                }
            }
        }
    }

    for (port, cfg) in &tcp_map {
        if let Some(fwd) = cfg.get("TCPForward").and_then(|x| x.as_str()) {
            if fwd.is_empty() {
                continue;
            }
            let funnel = allow
                .iter()
                .any(|(k, val)| k.ends_with(&format!(":{port}")) && val.as_bool() == Some(true));
            let (target_host, target_port) = parse_proxy(fwd);
            out.push(ServeMappingView {
                id: format!("tcp|{port}|{fwd}"),
                host: "TCP".into(),
                listen_port: port.clone(),
                protocol: "tcp".into(),
                path: "/".into(),
                proxy: fwd.to_string(),
                target_host,
                target_port,
                funnel,
                kind: if funnel {
                    "公网 TCP (Funnel)".into()
                } else {
                    "组网 TCP (Serve)".into()
                },
                url: format!("tcp://本机域名:{port}"),
            });
        }
    }
    out
}

fn summarize_serve_mappings(mappings: &[ServeMappingView]) -> String {
    if mappings.is_empty() {
        "当前无活跃的服务分享映射".into()
    } else {
        mappings
            .iter()
            .map(|m| format!("{} → {} [{}]", m.url, m.proxy, m.kind))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

fn translate_serve_error(err: String) -> String {
    let lower = err.to_ascii_lowercase();
    if lower.contains("https") && (lower.contains("not enabled") || lower.contains("cert")) {
        format!(
            "组网尚未开启 HTTPS 证书支持。请前往「云端管理 → 组网设置」或官方控制台 DNS 页面开启 HTTPS Certificates。\n原始提示：{err}"
        )
    } else if lower.contains("funnel") && (lower.contains("acl") || lower.contains("policy") || lower.contains("not allowed") || lower.contains("nodeattrs")) {
        format!(
            "访问控制策略（ACL）尚未允许本机使用公网暴露（Funnel）。请在策略 nodeAttrs 中为本机添加 \"funnel\" 权限。\n原始提示：{err}"
        )
    } else if lower.contains("magicdns") {
        format!("使用服务分享需要先在组网开启 MagicDNS。\n原始提示：{err}")
    } else {
        err
    }
}

pub async fn serve_status() -> Result<ServeStatusView, String> {
    if let Ok(v) = localapi::get_json("/localapi/v0/serve-config").await {
        let mappings = collect_serve_mappings(&v);
        return Ok(ServeStatusView {
            summary: summarize_serve_mappings(&mappings),
            raw_json: serde_json::to_string_pretty(&v).unwrap_or_else(|_| "{}".into()),
            mappings,
        });
    }
    let text = match run_cli_async(&["serve", "status", "--json"]).await {
        Ok(t) => t,
        Err(_) => run_cli_async(&["serve", "status"]).await?,
    };
    let v: Value = serde_json::from_str(&text)
        .map_err(|e| format!("解析服务分享状态失败：{e}"))?;
    let mappings = collect_serve_mappings(&v);
    Ok(ServeStatusView {
        summary: summarize_serve_mappings(&mappings),
        raw_json: text,
        mappings,
    })
}

pub async fn serve_set(target: String, funnel: bool) -> Result<String, String> {
    serve_publish(target, "/".into(), funnel, None, None).await
}

pub async fn serve_publish(
    target: String,
    path: String,
    funnel: bool,
    listen_port: Option<String>,
    protocol: Option<String>,
) -> Result<String, String> {
    let t = target.trim();
    if t.is_empty() || t.starts_with('-') {
        return Err("请填写有效的本地端口或目标地址（如 5173 或 http://127.0.0.1:5173）".into());
    }

    let proto = protocol
        .as_deref()
        .unwrap_or("https")
        .trim()
        .to_ascii_lowercase();
    let default_lp = if proto == "http" { "80" } else { "443" };
    let lp = listen_port
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_lp);
    if !lp.chars().all(|c| c.is_ascii_digit()) {
        return Err("监听端口必须为数字".into());
    }
    if funnel {
        if proto == "http" {
            return Err("公网暴露（Funnel）强制要求加密传输，不支持明文 HTTP，请选择 HTTPS 或 TCP。".into());
        }
        if !FUNNEL_ALLOWED_PORTS.contains(&lp) {
            return Err("公网暴露（Funnel）官方仅允许监听 443、8443 或 10000 端口。".into());
        }
    }

    let mount = {
        let p = path.trim();
        if p.is_empty() {
            "/".to_string()
        } else if p.starts_with('/') {
            p.to_string()
        } else {
            format!("/{p}")
        }
    };
    if mount.contains(char::is_whitespace) {
        return Err("挂载路径不能包含空格".into());
    }

    let dest = if t.chars().all(|c| c.is_ascii_digit()) {
        if proto == "tcp" {
            format!("tcp://127.0.0.1:{t}")
        } else {
            format!("http://127.0.0.1:{t}")
        }
    } else {
        t.to_string()
    };

    let subcmd = if funnel { "funnel" } else { "serve" };
    let proto_flag = match proto.as_str() {
        "http" => format!("--http={lp}"),
        "tcp" => format!("--tcp={lp}"),
        _ => format!("--https={lp}"),
    };

    let mut args: Vec<String> = vec![subcmd.into(), "--bg".into(), "--yes".into(), proto_flag];
    if proto != "tcp" && mount != "/" {
        args.push(format!("--set-path={mount}"));
    }
    args.push(dest);

    let refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    run_cli_async(&refs).await.map_err(translate_serve_error)
}

/// 单条关闭指定端口与路径的服务映射（无需清空全部规则）
pub async fn serve_remove(
    listen_port: String,
    protocol: String,
    path: String,
    funnel: bool,
) -> Result<String, String> {
    let lp = listen_port.trim();
    if lp.is_empty() || !lp.chars().all(|c| c.is_ascii_digit()) {
        return Err("无效的监听端口".into());
    }
    let proto = protocol.trim().to_ascii_lowercase();
    let subcmd = if funnel { "funnel" } else { "serve" };
    let proto_flag = match proto.as_str() {
        "http" => format!("--http={lp}"),
        "tcp" => format!("--tcp={lp}"),
        _ => format!("--https={lp}"),
    };
    let mut args: Vec<String> = vec![subcmd.into(), proto_flag];
    let mount = path.trim();
    if proto != "tcp" && !mount.is_empty() && mount != "/" && mount != "—" {
        let normalized = if mount.starts_with('/') {
            mount.to_string()
        } else {
            format!("/{mount}")
        };
        args.push(format!("--set-path={normalized}"));
    }
    args.push("off".into());
    let refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    run_cli_async(&refs).await.map_err(translate_serve_error)
}

pub async fn serve_reset(funnel: bool) -> Result<String, String> {
    if funnel {
        run_cli_async(&["funnel", "reset"]).await
    } else {
        run_cli_async(&["serve", "reset"]).await
    }
}
