//! 本机监听 TCP 端口自动扫描（供组网服务分享 Serve / 公网暴露 Funnel 一键快选）与复用连接池的目标端点连通性探测。

use crate::tailscale::cli::hidden_tokio_command;
use crate::tailscale::types::{EndpointProbeView, LocalPortInfo};
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

static PROBE_HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn shared_probe_client() -> Result<&'static reqwest::Client, String> {
    if let Some(c) = PROBE_HTTP_CLIENT.get() {
        return Ok(c);
    }
    let built = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::limited(3))
        .build()
        .map_err(|e| format!("初始化探测客户端失败：{e}"))?;
    let _ = PROBE_HTTP_CLIENT.set(built);
    PROBE_HTTP_CLIENT
        .get()
        .ok_or_else(|| "无法读取共享探测客户端".to_string())
}

fn known_port_hint(port: u16, proc_name: &str) -> String {
    let lower = proc_name.to_ascii_lowercase();
    if lower.contains("ollama") || port == 11434 {
        return "Ollama 本地大模型 API".into();
    }
    if port == 7860 || port == 8188 {
        return "Gradio / ComfyUI Web".into();
    }
    match port {
        80 => "HTTP Web 服务".into(),
        443 => "HTTPS Web 服务".into(),
        1420 => "TailCN 开发热重载".into(),
        3000 => "Node / Next.js / Grafana".into(),
        3001 => "Web 应用 / Uptime Kuma".into(),
        4000 | 4200 | 4321 => "前端开发服务".into(),
        5000 | 5001 => "Flask / .NET / Synology".into(),
        5173 | 5174 => "Vite 前端服务".into(),
        5678 => "n8n 工作流自动化".into(),
        6379 => "Redis 缓存".into(),
        8000 | 8008 => "FastAPI / Django / Python".into(),
        8080 | 8081 => "HTTP 代理 / Web 控制台".into(),
        8096 => "Jellyfin 影音中心".into(),
        8123 => "Home Assistant 智能家居".into(),
        8443 => "HTTPS 管理后台".into(),
        8888 => "Jupyter Notebook".into(),
        9000 | 9443 => "Portainer / MinIO".into(),
        9090 => "Prometheus / Cockpit".into(),
        _ => {
            if lower.contains("node") || lower.contains("bun") || lower.contains("deno") {
                "Node/Bun Web 服务".into()
            } else if lower.contains("python") || lower.contains("uvicorn") {
                "Python 服务".into()
            } else if lower.contains("nginx") || lower.contains("caddy") {
                "反向代理 / 静态站点".into()
            } else if lower.contains("docker") || lower.contains("wsl") {
                "容器 / WSL 映射端口".into()
            } else {
                "本地 TCP 监听服务".into()
            }
        }
    }
}

fn is_system_noise_port(port: u16, proc_name: &str) -> bool {
    if matches!(port, 135 | 139 | 445 | 5040 | 5252 | 7680 | 41641) || port >= 49152 {
        return true;
    }
    let lower = proc_name.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "system" | "svchost.exe" | "lsass.exe" | "wininit.exe" | "services.exe" | "spoolsv.exe" | "tailscaled.exe"
    )
}

fn parse_host_port(endpoint: &str) -> Option<(String, u16)> {
    let trimmed = endpoint.trim();
    let (host_raw, port_str) = trimmed.rsplit_once(':')?;
    let port = port_str.parse::<u16>().ok()?;
    if port == 0 {
        return None;
    }
    let host = host_raw.trim_matches(|c| c == '[' || c == ']').to_string();
    Some((host, port))
}

#[cfg(windows)]
fn parse_tasklist_csv(csv: &str) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    for line in csv.lines() {
        let cols: Vec<&str> = line.split("\",\"").collect();
        if cols.len() >= 2 {
            let name = cols[0].trim_start_matches('"').trim().to_string();
            let pid_str = cols[1].trim_end_matches('"').trim();
            if let Ok(pid) = pid_str.parse::<u32>() {
                map.insert(pid, name);
            }
        }
    }
    map
}

