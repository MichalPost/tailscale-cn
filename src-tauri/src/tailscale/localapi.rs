//! Tailscale LocalAPI 直连通道：
//! - Windows: `\\.\pipe\ProtectedPrefix\Administrators\Tailscale\tailscaled`
//! - Unix (Linux/macOS): `/var/run/tailscale/tailscaled.sock`
//! 采用 O(N) 尾帧快速检测的 Chunk 读取器，并在 `get_json` 直接使用 `serde_json::from_slice` 消除 UTF-8 String 二次拷贝。

use serde_json::Value;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

#[cfg(windows)]
const WIN_PIPE_PATH: &str = r"\\.\pipe\ProtectedPrefix\Administrators\Tailscale\tailscaled";

#[cfg(unix)]
const UNIX_SOCK_PATHS: &[&str] = &[
    "/var/run/tailscale/tailscaled.sock",
    "/run/tailscale/tailscaled.sock",
];

const MAX_LOCALAPI_BYTES: usize = 8 * 1024 * 1024;
static LAST_FAST_OK: AtomicBool = AtomicBool::new(false);

pub fn is_fast_path_active() -> bool {
    LAST_FAST_OK.load(Ordering::Relaxed)
}

#[allow(dead_code)]
#[derive(Debug)]
pub struct LocalHttpResponse {
    pub status: u16,
    pub body: String,
}

#[derive(Debug)]
struct LocalHttpBytesResponse {
    status: u16,
    body: Vec<u8>,
}

fn build_http_request(method: &str, path: &str, body: Option<&str>) -> Vec<u8> {
    let clean_path = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/localapi/v0/{path}")
    };
    let mut req = format!(
        "{method} {clean_path} HTTP/1.1\r\n\
         Host: local-tailscaled.sock\r\n\
         Sec-Tailscale: localapi\r\n\
         Accept: application/json\r\n\
         Connection: close\r\n"
    );
    if let Some(payload) = body.filter(|s| !s.is_empty()) {
        req.push_str(&format!(
            "Content-Type: application/json\r\nContent-Length: {}\r\n\r\n",
            payload.len()
        ));
        let mut bytes = req.into_bytes();
        bytes.extend_from_slice(payload.as_bytes());
        bytes
    } else {
        req.push_str("\r\n");
        req.into_bytes()
    }
}

/// 快速检查缓冲区是否已可能包含 chunked 结束符 `0\r\n\r\n`，避免每个 8KB 分片从头 O(N^2) 重扫描。
fn may_have_chunked_terminator(data: &[u8]) -> bool {
    data.ends_with(b"0\r\n\r\n") || data.windows(5).rev().take(64).any(|w| w == b"0\r\n\r\n")
}

fn try_decode_chunked_complete(mut data: &[u8]) -> Result<Option<Vec<u8>>, String> {
    let mut out = Vec::with_capacity(data.len());
    loop {
        let Some(pos) = data.windows(2).position(|w| w == b"\r\n") else {
            return Ok(None);
        };
        let size_line = std::str::from_utf8(&data[..pos]).map_err(|e| e.to_string())?;
        let hex = size_line.split(';').next().unwrap_or("").trim();
        let chunk_len = usize::from_str_radix(hex, 16)
            .map_err(|_| format!("LocalAPI chunk 长度无效: {hex}"))?;
        data = &data[pos + 2..];
        if chunk_len == 0 {
            if data.len() < 2 {
                return Ok(None);
            }
            return Ok(Some(out));
        }
        let Some(end_with_crlf) = chunk_len.checked_add(2) else {
            return Err("LocalAPI chunk 长度整数溢出".into());
        };
        if data.len() < end_with_crlf {
            return Ok(None);
        }
        if &data[chunk_len..end_with_crlf] != b"\r\n" {
            return Err("LocalAPI chunk 帧缺少尾部 CRLF".into());
        }
        out.extend_from_slice(&data[..chunk_len]);
        data = &data[end_with_crlf..];
    }
}

struct ParsedHead {
    status: u16,
    body_offset: usize,
    is_chunked: bool,
    content_len: Option<usize>,
}

fn is_bodyless_status(method: &str, status: u16) -> bool {
    method.eq_ignore_ascii_case("HEAD")
        || status == 204
        || status == 304
        || (100..200).contains(&status)
}

