# TailCN ↔ 官方 Windows 客户端 · 功能对照

对照依据：公开 [Tailscale Docs](https://tailscale.com/docs) / [CLI](https://tailscale.com/docs/reference/tailscale-cli) 与本仓库实现。  
**不**对官方闭源 GUI 做反汇编 / 逆向（见文末）。

## 已对齐（本机日常）

| 官方能力 | TailCN |
|---|---|
| 浏览器登录 / 登出 | 账号页 · 托盘 |
| 连接 / 断开 | 总览 · 托盘 |
| 网络设备列表 | 设备页 · 托盘 |
| 出口节点选用 / LAN / Run exit node / 建议出口 | 出口页 · 托盘 |
| 允许外来连接 / DNS / 子网 | 网络 · 偏好 · 托盘 |
| 无人值守（Run Unattended） | 偏好 · 托盘 |
| Tailscale SSH 开关 | 偏好（含说明） |
| Taildrop 收发 | 文件传输页（无资源管理器右键集成） |
| Taildrive | 文件夹共享 |
| Serve / Funnel | 服务分享 |
| 多账号切换 + 昵称 | 账号切换 · 偏好 |
| 本机网页管理 | 诊断一键打开 |
| App connector 宣告 + appc-routes | 网络页 |
| 子网宣告 + IP 转发提示 | 网络向导 |
| MagicDNS 测试 | 网络页 |
| netcheck / DERP 延迟条 | 诊断 |
| bugreport / metrics | 诊断 |
| 强制重新验证 | 账号页 |
| Tailnet Lock 状态说明 | 诊断向导 |
| 密钥到期提醒 | 设备 · 通知 |
| 云端 API / ACL 图形编辑 | 云端管理 |

## 故意不做 / 做不到（开源内核或产品边界）

| 项 | 原因 |
|---|---|
| Locations / Mullvad | 商业附加，OSS 内核无 |
| 资源管理器「Send with Tailscale」壳扩展 | 需独立 Windows shell extension；可用应用内文件页代替 |
| 像素级复刻官方 UI | 闭源界面，且无必要；中文桌面另设计 |
| Aperture 等独立产品线 | 非组网客户端核心 |
| 用 RE 工具抄官方二进制 | 禁止（版权 / 许可）；功能从文档+CLI 实现 |

## 中价值（云端已有 API，UI 仍可再向导化）

Sharing 邀请向导、Logging/S3 配置向导、Device posture 表单、Services 审批向导、Webhooks 事件勾选、Auth key「CI/容器」模板、Windows 企业策略导出说明。

## 关于 craft-anything / rea

二者用于「研究软件并重建」或「二进制逆向」。  
对 **Tailscale 官方闭源客户端**：**不要用、也不会在本项目里用**。  
组网真相在开源的 `tailscale`/`tailscaled` 与公开 API；TailCN 只包装这些。
