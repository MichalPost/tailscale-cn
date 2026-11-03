# TailCN · Tailscale 中文客户端

React 19 + Tauri 2 + Vite 8 + Tailwind CSS 4 + shadcn/ui 的 Windows/桌面壳。

网络内核仍使用官方 `tailscaled`；本仓库只做中文 GUI（通过 CLI / 后续 LocalAPI）。

## 技术栈

| 层 | 版本取向 |
|----|----------|
| React / Vite | 19 / 8 |
| Tauri | 2.x |
| Tailwind | 4.x |
| shadcn | radix-nova |

## 开发

前置：安装 [Rust](https://rustup.rs)、[Bun](https://bun.sh)、官方 [Tailscale](https://tailscale.com/download)。

```bash
cd tailscale-cn
bun install
bun run dev          # 仅前端（浏览器预览 UI）
bun run tauri dev    # 桌面窗口（需本机 Tauri 依赖）
```

Windows 打包（本机）：

```bash
bun run tauri build
```

产物在 `src-tauri/target/release/bundle/`。

### GitHub Actions 打包

推到 `main` 或在 Actions 里手动跑 **构建并发布 Windows**：

1. 自动生成版本号 / tag（如 `v2026.1103.12`）并创建 Draft Release  
2. 在 `windows-latest` 注入版本、构建 NSIS `.exe` / MSI，上传到同一 Release  
3. 构建成功后自动发布（`--latest`）

产物也可在该次 Run 的 Artifacts 里下载。可选 Secrets：`TAURI_SIGNING_PRIVATE_KEY`、`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`（未配置则不签名）。

## 功能（MVP）

- 总览：连接开关、本机 IP、DERP、版本
- 设备：在线状态、直连 / DERP / Peer Relay 标识、Ping
- 设置：accept-routes / LAN / SSH 等常用 `tailscale set`

## 路线图

1. Windows Named Pipe LocalAPI（替代 CLI）
2. 登录流 / 出口节点选择 / Taildrop
3. 系统托盘与开机自启
4. 嵌套 Admin 管理面（或对接 tieba-sign Tailscale 面板）

## 说明

- 官方 Windows GUI 闭源，本项目是合法的开源替代壳，不反编译官方客户端。
- 请先安装官方 Tailscale；可在系统启动项中禁用官方托盘，改用 TailCN。
