//! Tailscale `/localapi/v0/watch-ipn-bus?mask=1` 增量分片流式监听器，用于实时捕获 `BrowseToURL`。

use crate::tailscale::localapi::{
    build_http_request, connect_localapi, try_parse_headers, MAX_LOCALAPI_BYTES,
};
use serde_json::Value;
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IpnAuthEvent {
    AuthUrl(String),
    AlreadyRunning,
    ControlError(String),
    Timeout,
}

struct ChunkStreamDecoder {
    raw: Vec<u8>,
    done: bool,
}

impl ChunkStreamDecoder {
    fn new(initial: &[u8]) -> Self {
        Self {
            raw: initial.to_vec(),
            done: false,
        }
    }

    fn push(&mut self, bytes: &[u8]) {
        if !self.done {
            self.raw.extend_from_slice(bytes);
        }
    }

    fn drain_decoded(&mut self) -> Result<Vec<u8>, String> {
        let mut out = Vec::new();
        while !self.done {
            let Some(pos) = self.raw.windows(2).position(|w| w == b"\r\n") else {
                break;
            };
            let size_line = std::str::from_utf8(&self.raw[..pos]).map_err(|e| e.to_string())?;
            let hex = size_line.split(';').next().unwrap_or("").trim();
            let chunk_len = usize::from_str_radix(hex, 16)
                .map_err(|_| format!("LocalAPI chunk 长度无效: {hex}"))?;
            let payload_start = pos + 2;
            if chunk_len == 0 {
                self.done = true;
                self.raw.clear();
                break;
            }
            let Some(frame_end) = payload_start
                .checked_add(chunk_len)
                .and_then(|v| v.checked_add(2))
            else {
                return Err("LocalAPI chunk 长度整数溢出".into());
            };
            if self.raw.len() < frame_end {
                break;
            }
            let payload_end = payload_start + chunk_len;
            if &self.raw[payload_end..frame_end] != b"\r\n" {
                return Err("LocalAPI chunk 帧缺少尾部 CRLF".into());
            }
            out.extend_from_slice(&self.raw[payload_start..payload_end]);
            self.raw.drain(..frame_end);
        }
        Ok(out)
    }
}

/// 解析 `/localapi/v0/watch-ipn-bus` 推送的单行 JSON 通知。
pub fn parse_ipn_notify_line(
    line: &str,
    allow_running_done: bool,
    ignore_url: Option<&str>,
) -> Option<IpnAuthEvent> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }
    let v: Value = serde_json::from_str(trimmed).ok()?;
    if let Some(url) = v.get("BrowseToURL").and_then(Value::as_str).map(str::trim) {
        if (url.starts_with("http://") || url.starts_with("https://"))
            && ignore_url != Some(url)
        {
            return Some(IpnAuthEvent::AuthUrl(url.to_string()));
        }
    }
    if let Some(err) = v.get("ErrMessage").and_then(Value::as_str).map(str::trim) {
        if !err.is_empty() {
            return Some(IpnAuthEvent::ControlError(err.to_string()));
        }
    }
    if allow_running_done && v.get("State").and_then(Value::as_u64) == Some(6) {
        return Some(IpnAuthEvent::AlreadyRunning);
    }
    None
}

