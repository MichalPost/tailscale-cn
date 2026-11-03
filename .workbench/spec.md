---
purpose: 在 Windows/桌面用全中文控制本机 Tailscale——看清直连还是中继、开关网络、选出口、改偏好，而不必啃官方英文托盘。
surface: desktop
register: product
structure:
  primary: console
  secondary: monitor
subject: 本机 Tailscale 节点（及其 peer 连接）
roles:
  - name: 设备主人
    opens_daily: true
    does: 打开看连接是否健康、切出口节点、Ping 一台设备、改 DNS/路由/SSH 开关
moment: 连不上内网时 · 换网络后 · 上班坐下第一件事 · 怀疑走了 DERP 时
dials:
  CADENCE: 7
  INPUT: 2
  DEPTH: 8
  SOUL: 6
  SPECTACLE: 2
  DENSITY: 8
hook:
  line: "{n} 台在线 · {derp} 条走 DERP · 出口 {exit} · 本机 {state}"
  clauses:
    - text: N 台在线
      field: peers.online_count + self
      writer: system
      when: tailscaled status 刷新
    - text: M 条走 DERP
      field: peers where path_kind=derp && active
      writer: system
      when: status（CurAddr 空且 Active）
    - text: 出口 X
      field: prefs.ExitNodeID / IP
      writer: user|system
      when: set --exit-node=
    - text: 本机 Running/Stopped
      field: BackendState
      writer: system
cold_start:
  day_1: 还没读到状态——请先安装官方 Tailscale，然后点「刷新」。装好后这儿会显示本机名和在线数。
  day_2: 已连上。点开「设备」看每台是直连还是 DERP；有异常就 Ping 一下。
  day_7: 若经常出现 DERP，检查双方 UDP/防火墙；稳定后把出口节点设成常用那台。
  re_entry: 回来先看顶栏：在线数和 DERP 条数有没有变红。
home:
  - 顶栏结论条（4 个数 + 连接总开关）
  - 本机身份卡（MagicDNS · IP · 版本 · 首选 DERP）
  - 路径健康（直连/中继分布条）
  - 快捷操作（刷新 · 登录/登出 · 打开管理面板链接）
channels:
  - name: 总览
    type: today
    weight: primary
    does: 看结论条、开关连接、一眼知道德尔普/直连健康
    pages:
      - { level: L1, shows: 结论条 + 本机卡 + 路径分布, actions: [刷新, 连接开关] }
  - name: 设备
    type: today
    weight: primary
    does: 浏览 peer、看路径类型、复制 IP、Ping
    pages:
      - { level: L1, shows: 设备卡片列表（在线优先）, actions: [筛选, Ping, 复制] }
      - { level: L2, shows: 单设备详情（延迟区、端点、字节）, actions: [Ping, 设为出口] }
  - name: 出口节点
    type: tool
    weight: secondary
    does: 选择/清除 Exit Node、允许局域网
    pages:
      - { level: L1, shows: 可选出口列表 + 当前出口, actions: [选用, 清除, LAN 开关] }
  - name: 网络
    type: tool
    weight: secondary
    does: DNS、接受路由、宣告路由、Shields Up
    pages:
      - { level: L1, shows: 网络偏好表单, actions: [保存偏好] }
  - name: 偏好
    type: tool
    weight: secondary
    does: SSH、无人值守相关、自动更新可见信息
    pages:
      - { level: L1, shows: 开关列表（真实 prefs）, actions: [切换] }
  - name: 账号
    type: outward
    weight: secondary
    does: 查看登录身份、登出、打开登录
    pages:
      - { level: L1, shows: 当前账号与控制面 URL, actions: [登录, 登出] }
  - name: 关于
    type: knowledge
    weight: tertiary
    does: 说明架构（壳+官方内核）、版本、文档链接
    pages:
      - { level: L1, shows: 关于文案, actions: [打开官网] }
entities:
  - name: LocalNode
    fields: [id, hostname, dnsName, ips, backendState, version, relay, wantRunning]
    written_by: { backendState: system, wantRunning: user }
  - name: Peer
    fields: [id, hostname, dnsName, online, active, pathKind, curAddr, relay, rxBytes, txBytes, exitNodeOption]
    written_by: { pathKind: derived, online: system }
  - name: Prefs
    fields: [CorpDNS, RouteAll, RunSSH, ExitNodeID, ExitNodeAllowLANAccess, ShieldsUp, AdvertiseRoutes, AutoUpdate]
    written_by: { "*": user via CLI/LocalAPI }
mvp: [总览, 设备, 出口节点, 偏好, 账号]
later: [Taildrop UI, Named Pipe LocalAPI, 系统托盘, 嵌套 Admin 面板]
visual: Linear 感数据台 · 石板青绿 accent · 浅底深字 · 无紫光无玻璃拟态 · KPI 条 + 侧栏
seam: none
excluded: [反编译官方 GUI, 自研控制面, 原生推送]
deferred: [Peer Relay 配置, Serve/Funnel 向导]
---

# TailCN 工作台定义

## 产品定位

给「自己这台电脑」用的 Tailscale **中文桌面工作台**：内核继续用官方 `tailscaled`，本应用只做壳。打开就能回答——我连着吗、哪些 peer 在走 DERP、出口是谁、要不要改 DNS/路由/SSH。

## 它是给谁的

设备主人（通常就你自己）。不按销售/主管分角色。

## 什么时候打开

换 Wi‑Fi 后、SSH 变慢怀疑中继时、要临时开出口节点时、帮家人的 Windows 装好中文壳时。

## 首屏从上到下

1. 结论条：`2 台在线 · 0 条走 DERP · 出口 未设置 · 本机 运行中` + 总开关  
2. 本机卡：短名、MagicDNS、IP、版本、首选 DERP  
3. 路径分布：直连 / DERP / 未建链 / 离线 计数条  
4. 快捷：刷新、账号入口  

## 模块（左边）

见 frontmatter `channels`。第一版：总览、设备、出口节点、偏好、账号。

## 风格

产品寄存器、SPECTACLE=2、DENSITY=8。石板青绿，KPI 条清晰，设备卡带路径徽章。禁止紫光/玻璃拟态/假大数字。

## 给实现方

| 词 | 含义 |
|----|------|
| console | 本机节点可启停、可干预 |
| monitor | 顶栏异常（DERP 数）可下钻到设备 |
| pathKind | CurAddr→direct；Active 无 CurAddr→derp；PeerRelay→peer-relay |
| prefs | `tailscale debug prefs` / `tailscale set` |
| MVP | 先做 mvp 列表，later 不要挡首屏 |

实现栈：React 19 + Tauri 2 + Vite 8 + Tailwind 4 + shadcn。Windows 目标；开发机可用 CLI 桥。
