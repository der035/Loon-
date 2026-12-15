# 接管与维护档案

## 版本与证据 · 2026-12-15

|分支|接管提交 / 版本|证据|
|---|---|---|
|yt-timedtext-v1|`9c7ba57d9465c57eb3ddd4c95faf0936e9ed4488`|用户提供实机证据，原生自动翻译 HTTP 429，V1 single 显示中文。本机 Node VM 回归通过。|
|yt-timedtext-v2|`b9379eab41c2f1596800414b91682229e3fd0691`|本机 Node VM 回归通过。用户实机报告双语可显示，字号差异不明显，出现过 ASR 语义错位及翻译引擎质量难区分。|
|yt-timedtext-v3|3.0.0，算法 3|独立实验分支。发布提交和回滚锚点使用 `git rev-parse HEAD` 以及 GitHub 分支引用比对。|

GitHub 登录为 der035，仓库权限 ADMIN。V1、V2 完整历史已克隆。上游固定标签 `v2026.05.02.3` 对应 `086cd28c52f66fa9d32ef1e7f04e347248efa6be`。该标签 README 标识 MIT，标签树未见独立许可证文件。保留接管仓库的 MIT LICENSE 和源码署名。

用户提供的设备为 iOS 27.3 Beta 1、Loon 3.5.4 (1028)、YouTube 21.50 系列。原始字幕与 Safari 翻译可用，原生 429 为 text/html，长度 1103。禁用 DualSubs 后曾恢复播放。V1 的本地 302 技术路径与仓库相符。V2 仍依赖 429 门控和原字幕 URL 的一次性记录，对传输成功的 AI 输出按数字 ID 映射回原有段落。4.5 秒后开始 Google 回退，约 8.3 秒输出已完成部分，9 秒兜底。历史报告见 [TEST.md](TEST.md)。

## 架构及参数

`YouTube.plugin` 声明参数及两个窄范围脚本。请求端用原有已验证的 429 门控和本地 302。响应端可直接翻译成功返回的 srv3 原轨，并识别 ASR 类型。回环请求转换使用有失效时间的一次性记录，关联 trace。处理源语言为简中的常用标签时跳过。用户关 CC 后没有原轨请求时不会触发。observe 只观察；不会改写响应。

- `mode` 默认 dual，支持 single 和 observe。 `order` 默认原文在上，支持反转。
- `engine` 默认 google，`context` 默认开启。deepseek 保留 Google 和原字幕回退。ai-strict 失败时还原整条字幕轨。
- `base`、`model`、`apiKey` 为本机可信 DeepSeek 配置。当前沿用 V2 模型默认值，真实可用性待测试。配置前先确认为本项目独立密钥及经过确认的预算。当前没有强制日限额和真实价格换算。插件默认 Google，项目未发起计费请求。
- `autoTranslate` 默认开启，仅针对现有原轨请求。`autoCC` 是关闭的预留参数。实机先检查 YouTube 是否延续原生 CC 偏好。无 timedtext 时现有脚本没有启动点。播放器实验需要单独评估和验收。
- `asrRebuild` 默认关闭。仅合并同窗口、相邻、重叠、时间有界且后续 append 文本完整包含前缀的累积事件。译文有效才移除被合并事件。普通字幕、模糊的局部更新和跨说话人语义推断尚无真实样本证据。首段提前展示完整合并文本可能影响同步，启用前比较真实音画。
- `style` 默认关闭。Google 和 DeepSeek 共用渲染。默认大小 75，英文白色，中文浅灰。`styleDiagnostic` 在样式开启时生成红色大字和独立 pen。客户端实际字号、颜色、窗口行为及系统覆盖需要 iPhone 实测。关闭样式可回退普通双语。
- 翻译缓存按算法、原轨内容、源目标语言、上下文、ASR 选择、引擎和模型隔离，Google 回退不写入 AI 缓存。持续跨视频的字幕去重、跨脚本并发的付费防重和长轨完整覆盖有待验证。

## 遥测部署及查询

服务以用户级 systemd 启动，当前工作区为服务代码目录。状态在 `~/.local/state/yt-telemetry`，权限目录 0700，写入密钥文件 0600。写入接口为 `POST /v1/events`，健康检查 `GET /healthz`。仅监听 127.0.0.1:18943，120 次带写入凭证的请求/分钟，7 天或 20,000 条记录，单次上限 4 KiB。读取使用本地 SQLite CLI。采集时显式构建事件，拒收未知字段；摘要级别省略 AI 单批详情，详细级别的批次明细截断以限制开销。160 ms 兜底先于 `$done`，服务失联不阻塞字幕完成。设备端脚本实际生命周期仍待验证。

当前在线的 Tunnel 属于救援终端和 Apple Asset Browser。该主机 Cloudflare CLI 未找到管理证书，公网独立入口尚未开通。使用独立 Cloudflare hostname 指向回环端口；既有 Tunnel 路由、认证、端口、服务状态不应改动。取得本项目独立入口后验证公网 HTTPS 鉴权、敏感字段拒收、仅写入以及手机真实日志，再在 Loon 本地开启 `telemetry`，填写 HTTPS 完整写入地址和写入专用凭证。通过本地私密渠道交付凭证；轮换时原子替换 write-token 并重启本服务。

```bash
systemctl --user status yt-telemetry.service
curl --noproxy '*' -fsS http://127.0.0.1:18943/healthz
python3 telemetry/telemetry.py status
python3 telemetry/telemetry.py latest --limit 10
python3 telemetry/telemetry.py trace TRACE
```

## 验收及回滚

- 离线通过 V1 和 V2 回归，以及 V3 原轨、简中跳过、observe、AI Strict、ASR 合成累积事件、红色 pen 和离线遥测超时。V2 历史回归覆盖 501 条模拟字幕、ID 错误、超时与并发。
- 本机合成设施验证通过健康检查、鉴权、拒绝正文、本地 SQLite 查询、无 HTTP 日志读取接口和服务重启。整机重启及公网收件待验。
- 真实 Google 和 DeepSeek 质量对照、真实 API/费用、付费预算封顶、长视频和跳转均待验。得到合法样本及独立计费配置后，同一字幕样本比较 V2 Google、V3 Google、V3 DeepSeek，逐段记录原文、译文、语义映射、耗时及费用。
- iPhone 集中验收依次确认首页、搜索、播放、429、单语和双语、原轨自动翻译、禁用遥测时照常播放、真实远程 trace、长视频、跳转、切换视频、样式。autoCC 独立验收。服务端属性记录不能代替屏幕验收。
- Loon 一键禁用 V3 即恢复原生通路。需要 V1 时重新启用已安装的 [V1 稳定订阅](https://raw.githubusercontent.com/der035/Loon-/yt-timedtext-v1/YouTube.plugin)，与 V3 互斥。必要时运行 `systemctl --user disable --now yt-telemetry.service` 停止本机采集。
- 实验版发布只更新 V3 分支。维护者更新版本、跑回归、记录提交、比对 GitHub raw 下载内容，最后集中实机验收。稳定订阅更新需要实机证据及用户确认。

运行时输入、输出和缓存输入 Token 未提供。未运行 RTK Token 估算。