fn try_parse_headers(raw: &[u8]) -> Result<Option<ParsedHead>, String> {
    let Some(hdr_end) = raw.windows(4).position(|w| w == b"\r\n\r\n") else {
        return Ok(None);
    };
    let head_str = String::from_utf8_lossy(&raw[..hdr_end]);
    let mut lines = head_str.lines();
    let status_line = lines.next().ok_or_else(|| "缺少状态行".to_string())?;
    let status = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or_else(|| format!("无法解析状态码: {status_line}"))?;

    let mut is_chunked = false;
    let mut content_len: Option<usize> = None;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.eq_ignore_ascii_case("transfer-encoding")
                && v.to_ascii_lowercase().contains("chunked")
            {
                is_chunked = true;
            } else if k.eq_ignore_ascii_case("content-length") {
                content_len = v.trim().parse::<usize>().ok();
            }
        }
    }

    Ok(Some(ParsedHead {
        status,
        body_offset: hdr_end + 4,
        is_chunked,
        content_len,
    }))
}

fn read_http_stream_bytes<R: Read>(
    method: &str,
    reader: &mut R,
) -> Result<LocalHttpBytesResponse, String> {
    let mut buf = Vec::with_capacity(32 * 1024);
    let mut scratch = [0u8; 16384];
    let mut parsed_head: Option<ParsedHead> = None;

    loop {
        if let Some(ref head) = parsed_head {
            if is_bodyless_status(method, head.status) {
                return Ok(LocalHttpBytesResponse {
                    status: head.status,
                    body: Vec::new(),
                });
            }
            let body_slice = &buf[head.body_offset..];
            if head.is_chunked {
                if may_have_chunked_terminator(body_slice) {
                    if let Some(decoded) = try_decode_chunked_complete(body_slice)? {
                        return Ok(LocalHttpBytesResponse {
                            status: head.status,
                            body: decoded,
                        });
                    }
                }
            } else if let Some(expected) = head.content_len {
                if body_slice.len() >= expected {
                    return Ok(LocalHttpBytesResponse {
                        status: head.status,
                        body: body_slice[..expected].to_vec(),
                    });
                }
            }
        }

        let n = reader.read(&mut scratch).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&scratch[..n]);
        if buf.len() > MAX_LOCALAPI_BYTES {
            return Err("LocalAPI 响应报文超过 8MB 安全上限".into());
        }
        if parsed_head.is_none() {
            parsed_head = try_parse_headers(&buf)?;
        }
    }

    let head = match parsed_head {
        Some(h) => h,
        None => try_parse_headers(&buf)?
            .ok_or_else(|| "LocalAPI HTTP 响应头不完整".to_string())?,
    };
    if is_bodyless_status(method, head.status) {
        return Ok(LocalHttpBytesResponse {
            status: head.status,
            body: Vec::new(),
        });
    }
    let body_slice = &buf[head.body_offset..];
    let decoded = if head.is_chunked {
        try_decode_chunked_complete(body_slice)?
            .ok_or_else(|| "LocalAPI chunk 数据截断".to_string())?
    } else if let Some(expected) = head.content_len {
        body_slice[..expected.min(body_slice.len())].to_vec()
    } else {
        body_slice.to_vec()
    };

    Ok(LocalHttpBytesResponse {
        status: head.status,
        body: decoded,
    })
}

fn exchange_blocking_bytes(
    method: &str,
    path: &str,
    body: Option<&str>,
) -> Result<LocalHttpBytesResponse, String> {
    let req_bytes = build_http_request(method, path, body);

    #[cfg(windows)]
    {
        let mut last_err = String::from("无法打开 Tailscale 命名管道");
        let mut pipe_opt = None;
        for _ in 0..6 {
            use std::os::windows::fs::OpenOptionsExt;
            const SECURITY_SQOS_PRESENT: u32 = 0x0010_0000;
            const SECURITY_IDENTIFICATION: u32 = 0x0001_0000;
            match std::fs::OpenOptions::new()
                .read(true)
                .write(true)
                .security_qos_flags(SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION)
                .open(WIN_PIPE_PATH)
            {
                Ok(f) => {
                    pipe_opt = Some(f);
                    break;
                }
                Err(e) => {
                    last_err = e.to_string();
                    if e.raw_os_error() == Some(231) {
                        std::thread::sleep(Duration::from_millis(20));
                        continue;
                    }
                    break;
                }
            }
        }
        let mut pipe = pipe_opt.ok_or(last_err)?;
        pipe.write_all(&req_bytes).map_err(|e| e.to_string())?;
        let _ = pipe.flush();
        return read_http_stream_bytes(method, &mut pipe);
    }

    #[cfg(unix)]
    {
        use std::os::unix::net::UnixStream;
        let sock_path = UNIX_SOCK_PATHS
            .iter()
            .find(|p| std::path::Path::new(p).exists())
            .ok_or_else(|| "未找到 tailscaled.sock".to_string())?;
        let mut stream = UnixStream::connect(sock_path).map_err(|e| e.to_string())?;
        let _ = stream.set_read_timeout(Some(Duration::from_millis(1500)));
        let _ = stream.set_write_timeout(Some(Duration::from_millis(1500)));
        stream.write_all(&req_bytes).map_err(|e| e.to_string())?;
        let _ = stream.flush();
        return read_http_stream_bytes(method, &mut stream);
    }

    #[cfg(not(any(windows, unix)))]
    {
        Err("当前平台不支持 LocalAPI 套接字直连".into())
    }
}

