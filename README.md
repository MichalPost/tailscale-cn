# TailCN · Tailscale 中文客户端

Windows 中文桌面客户端。安装包内嵌开源组网服务（`tailscale` / `tailscaled` + Wintun），装好即可登录使用，不必再装官方客户端。

## 开发

前置：Rust、Bun。

```bash
cd tailscale-cn
bun install
bun run dev          # 仅前端
bun run tauri dev    # 桌面窗口
```

本机打 Windows 包前先准备内核（优先复用已有文件 / Release，版本未变不编译）：

```bash
# Windows；仅首次或升级 TAILSCALE_VERSION 时需要 Go
./scripts/prepare-windows-kernel.sh
bun run tauri build
```

产物在 `src-tauri/target/release/bundle/`。

### GitHub Actions

推到 `main` 或手动跑 **构建并发布 Windows**：

1. 生成版本 / Draft Release  
2. 按 `TAILSCALE_VERSION` 复用或下载开源内核；**仅官方版本变更时**才用 Go 编译，并发布到 `oss-kernel-v*` 供后续构建  
3. 打进 NSIS / MSI；安装时注册 Windows 服务；成功后自动发布  

升级内嵌内核：改 workflow / 脚本里的 `TAILSCALE_VERSION`（及必要时 `WINTUN_VERSION`）即可。

自动更新签名 Secrets：`TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`（可为空）。  
CI 会生成安装包与 updater 签名产物；公钥在 `tauri.conf.json` → `plugins.updater.pubkey`。

## 功能

基于 [Tauri](https://beta.tauri.app/start/) 桌面能力，前端为 [React](https://react.dev/) 19 + [Vite](https://vite.dev/) + [Tailwind CSS](https://tailwindcss.com/docs/installation/using-vite) v4：

- 系统托盘、单实例、开机自启、窗口位置记忆
- 桌面通知、全局快捷键（Ctrl+Shift+T）、文件对话框
- 本地设置存储、检查更新（需签名后生效）
- 内嵌开源组网服务；托盘可操控：网络设备、出口节点（含本机出口 / 局域网访问 / 自动选择）、偏好
- 桌面页：总览 / 设备（标签·密钥到期·路径详情）/ 出口 / 网络（子网向导·IP 转发·MagicDNS 测试·连接器）/ 偏好（SSH 说明·两类更新）/ 文件 / Taildrive / 服务分享 / 诊断（DERP 延迟条·Lock 向导·网页管理）/ 账号切换
- 本机登录与官方相同：系统浏览器打开网页完成身份验证
- 浅色 / 深色主题；页面懒加载、过渡导航与乐观连接开关
- 云端管理（[Tailscale API](https://tailscale.com/api)）：支持 API 访问令牌或 [OAuth / 信任凭证](https://tailscale.com/docs/features/oauth-clients)；设备/DNS/Split DNS；**访问策略中文图形编辑**（授权 / 用户组 / 标签 / 主机别名 / SSH + 源码 / 校验预览）；用户角色与审批/邀请/密钥/组网设置/Webhooks/日志/Services/联系人/姿态集成/OAuth Apps；「全部 API」控制台覆盖 OpenAPI 全路径

## 说明

- 官方 Windows **界面**闭源；组网服务本身开源，本安装包直接集成。功能对照见 [`docs/FEATURE_PARITY.md`](docs/FEATURE_PARITY.md)。
- 官方托盘里的 **Locations / Mullvad VPN** 是商业附加能力，开源内核不含，故本客户端也不提供。
- 截图里「No exit node available」表示网内还没有已开放出口的设备；在「出口节点」页对本机开启「分享为本机出口」并在管理后台允许后即可出现。
- 与官方共用 Windows 服务名 `Tailscale`。安装/「启动组网服务」会把服务指到 TailCN 内嵌内核；关掉官方窗口后若断连，在总览点「启动组网服务」即可，不必再开官方客户端。
- 首次安装需管理员权限以注册系统服务。
- **不要**用逆向工具拆官方客户端二进制；缺口一律按文档与开源 CLI 补。
