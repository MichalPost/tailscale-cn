# TailCN · Tailscale 中文客户端

Windows 中文桌面客户端。安装包内嵌开源组网服务（`tailscale` / `tailscaled` + Wintun），装好即可登录使用，不必再装官方客户端。

## 开发

前置：Rust、Bun。Windows 打包还会在 CI 里用 Go 编译开源内核。

```bash
cd tailscale-cn
bun install
bun run dev          # 仅前端
bun run tauri dev    # 桌面窗口
```

本机打 Windows 包前先准备内核：

```bash
# 在 Windows + Go 环境
./scripts/prepare-windows-kernel.sh
bun run tauri build
```

产物在 `src-tauri/target/release/bundle/`。

### GitHub Actions

推到 `main` 或手动跑 **构建并发布 Windows**：

1. 生成版本 / Draft Release  
2. 编译开源内核并打进 NSIS / MSI  
3. 安装时注册 Windows 服务；成功后自动发布  

可选 Secrets：`TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。

## 功能

基于 [Tauri](https://beta.tauri.app/start/) 桌面能力，前端为 [React](https://react.dev/) 19 + [Vite](https://vite.dev/) + [Tailwind CSS](https://tailwindcss.com/docs/installation/using-vite) v4：

- 系统托盘、单实例、开机自启、窗口位置记忆
- 桌面通知、全局快捷键（Ctrl+Shift+T）、文件对话框
- 本地设置存储、检查更新（需签名后生效）
- 内嵌开源组网服务；总览 / 设备 / 出口 / 网络 / 偏好
- 登录登出、文件传输、服务分享、诊断与中继
- 浅色 / 深色主题；页面懒加载、过渡导航与乐观连接开关
- 云端管理（[Tailscale API](https://tailscale.com/api)）：支持 API 访问令牌或 [OAuth / 信任凭证](https://tailscale.com/docs/features/oauth-clients)；设备/DNS/Split DNS/ACL 校验预览/用户角色与审批/邀请/密钥/组网设置/Webhooks/日志/Services/联系人/姿态集成/OAuth Apps；「全部 API」控制台覆盖 OpenAPI 全路径

## 说明

- 官方 Windows **界面**闭源；组网服务本身开源，本安装包直接集成。
- 若本机已装官方客户端，会复用已有服务，不会重复安装。
- 首次安装需管理员权限以注册系统服务。