async fn watch_ipn_bus_stream<S: AsyncRead + AsyncWrite + Unpin>(
    stream: &mut S,
    allow_running_done: bool,
    ignore_url: Option<&str>,
) -> Result<IpnAuthEvent, String> {
    let req = build_http_request("GET", "/localapi/v0/watch-ipn-bus?mask=1", None);
    stream.write_all(&req).await.map_err(|e| e.to_string())?;
    let _ = stream.flush().await;

    let mut hdr_buf = Vec::with_capacity(4096);
    let mut scratch = [0u8; 4096];
    let head = loop {
        let n = stream.read(&mut scratch).await.map_err(|e| e.to_string())?;
        if n == 0 {
            return Err("IPN 事件流在返回响应头前已关闭".into());
        }
        hdr_buf.extend_from_slice(&scratch[..n]);
        if hdr_buf.len() > 64 * 1024 {
            return Err("IPN 事件流响应头异常过大".into());
        }
        if let Some(h) = try_parse_headers(&hdr_buf)? {
            break h;
        }
    };
    if !(200..300).contains(&head.status) {
        let tail = String::from_utf8_lossy(&hdr_buf[head.body_offset..]);
        return Err(format!("LocalAPI watch-ipn-bus {}: {}", head.status, tail.trim()));
    }

    let mut decoder = ChunkStreamDecoder::new(&hdr_buf[head.body_offset..]);
    let mut line_buf = Vec::with_capacity(4096);
    if head.is_chunked {
        line_buf.extend_from_slice(&decoder.drain_decoded()?);
    } else {
        line_buf.extend_from_slice(&hdr_buf[head.body_offset..]);
    }

    loop {
        while let Some(nl) = line_buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = line_buf.drain(..=nl).collect();
            let line = String::from_utf8_lossy(&line_bytes);
            if let Some(ev) = parse_ipn_notify_line(&line, allow_running_done, ignore_url) {
                return Ok(ev);
            }
        }
        if head.is_chunked && decoder.done {
            break;
        }
        let n = stream.read(&mut scratch).await.map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        if head.is_chunked {
            decoder.push(&scratch[..n]);
            line_buf.extend_from_slice(&decoder.drain_decoded()?);
        } else {
            line_buf.extend_from_slice(&scratch[..n]);
        }
        if line_buf.len() > MAX_LOCALAPI_BYTES {
            return Err("IPN 事件流单行超过安全上限".into());
        }
    }
    if !line_buf.is_empty() {
        let line = String::from_utf8_lossy(&line_buf);
        if let Some(ev) = parse_ipn_notify_line(&line, allow_running_done, ignore_url) {
            return Ok(ev);
        }
    }
    Ok(IpnAuthEvent::Timeout)
}

/// 订阅 `/localapi/v0/watch-ipn-bus?mask=1` 实时等待控制面下发 `BrowseToURL` 或错误。
pub async fn watch_ipn_bus_for_auth(
    timeout: Duration,
    allow_running_done: bool,
    ignore_url: Option<String>,
) -> Result<IpnAuthEvent, String> {
    let mut stream = connect_localapi().await?;
    match tokio::time::timeout(
        timeout,
        watch_ipn_bus_stream(&mut stream, allow_running_done, ignore_url.as_deref()),
    )
    .await
    {
        Ok(res) => res,
        Err(_) => Ok(IpnAuthEvent::Timeout),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_incremental_chunk_fragments() {
        let mut dec = ChunkStreamDecoder::new(b"5\r\nhello");
        assert!(dec.drain_decoded().unwrap().is_empty());
        dec.push(b"\r\n6\r\n world\r\n0\r\n\r\n");
        assert_eq!(dec.drain_decoded().unwrap(), b"hello world");
        assert!(dec.done);
    }

    #[test]
    fn parses_ipn_notify_lines() {
        let url_line = r#"{"Version":"1.106","State":2,"BrowseToURL":"https://login.tailscale.com/a/xyz"}"#;
        assert_eq!(
            parse_ipn_notify_line(url_line, true, None),
            Some(IpnAuthEvent::AuthUrl("https://login.tailscale.com/a/xyz".into()))
        );
        assert_eq!(
            parse_ipn_notify_line(url_line, false, Some("https://login.tailscale.com/a/xyz")),
            None
        );
        assert_eq!(
            parse_ipn_notify_line(r#"{"ErrMessage":"register timeout"}"#, true, None),
            Some(IpnAuthEvent::ControlError("register timeout".into()))
        );
        assert_eq!(
            parse_ipn_notify_line(r#"{"State":6}"#, true, None),
            Some(IpnAuthEvent::AlreadyRunning)
        );
        assert_eq!(parse_ipn_notify_line(r#"{"State":6}"#, false, None), None);
    }
}