pub async fn scan_local_ports() -> Result<Vec<LocalPortInfo>, String> {
    let mut by_port: BTreeMap<u16, LocalPortInfo> = BTreeMap::new();

    #[cfg(windows)]
    {
        let mut net_cmd = hidden_tokio_command("netstat");
        net_cmd.args(["-ano", "-p", "tcp"]);
        let mut task_cmd = hidden_tokio_command("tasklist");
        task_cmd.args(["/FO", "CSV", "/NH"]);

        let (net_res, task_res) = tokio::join!(
            tokio::time::timeout(Duration::from_secs(4), net_cmd.output()),
            tokio::time::timeout(Duration::from_secs(4), task_cmd.output())
        );

        let pid_map = task_res
            .ok()
            .and_then(Result::ok)
            .map(|o| parse_tasklist_csv(&String::from_utf8_lossy(&o.stdout)))
            .unwrap_or_default();

        let net_out = net_res
            .map_err(|_| "扫描本机监听端口超时".to_string())?
            .map_err(|e| format!("调用 netstat 失败：{e}"))?;
        let text = String::from_utf8_lossy(&net_out.stdout);

        for line in text.lines() {
            let parts: Vec<&str> = line.split_whitespace().collect();
            if parts.len() < 5 || !parts[0].eq_ignore_ascii_case("TCP") {
                continue;
            }
            if !parts[3].eq_ignore_ascii_case("LISTENING") && !parts[3].contains("LISTEN") {
                continue;
            }
            let Some((host, port)) = parse_host_port(parts[1]) else {
                continue;
            };
            if !matches!(host.as_str(), "127.0.0.1" | "0.0.0.0" | "::1" | "::") {
                continue;
            }
            let pid = parts[4].parse::<u32>().ok();
            let proc_name = pid
                .and_then(|p| pid_map.get(&p).cloned())
                .unwrap_or_default();
            if is_system_noise_port(port, &proc_name) {
                continue;
            }
            let hint = known_port_hint(port, &proc_name);
            by_port.entry(port).or_insert(LocalPortInfo {
                port,
                bind_addr: host,
                pid,
                process_name: proc_name,
                hint,
            });
        }
    }

    #[cfg(not(windows))]
    {
        let _ = HashMap::<u32, String>::new();
        let mut ss_cmd = hidden_tokio_command("ss");
        ss_cmd.args(["-tlnp"]);
        if let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(3), ss_cmd.output()).await {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines().skip(1) {
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() < 4 {
                    continue;
                }
                let Some((host, port)) = parse_host_port(parts[3]) else {
                    continue;
                };
                let proc_name = line
                    .split("users:((\"")
                    .nth(1)
                    .and_then(|s| s.split('"').next())
                    .unwrap_or("")
                    .to_string();
                if is_system_noise_port(port, &proc_name) {
                    continue;
                }
                let hint = known_port_hint(port, &proc_name);
                by_port.entry(port).or_insert(LocalPortInfo {
                    port,
                    bind_addr: host,
                    pid: None,
                    process_name: proc_name,
                    hint,
                });
            }
        }
    }

    Ok(by_port.into_values().collect())
}

pub async fn probe_endpoint(url: String) -> Result<EndpointProbeView, String> {
    let clean = url.trim();
    if clean.is_empty() {
        return Err("探测地址不能为空".into());
    }
    let started = Instant::now();

    if clean.starts_with("http://") || clean.starts_with("https://") {
        let client = shared_probe_client()?;
        match client.get(clean).send().await {
            Ok(resp) => {
                let code = resp.status().as_u16();
                let ms = started.elapsed().as_millis() as u64;
                Ok(EndpointProbeView {
                    ok: code < 500,
                    status: Some(code),
                    latency_ms: ms,
                    detail: format!("HTTP {code} · 响应耗时 {ms} ms"),
                })
            }
            Err(e) => {
                let ms = started.elapsed().as_millis() as u64;
                Ok(EndpointProbeView {
                    ok: false,
                    status: None,
                    latency_ms: ms,
                    detail: format!("连接未就绪：{e}"),
                })
            }
        }
    } else {
        let addr = clean.trim_start_matches("tcp://");
        match tokio::time::timeout(
            Duration::from_secs(4),
            tokio::net::TcpStream::connect(addr),
        )
        .await
        {
            Ok(Ok(_)) => {
                let ms = started.elapsed().as_millis() as u64;
                Ok(EndpointProbeView {
                    ok: true,
                    status: None,
                    latency_ms: ms,
                    detail: format!("TCP 端口握手成功 · {ms} ms"),
                })
            }
            Ok(Err(e)) => Ok(EndpointProbeView {
                ok: false,
                status: None,
                latency_ms: started.elapsed().as_millis() as u64,
                detail: format!("TCP 端口拒绝或不可达：{e}"),
            }),
            Err(_) => Ok(EndpointProbeView {
                ok: false,
                status: None,
                latency_ms: 4000,
                detail: "TCP 连接超时（>4s）".into(),
            }),
        }
    }
}
