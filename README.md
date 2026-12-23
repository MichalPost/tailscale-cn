# TailCN · Tailscale 一体化中文桌面控制台

面向 Windows 桌面深度优化的开源中文 Tailscale 客户端。安装包已**内嵌上游开源组网内核**（`tailscaled.exe` + `tailscale.exe` v1.106.7，含后量子混合密钥交换 PQC 与 TPM 节点密钥保护增强）与 **WHQL 签名 Wintun 0.14.1 虚拟网卡驱动**，安装过程自动完成系统服务注册、开机自启与 Windows Defender 防火墙 UDP 41641 直连打洞放行，真正实现一键安装、开箱即用。

## 开发与本地构建

前置环境：Rust stable、Bun、Go 1.27+（仅首次或升级内核版本编译 Windows 二进制时需要）。

```bash
cd tailscale-cn
bun install
bun run dev          # 仅启动前端热更新预览
bun run tauri dev    # 启动完整 Tauri v2 桌面窗口
```

构建完整内嵌内核的 Windows 安装包：

```bash
./scripts/prepare-windows-kernel.sh   # 自动拉取/校验 Wintun SHA256 并注入 mkversion 编译 v1.106.7 内核
bun run tauri build                   # 产出 NSIS / MSI 一体化安装包
```

## 核心特性与架构亮点

- **开箱即用内嵌内核 + Named Pipe LocalAPI 高速直连**：
  - 安装包内置 `tailscaled.exe`、`tailscale.exe`、`wintun.dll` 与 `LICENSE-TAILSCALE.txt`（BSD-3-Clause），NSIS 钩子自动执行停旧服、注册 `LocalSystem` 服务、配置 UDP `41641` 入站规则及完整卸载清理。
  - Rust 后端优先通过 Windows Named Pipe（`\\.\pipe\ProtectedPrefix\Administrators\Tailscale\tailscaled`）或 Unix Domain Socket 直连 `/localapi/v0/*`，毫秒级（`<2ms`）零子进程读取状态、偏好与 Taildrive 共享，失败时无缝降级至全异步带超时保护的 `CREATE_NO_WINDOW` CLI 通道。
- **Linear 级石板青绿（Slate-Teal）桌面控制台设计系统**：
  - 纯色分层表面、WCAG AA 语义对比度令牌、等宽数字对齐（`tabular-nums`）、4 组精简侧栏导航与悬停按需预取（Hover Prefetch）。
  - 顶栏结论条实时汇总 `在线设备 · DERP 中继 · 出口节点 · 本机状态`，支持点击一键下钻到对应设备筛选视图。
- **全功能本机与云端治理闭环**：
  - **核心组网**：总览、网络设备（单节点独立 Ping 测速、分页加速）、出口节点（智能推荐 + 本机 IP 转发联动检测）、网络与 DNS（脏状态保护 + IPv4/IPv6 CIDR 严格校验）。
  - **传输与服务**：文件快传（Taildrop，突破原生 CLI 限制支持**文件夹自动打包 `.zip` 发送**、默认下载目录预填与前台自动收件）、共享网盘（Taildrive WebDAV 双通道管理与共享名实时校验）、服务暴露（Serve / Funnel 完整支持 HTTPS/HTTP/TCP、自定义监听端口、`--set-path` 与单条规则精确停用）。
  - **身份与云端工作台**：支持官方控制面与 **Headscale 自建控制服务器（`--login-server`）**、多账号档案秒切；内置两级分组云端管理工作台，覆盖设备准入与路由一键批复、Split DNS 防误清空保护、图形化 + HuJSON 双模零信任策略编排（ETag 并发锁）、授权密钥、成员邀请、Webhooks 与全量 68 个官方 Control API v2 调试器。
  - **低功耗驻留**：后台静默轮询与 UI 交互锁彻底解耦（永不闪灰锁死按钮），窗口最小化至托盘后自动暂停前端高频轮询，全局唤醒快捷键默认为可开关的 `Alt+Shift+T`（避让浏览器恢复标签页热键）。

## 合规与边界说明

- TailCN 为独立第三方开源中文桌面客户端，并非 Tailscale Inc. 官方出品。
- 内嵌开源内核遵循上游 `tailscale/tailscale` 的 **BSD-3-Clause** 许可证；商业闭源增值模块（如 Mullvad VPN 商业出口）不包含在开源内核中。
- Windows 平台下上游内核仅支持作为 Tailscale SSH 客户端（不支持内置 SSH 服务端）；如需远程终端连入 Windows，请启用系统内置 OpenSSH Server 并通过组网 IP 访问。
