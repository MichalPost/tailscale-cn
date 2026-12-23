//! 一键系统与网络体检医生（9 维度量化评分 0–100 + Clash/Mihomo 198.18.0.0/15 Fake-IP TUN 冲突检测 + 一键修复引导）。

use crate::tailscale::cli::hidden_tokio_command;
use crate::tailscale::drive_mount::webclient_status;
use crate::tailscale::kernel::kernel_info;
use crate::tailscale::prefs::ip_forward_hint;
use crate::tailscale::status::get_status;
use crate::tailscale::types::{DoctorCheckItem, DoctorReportView};
use std::time::Duration;

async fn detect_proxy_tun_conflict() -> (bool, String) {
    #[cfg(windows)]
    {
        let mut cmd = hidden_tokio_command("ipconfig");
        if let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(3), cmd.output()).await {
            let text = String::from_utf8_lossy(&out.stdout);
            let has_fake_ip = text.contains("198.18.") || text.contains("198.19.");
            let lower = text.to_ascii_lowercase();
            let has_tun_name = lower.contains("mihomo")
                || lower.contains("clash")
                || lower.contains("sing-box")
                || lower.contains("meta");
            if has_fake_ip || has_tun_name {
                return (
                    true,
                    "检测到本机存在代理虚拟网卡（198.18.0.0/15 Fake-IP 或 Clash/Mihomo/sing-box TUN），若组网域名无法解析或直连被劫持，请在代理软件中将 100.64.0.0/10、fd7a:115c:a1e0::/48 与 *.ts.net 加入 TUN 绕过（route-exclude-address / fake-ip-filter）。".into(),
                );
            }
        }
        (false, "未检测到 198.18.0.0/15 代理 Fake-IP 虚拟网卡路由冲突。".into())
    }
    #[cfg(not(windows))]
    {
        let mut cmd = hidden_tokio_command("ip");
        cmd.arg("addr");
        if let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(2), cmd.output()).await {
            let text = String::from_utf8_lossy(&out.stdout);
            if text.contains("198.18.") || text.contains("198.19.") {
                return (
                    true,
                    "检测到 198.18.0.0/15 Fake-IP 代理 TUN 网卡，请确保已放行 100.64.0.0/10 与 *.ts.net。".into(),
                );
            }
        }
        (false, "未检测到 198.18.0.0/15 代理 TUN 路由冲突。".into())
    }
}

