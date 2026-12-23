//! Taildrive Windows WebDAV 盘符挂载引擎：
//! 1. 原生 `winreg` 检测 `WebClient` 服务启动模式与 `BasicAuthLevel`（Windows 默认仅允许 HTTPS WebDAV，挂载 `http://100.100.100.100:8080` 须确保 `BasicAuthLevel >= 2`）。
//! 2. 一键 UAC 自动修复并启动 `WebClient` 服务。
//! 3. 枚举 `Z:`~`M:` 空闲盘符，一键挂载 / 卸载 Taildrive 网络驱动器。

use crate::tailscale::cli::hidden_tokio_command;
use crate::tailscale::types::{DriveMountItem, DriveMountsOverview, WebClientStatus};
use std::path::Path;
use std::time::Duration;

const TAILDRIVE_HOST: &str = "100.100.100.100";

fn normalize_drive_letter(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('\\').trim_end_matches(':');
    if trimmed.len() != 1 {
        return Err("盘符格式不合法（请选择单个英文字母盘符，如 Z:）".into());
    }
    let ch = trimmed.chars().next().unwrap_or(' ');
    if !ch.is_ascii_alphabetic() {
        return Err("盘符必须是 A-Z 英文字母".into());
    }
    let upper = ch.to_ascii_uppercase();
    if matches!(upper, 'A' | 'B' | 'C') {
        return Err("出于系统安全保护，不允许覆盖系统保留盘符 A:/B:/C:".into());
    }
    Ok(format!("{upper}:"))
}

fn sanitize_subpath(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_matches('/');
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.contains("..")
        || trimmed.contains('\\')
        || trimmed.contains(char::is_control)
        || trimmed.starts_with('-')
    {
        return Err("挂载子路径包含非法字符".into());
    }
    Ok(trimmed.to_string())
}

pub async fn webclient_status() -> WebClientStatus {
    #[cfg(not(windows))]
    {
        WebClientStatus {
            supported: false,
            running: true,
            start_type: "POSIX_NATIVE".into(),
            basic_auth_level: 2,
            detail: "当前平台可直接通过系统文件管理器挂载 http://100.100.100.100:8080 WebDAV。".into(),
        }
    }

    #[cfg(windows)]
    {
        let (start_code, basic_auth_level) = tokio::task::spawn_blocking(|| {
            use winreg::enums::HKEY_LOCAL_MACHINE;
            use winreg::RegKey;

            let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
            let start = hklm
                .open_subkey(r"SYSTEM\CurrentControlSet\Services\WebClient")
                .and_then(|k| k.get_value::<u32, _>("Start"))
                .unwrap_or(99);
            let auth = hklm
                .open_subkey(r"SYSTEM\CurrentControlSet\Services\WebClient\Parameters")
                .and_then(|k| k.get_value::<u32, _>("BasicAuthLevel"))
                .unwrap_or(1);
            (start, auth)
        })
        .await
        .unwrap_or((99, 1));

        let mut sc_cmd = hidden_tokio_command("sc");
        sc_cmd.args(["query", "WebClient"]);
        let running = tokio::time::timeout(Duration::from_secs(3), sc_cmd.output())
            .await
            .ok()
            .and_then(Result::ok)
            .map(|o| String::from_utf8_lossy(&o.stdout).contains("RUNNING"))
            .unwrap_or(false);

        let start_type = match start_code {
            2 => "AUTO_START",
            3 => "DEMAND_START",
            4 => "DISABLED",
            _ => "UNKNOWN",
        }
        .to_string();

        let ready = running && basic_auth_level >= 2;
        let detail = if ready {
            "Windows WebClient 服务运行正常且已支持本地 HTTP WebDAV 挂载（BasicAuthLevel=2）。".into()
        } else if !running {
            "Windows WebClient 服务当前未运行（或被禁用），点击「一键修复并启动 WebClient」即可解锁盘符挂载。".into()
        } else {
            "WebClient 正在运行，但注册表 BasicAuthLevel < 2 可能会阻止挂载 100.100.100.100:8080，建议点击一键修复。".into()
        };

        WebClientStatus {
            supported: start_code != 99,
            running,
            start_type,
            basic_auth_level,
            detail,
        }
    }
}

pub async fn ensure_webclient() -> Result<WebClientStatus, String> {
    #[cfg(not(windows))]
    {
        Ok(webclient_status().await)
    }
    #[cfg(windows)]
    {
        let script = "\
            $ErrorActionPreference = 'Continue'\r\n\
            if (Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters') {\r\n\
              Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters' -Name 'BasicAuthLevel' -Value 2 -Type DWord\r\n\
            }\r\n\
            sc.exe config WebClient start= auto | Out-Null\r\n\
            net.exe start WebClient 2>$null | Out-Null\r\n\
            if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 2) { exit $LASTEXITCODE }\r\n\
            exit 0\r\n";

        tokio::task::spawn_blocking(move || {
            crate::tailscale::kernel::run_elevated_powershell_blocking(
                "webclient",
                script,
                "配置并启动 Windows WebClient 服务",
            )
        })
        .await
        .map_err(|e| e.to_string())??;

        Ok(webclient_status().await)
    }
}

