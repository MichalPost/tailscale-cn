//! 零命令注入风险的一键节点直连与本地目录唤起器（RDP 远程桌面、Windows Terminal SSH、SMB 文件共享、Explorer 目录）。

#[cfg(not(windows))]
use crate::tailscale::cli::hidden_std_command;
use std::path::Path;
#[cfg(windows)]
use std::process::Command;

fn validate_network_host(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 253
        || trimmed.starts_with('-')
        || trimmed.contains(char::is_whitespace)
    {
        return Err("目标主机地址不能为空或包含非法空白符".into());
    }
    // 支持 IPv4、括号或裸 IPv6、MagicDNS 域名及可选 user@ 前缀（仅 SSH 使用）
    let clean = trimmed.trim_end_matches('.');
    let valid = clean
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']' | '_' | '@'));
    if !valid {
        return Err("目标地址包含不安全字符，已拦截启动".into());
    }
    Ok(clean.to_string())
}

pub fn quick_connect(kind: String, target: String) -> Result<String, String> {
    match kind.trim() {
        "rdp" => {
            let host = validate_network_host(&target)?;
            if host.contains('@') {
                return Err("RDP 目标地址不应包含用户名 @ 前缀".into());
            }
            let endpoint = if host.contains(':') && !host.starts_with('[') {
                format!("[{host}]")
            } else {
                host.clone()
            };
            #[cfg(windows)]
            {
                Command::new("mstsc.exe")
                    .arg(format!("/v:{endpoint}"))
                    .spawn()
                    .map_err(|e| format!("唤起 Windows 远程桌面 (mstsc.exe) 失败：{e}"))?;
                Ok(format!("已唤起远程桌面连接 {endpoint}"))
            }
            #[cfg(not(windows))]
            {
                Err(format!("当前平台未内置 mstsc.exe，请使用 RDP 客户端连接 {endpoint}"))
            }
        }
        "ssh" => {
            let ssh_target = validate_network_host(&target)?;
            #[cfg(windows)]
            {
                // 优先尝试现代 Windows Terminal (wt.exe)，回退至独立控制台 ssh.exe
                let title = format!("TailCN SSH · {ssh_target}");
                let wt_ok = Command::new("wt.exe")
                    .args([
                        "new-tab",
                        "--title",
                        &title,
                        "ssh.exe",
                        "-o",
                        "StrictHostKeyChecking=accept-new",
                        &ssh_target,
                    ])
                    .spawn()
                    .is_ok();
                if !wt_ok {
                    Command::new("cmd.exe")
                        .args([
                            "/c",
                            "start",
                            &title,
                            "ssh.exe",
                            "-o",
                            "StrictHostKeyChecking=accept-new",
                            &ssh_target,
                        ])
                        .spawn()
                        .map_err(|e| format!("启动 SSH 终端失败（请确认已安装 Windows OpenSSH 客户端）：{e}"))?;
                }
                Ok(format!("已在终端发起 SSH 会话：{ssh_target}"))
            }
            #[cfg(target_os = "macos")]
            {
                let _ = hidden_std_command("osascript")
                    .args([
                        "-e",
                        &format!("tell application \"Terminal\" to do script \"ssh {ssh_target}\""),
                    ])
                    .spawn()
                    .map_err(|e| format!("启动 macOS 终端失败：{e}"))?;
                Ok(format!("已在 Terminal 发起 SSH：{ssh_target}"))
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                Err(format!("请在终端运行：ssh {ssh_target}"))
            }
        }
        "smb" => {
            let host = validate_network_host(&target)?;
            if host.contains('@') {
                return Err("SMB 目标地址格式不合法".into());
            }
            #[cfg(windows)]
            {
                let unc_host = if host.contains(':') {
                    // Windows UNC IPv6 literal convention
                    format!(
                        "{}.ipv6-literal.net",
                        host.trim_matches(|c| c == '[' || c == ']').replace(':', "-")
                    )
                } else {
                    host.clone()
                };
                Command::new("explorer.exe")
                    .arg(format!(r"\\{unc_host}"))
                    .spawn()
                    .map_err(|e| format!("打开 Windows 资源管理器 SMB 共享失败：{e}"))?;
                Ok(format!(r"已在资源管理器打开 \\{unc_host}"))
            }
            #[cfg(not(windows))]
            {
                tauri_plugin_opener::open_url(format!("smb://{host}"), None::<&str>)
                    .map_err(|e| format!("打开 smb://{host} 失败：{e}"))?;
                Ok(format!("已打开 smb://{host}"))
            }
        }
        "explorer" | "folder" => {
            let clean = target.trim();
            if clean.is_empty() || clean.starts_with('-') || clean.contains('\0') {
                return Err("目录路径不合法".into());
            }
            let p = Path::new(clean);
            if !p.exists() {
                return Err(format!("路径不存在：{clean}"));
            }
            #[cfg(windows)]
            {
                Command::new("explorer.exe")
                    .arg(p)
                    .spawn()
                    .map_err(|e| format!("打开资源管理器失败：{e}"))?;
                Ok(format!("已打开目录：{clean}"))
            }
            #[cfg(target_os = "macos")]
            {
                hidden_std_command("open")
                    .arg(p)
                    .spawn()
                    .map_err(|e| format!("打开 Finder 失败：{e}"))?;
                Ok(format!("已打开目录：{clean}"))
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                hidden_std_command("xdg-open")
                    .arg(p)
                    .spawn()
                    .map_err(|e| format!("打开文件管理器失败：{e}"))?;
                Ok(format!("已打开目录：{clean}"))
            }
        }
        other => Err(format!("不支持的快捷直连方式：{other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_shell_metacharacters_in_quick_connect() {
        assert!(validate_network_host("100.64.0.8").is_ok());
        assert!(validate_network_host("root@nas.tail123.ts.net").is_ok());
        assert!(validate_network_host("100.64.0.1 & calc.exe").is_err());
        assert!(validate_network_host("-oProxyCommand=evil").is_err());
    }
}