pub async fn doctor_run() -> DoctorReportView {
    let (kinfo, status_res, proxy_conflict, fake_ip, wc, fwd) = tokio::join!(
        kernel_info(),
        get_status(),
        detect_proxy_tun_conflict(),
        crate::tailscale::prefs::detect_controlplane_fake_ip(""),
        webclient_status(),
        ip_forward_hint()
    );

    let mut checks = Vec::with_capacity(9);
    let mut score: i32 = 100;

    // 1. 内核守护进程状态
    if kinfo.ready {
        checks.push(DoctorCheckItem {
            id: "kernel-service".into(),
            label: "Tailscale 组网系统服务".into(),
            status: "pass".into(),
            detail: kinfo.detail.clone(),
            fix_action: None,
        });
    } else {
        score -= 30;
        checks.push(DoctorCheckItem {
            id: "kernel-service".into(),
            label: "Tailscale 组网系统服务".into(),
            status: "fail".into(),
            detail: "后台服务未运行或尚未注册，所有组网功能均依赖该系统服务。".into(),
            fix_action: Some("ensure-kernel".into()),
        });
    }

    // 2. Wintun 驱动完整性
    if kinfo.wintun_present {
        checks.push(DoctorCheckItem {
            id: "wintun".into(),
            label: "WinTUN 高性能虚拟网卡驱动".into(),
            status: "pass".into(),
            detail: "wintun.dll 驱动文件完整就绪。".into(),
            fix_action: None,
        });
    } else {
        score -= 20;
        checks.push(DoctorCheckItem {
            id: "wintun".into(),
            label: "WinTUN 高性能虚拟网卡驱动".into(),
            status: "fail".into(),
            detail: "缺少 wintun.dll，无法创建加密隧道虚拟网卡。".into(),
            fix_action: Some("ensure-kernel".into()),
        });
    }

    // 3. UDP 41641 直连防火墙规则
    if kinfo.firewall_ready {
        checks.push(DoctorCheckItem {
            id: "firewall-udp".into(),
            label: "WireGuard UDP 41641 入站直连放行".into(),
            status: "pass".into(),
            detail: "Windows 防火墙已放行 UDP 41641 与守护进程入站打洞。".into(),
            fix_action: None,
        });
    } else {
        score -= 12;
        checks.push(DoctorCheckItem {
            id: "firewall-udp".into(),
            label: "WireGuard UDP 41641 入站直连放行".into(),
            status: "warn".into(),
            detail: "未检测到 TailCN UDP 41641 防火墙规则，可能导致对端无法直连本机而退化为 DERP 中继。".into(),
            fix_action: Some("ensure-kernel".into()),
        });
    }

    // 4. LocalAPI Named Pipe 高速通道
    if kinfo.local_api_fast {
        checks.push(DoctorCheckItem {
            id: "localapi".into(),
            label: "LocalAPI 命名管道高速 IPC (<2ms)".into(),
            status: "pass".into(),
            detail: "当前正通过系统命名管道零进程开销直连 tailscaled。".into(),
            fix_action: None,
        });
    } else {
        score -= 5;
        checks.push(DoctorCheckItem {
            id: "localapi".into(),
            label: "LocalAPI 命名管道高速 IPC".into(),
            status: "warn".into(),
            detail: "当前退化为 CLI 异步子进程桥接（功能可用但延迟较高）。".into(),
            fix_action: if kinfo.ready { None } else { Some("ensure-kernel".into()) },
        });
    }

    // 5~7. 基于 StatusView 的连接、Health 告警与转发检查
    match status_res {
        Ok(st) => {
            if st.backend_state == "Running" && !st.self_expired {
                checks.push(DoctorCheckItem {
                    id: "connection".into(),
                    label: "组网隧道与节点密钥状态".into(),
                    status: "pass".into(),
                    detail: format!(
                        "在线运行中 · 本机 IP {} · 首选 DERP {}",
                        st.self_ips.first().cloned().unwrap_or_else(|| "—".into()),
                        if st.self_relay.is_empty() { "未探测".into() } else { st.self_relay.to_uppercase() }
                    ),
                    fix_action: None,
                });
            } else if st.backend_state == "NeedsLogin" || st.prefs.logged_out || st.self_expired {
                score -= 18;
                checks.push(DoctorCheckItem {
                    id: "connection".into(),
                    label: "组网隧道与节点密钥状态".into(),
                    status: "warn".into(),
                    detail: "账号尚未登录或节点密钥已过期，请完成浏览器身份验证。".into(),
                    fix_action: Some("login".into()),
                });
            } else {
                score -= 12;
                checks.push(DoctorCheckItem {
                    id: "connection".into(),
                    label: "组网隧道与节点密钥状态".into(),
                    status: "warn".into(),
                    detail: format!("当前处于未连接状态（{}），点击一键连接即可上线。", st.backend_state),
                    fix_action: Some("connect".into()),
                });
            }

            if st.health.is_empty() {
                checks.push(DoctorCheckItem {
                    id: "daemon-health".into(),
                    label: "内核自检健康度 (Status.Health)".into(),
                    status: "pass".into(),
                    detail: "内核控制面、证书与坐标同步 0 告警。".into(),
                    fix_action: None,
                });
            } else {
                score -= 10;
                checks.push(DoctorCheckItem {
                    id: "daemon-health".into(),
                    label: "内核自检健康度 (Status.Health)".into(),
                    status: "warn".into(),
                    detail: st.health.join("；"),
                    fix_action: None,
                });
            }

            let needs_fwd = st.prefs.advertise_exit_node || !st.prefs.advertise_routes.is_empty();
            if !needs_fwd || fwd.ok {
                checks.push(DoctorCheckItem {
                    id: "ip-forward".into(),
                    label: "子网路由 / 出口节点系统 IP 转发".into(),
                    status: "pass".into(),
                    detail: if needs_fwd {
                        fwd.detail
                    } else {
                        "本机当前未宣告子网路由或出口节点，无需强制开启系统转发。".into()
                    },
                    fix_action: None,
                });
            } else {
                score -= 12;
                checks.push(DoctorCheckItem {
                    id: "ip-forward".into(),
                    label: "子网路由 / 出口节点系统 IP 转发".into(),
                    status: "fail".into(),
                    detail: "本机已宣告子网路由或出口节点，但 Windows IP 转发尚未开启，跨网段流量将被丢弃！".into(),
                    fix_action: Some("enable-ip-forward".into()),
                });
            }
        }
        Err(_) => {
            score -= 15;
            checks.push(DoctorCheckItem {
                id: "connection".into(),
                label: "组网状态快照读取".into(),
                status: "fail".into(),
                detail: "无法从守护进程读取组网状态，请先启动组网服务。".into(),
                fix_action: Some("ensure-kernel".into()),
            });
        }
    }

    // 8. 国内常见代理 Fake-IP / TUN 冲突检查
    if let Some(fake) = fake_ip {
        score -= 18;
        checks.push(DoctorCheckItem {
            id: "proxy-tun".into(),
            label: "第三方代理虚拟网卡 (Clash/Mihomo) 兼容性".into(),
            status: "fail".into(),
            detail: format!(
                "检测到控制面 Fake-IP DNS 劫持：controlplane.tailscale.com -> {fake}。点击「一键自动修复」仅会安全写入 Clash Verge 的 dns_config.yaml（fake-ip-filter：+.tailscale.com、+.tailscale.io、+.ts.net）并刷新 Fake-IP/DNS 缓存（不触碰运行中 TUN 网卡、不会断网），完成后请在 Clash Verge 内点击一次重载生效。"
            ),
            fix_action: Some("fix-clash-bypass".into()),
        });
    } else {
        let (has_conflict, conflict_msg) = proxy_conflict;
        checks.push(DoctorCheckItem {
            id: "proxy-tun".into(),
            label: "第三方代理虚拟网卡 (Clash/Mihomo) 兼容性".into(),
            status: if has_conflict {
                score -= 6;
                "warn".into()
            } else {
                "pass".into()
            },
            detail: conflict_msg,
            fix_action: if has_conflict { Some("fix-clash-bypass".into()) } else { None },
        });
    }

    // 9. Taildrive WebDAV 盘符挂载环境
    if !wc.supported || (wc.running && wc.basic_auth_level >= 2) {
        checks.push(DoctorCheckItem {
            id: "webclient".into(),
            label: "Taildrive 本地盘符挂载服务 (WebClient)".into(),
            status: "pass".into(),
            detail: wc.detail,
            fix_action: None,
        });
    } else {
        score -= 5;
        checks.push(DoctorCheckItem {
            id: "webclient".into(),
            label: "Taildrive 本地盘符挂载服务 (WebClient)".into(),
            status: "warn".into(),
            detail: wc.detail,
            fix_action: Some("ensure-webclient".into()),
        });
    }

    let final_score = score.clamp(0, 100) as u8;
    let summary = if final_score >= 92 {
        "系统与组网链路健康度极佳，所有直连与桌面增强能力均已就绪。".into()
    } else if final_score >= 70 {
        "核心组网可用，存在少量可一键优化的防火墙、转发或代理兼容项。".into()
    } else {
        "检测到关键服务或认证阻塞项，请点击对应条目的「一键修复」立即恢复。".into()
    };

    DoctorReportView {
        score: final_score,
        summary,
        checks,
    }
}
