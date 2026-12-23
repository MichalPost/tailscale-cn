//! Tailscale 云端控制面 API v2 模块：
//! 全局 HTTP 连接池复用、多槽防串号 OAuth 令牌缓存、SSRF 防护与全路径段 URL 编码。

pub mod catalog;
pub mod client;
pub mod endpoints;
pub mod models;

pub use catalog::api_catalog;
pub use client::clear_oauth_cache;
pub use endpoints::*;
pub use models::*;