async fn request_bytes(
    method: &str,
    path: &str,
    body: Option<String>,
) -> Result<LocalHttpBytesResponse, String> {
    let m = method.to_string();
    let p = path.to_string();
    let fut =
        tokio::task::spawn_blocking(move || exchange_blocking_bytes(&m, &p, body.as_deref()));
    match tokio::time::timeout(Duration::from_millis(1800), fut).await {
        Ok(Ok(Ok(resp))) => {
            LAST_FAST_OK.store(true, Ordering::Relaxed);
            if !(200..300).contains(&resp.status) {
                let msg = String::from_utf8_lossy(&resp.body);
                return Err(format!("LocalAPI {}: {}", resp.status, msg.trim()));
            }
            Ok(resp)
        }
        Ok(Ok(Err(e))) => {
            LAST_FAST_OK.store(false, Ordering::Relaxed);
            Err(e)
        }
        Ok(Err(e)) => {
            LAST_FAST_OK.store(false, Ordering::Relaxed);
            Err(e.to_string())
        }
        Err(_) => {
            LAST_FAST_OK.store(false, Ordering::Relaxed);
            Err("LocalAPI 响应超时".into())
        }
    }
}

pub async fn request(
    method: &str,
    path: &str,
    body: Option<String>,
) -> Result<LocalHttpResponse, String> {
    let resp = request_bytes(method, path, body).await?;
    Ok(LocalHttpResponse {
        status: resp.status,
        body: String::from_utf8_lossy(&resp.body).into_owned(),
    })
}

pub async fn get_json(path: &str) -> Result<Value, String> {
    let resp = request_bytes("GET", path, None).await?;
    serde_json::from_slice(&resp.body).map_err(|e| format!("LocalAPI JSON 解析失败: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn parses_chunked_stream_immediately_at_zero_terminator() {
        let raw = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n7\r\n{\"ok\":1\r\n1\r\n}\r\n0\r\n\r\nTRAILING_KEEPALIVE";
        let mut cur = Cursor::new(&raw[..]);
        let resp = read_http_stream_bytes("GET", &mut cur).ok();
        assert_eq!(resp.as_ref().map(|r| r.status), Some(200));
        assert_eq!(resp.as_ref().map(|r| r.body.as_slice()), Some(&b"{\"ok\":1}"[..]));
    }

    #[test]
    fn returns_immediately_for_204_no_content() {
        let raw = b"HTTP/1.1 204 No Content\r\nDate: Mon\r\n\r\n";
        let mut cur = Cursor::new(&raw[..]);
        let resp = read_http_stream_bytes("DELETE", &mut cur).ok();
        assert_eq!(resp.as_ref().map(|r| r.status), Some(204));
        assert_eq!(resp.as_ref().map(|r| r.body.len()), Some(0));
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn live_windows_localapi_smoke_if_pipe_exists() {
        if !std::path::Path::new(WIN_PIPE_PATH).exists() {
            return;
        }
        let raw = get_json("/localapi/v0/status")
            .await
            .expect("LocalAPI /localapi/v0/status should succeed without 401");
        assert!(raw.get("BackendState").is_some(), "missing BackendState");
        let st = crate::tailscale::status::get_status()
            .await
            .expect("get_status should succeed via LocalAPI");
        assert_eq!(st.source, "localapi");
        if st.backend_state == "NoState" && !st.prefs.logged_out {
            let prof = get_json("/localapi/v0/profiles/current").await.ok();
            let has_prof_user = prof
                .as_ref()
                .and_then(|p| p.pointer("/UserProfile/LoginName"))
                .and_then(Value::as_str)
                .map(|s| !s.is_empty())
                .unwrap_or(false);
            if has_prof_user {
                assert!(
                    !st.account.login_name.is_empty(),
                    "account.login_name should hydrate when NoState and logged in"
                );
            }
        }
    }
}