pub async fn drive_mounts() -> Result<DriveMountsOverview, String> {
    #[cfg(not(windows))]
    {
        Ok(DriveMountsOverview {
            available_letters: vec!["Z:".into()],
            mounted: vec![],
        })
    }
    #[cfg(windows)]
    {
        let mut cmd = hidden_tokio_command("net");
        cmd.arg("use");
        let text = tokio::time::timeout(Duration::from_secs(5), cmd.output())
            .await
            .ok()
            .and_then(Result::ok)
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default();

        let mut mounted = Vec::new();
        let mut used_letters = Vec::new();

        for line in text.lines() {
            let tokens: Vec<&str> = line.split_whitespace().collect();
            for (idx, tok) in tokens.iter().enumerate() {
                if tok.len() == 2
                    && tok.ends_with(':')
                    && tok.chars().next().map(|c| c.is_ascii_alphabetic()).unwrap_or(false)
                {
                    let letter = tok.to_ascii_uppercase();
                    used_letters.push(letter.clone());
                    let rest = tokens[idx + 1..].join(" ");
                    if rest.contains(TAILDRIVE_HOST) || rest.to_ascii_lowercase().contains("davwwwroot") {
                        let status = if idx > 0 {
                            tokens[0].to_string()
                        } else {
                            "OK".into()
                        };
                        mounted.push(DriveMountItem {
                            letter,
                            remote_url: rest,
                            status,
                        });
                    }
                    break;
                }
            }
        }

        let mut available = Vec::new();
        for ch in ('M'..='Z').rev() {
            let candidate = format!("{ch}:");
            let root_path = format!("{ch}:\\");
            if !used_letters.contains(&candidate) && !Path::new(&root_path).exists() {
                available.push(candidate);
            }
        }

        Ok(DriveMountsOverview {
            available_letters: available,
            mounted,
        })
    }
}

pub async fn drive_mount_letter(
    letter: String,
    subpath: Option<String>,
    persistent: bool,
) -> Result<String, String> {
    let clean_letter = normalize_drive_letter(&letter)?;
    let clean_sub = sanitize_subpath(subpath.as_deref().unwrap_or(""))?;

    #[cfg(not(windows))]
    {
        let _ = persistent;
        let url = if clean_sub.is_empty() {
            format!("http://{TAILDRIVE_HOST}:8080")
        } else {
            format!("http://{TAILDRIVE_HOST}:8080/{clean_sub}")
        };
        Err(format!(
            "当前系统无需盘符映射，请在系统文件管理器中直接连接服务器：{url}（目标盘符 {clean_letter}）"
        ))
    }

    #[cfg(windows)]
    {
        let wc = webclient_status().await;
        if !wc.running {
            let _ = ensure_webclient().await?;
        }

        let http_url = if clean_sub.is_empty() {
            format!("http://{TAILDRIVE_HOST}:8080")
        } else {
            format!("http://{TAILDRIVE_HOST}:8080/{clean_sub}")
        };
        let unc_url = if clean_sub.is_empty() {
            format!(r"\\{TAILDRIVE_HOST}@8080\DavWWWRoot")
        } else {
            format!(
                r"\\{TAILDRIVE_HOST}@8080\DavWWWRoot\{}",
                clean_sub.replace('/', "\\")
            )
        };
        let persist_flag = if persistent {
            "/persistent:yes"
        } else {
            "/persistent:no"
        };

        // 优先使用 Windows WebDAV 原生 UNC 语法（免 HTTP 协议协商等待，兼容性最佳），失败回退 HTTP URL
        for target in [&unc_url, &http_url] {
            let mut cmd = hidden_tokio_command("net");
            cmd.args(["use", &clean_letter, target, persist_flag]);
            if let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(12), cmd.output()).await {
                if out.status.success() {
                    return Ok(format!("已成功将 Taildrive 挂载至本地驱动器 {clean_letter}"));
                }
            }
        }

        let mut last_cmd = hidden_tokio_command("net");
        last_cmd.args(["use", &clean_letter, &http_url, persist_flag]);
        let out = tokio::time::timeout(Duration::from_secs(12), last_cmd.output())
            .await
            .map_err(|_| "挂载 Taildrive 网络盘超时（>12s），请确认本机已连接组网且 ACL 已授权 drive:access".to_string())?
            .map_err(|e| format!("调用 net use 失败：{e}"))?;

        if out.status.success() {
            Ok(format!("已成功将 Taildrive 挂载至本地驱动器 {clean_letter}"))
        } else {
            let err = format!(
                "{} {}",
                String::from_utf8_lossy(&out.stderr).trim(),
                String::from_utf8_lossy(&out.stdout).trim()
            );
            Err(format!(
                "挂载盘符 {clean_letter} 失败：{}\n请确认：1) 本机已连接组网；2) 云端 ACL 已在 nodeAttrs 授予 drive:access；3) WebClient 服务已启动。",
                err.trim()
            ))
        }
    }
}

pub async fn drive_unmount_letter(letter: String) -> Result<String, String> {
    let clean_letter = normalize_drive_letter(&letter)?;
    #[cfg(not(windows))]
    {
        Err(format!("当前平台不支持 Windows 盘符卸载（{clean_letter}）"))
    }
    #[cfg(windows)]
    {
        let mut cmd = hidden_tokio_command("net");
        cmd.args(["use", &clean_letter, "/delete", "/y"]);
        let out = tokio::time::timeout(Duration::from_secs(8), cmd.output())
            .await
            .map_err(|_| "卸载网络盘符超时".to_string())?
            .map_err(|e| format!("调用 net use /delete 失败：{e}"))?;
        if out.status.success() {
            Ok(format!("已卸载网络驱动器 {clean_letter}"))
        } else {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Err(format!("卸载 {clean_letter} 失败：{err}"))
        }
    }
}
