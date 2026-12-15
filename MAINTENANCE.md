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

## 3.0.1 公网联调 · 2026-12-15

公网固定入口为 `https://aa-youtube-telemetry.aa-tools.workers.dev/v1/events`。独立 Worker `aa-youtube-telemetry` 绑定独立 VPC Service `aa-youtube-telemetry-origin`，仅连接 `127.0.0.1:18943`。复用短信网关已验证的现有 Tunnel 和 Wrangler OAuth。未修改任何原有路由、应用或认证策略。Worker 禁用预览地址与可观测日志，且仅转发指定 POST 路径。写入凭证作为加密 Cloudflare Secret，SQLite 及健康接口仍只可本机访问。Cloudflare VPC 公测不另收费，Worker 请求仍按现有计划计算。

验收 trace `f4192d81e7065a4465aa6f4cd45b72f0`。公网缺失/错误凭证 401、正确凭证 204、敏感字段 400、过大请求 413、读取与健康接口 404。源站仅本服务停机时 503，恢复后再写入 204，trace `f64840b5b3062ccb308d06fcd3e0cc9c`。EC20 公网仍返回原有 302 和 Access 流程，EC20、救援 Tunnel、Apple Asset Browser Tunnel 保持 active。Node VM 验证遥测请求无回调时输出字幕，真实手机端播放待验。整机未重启，服务停止与复启已实测。

### Loon 一次性配置

停用 V1/V2，刷新 V3 订阅，确认版本 3.0.1。开启「发送诊断」，从安全渠道把本机独立写入凭证填入「本地遥测写入凭证」。HTTPS 地址已内置。保持 Google 默认值，打开一段有英文 CC 的 YouTube 视频，不使用自动翻译菜单。维护者运行 `python3 telemetry/telemetry.py latest` 寻找实机 trace。凭证可从 Mini PC 本地 `~/.local/state/yt-telemetry/write-token` 复制到密码管理器等私密渠道。

650 ms 为单次遥测等待上限，旧版 160 ms 在公网冷连接可能过短。脚本要求有效 TLS 证书。网络或 TLS 失败时保留正常字幕返回。Loon 文档定义插件对象参数的布尔及字符串类型，HTTP timeout 为毫秒；真实 iPhone 解析、端到端收件率和播放仍待验。参考 [Loon 插件参数](https://nsloon.app/docs/Plugin/) 和 [HTTP Client](https://nsloon.app/docs/Script/script_api/)。

### DeepSeek 与 CC

DeepSeek 官方当前给出的非推理模型 ID 是 `deepseek-flash`。日限额以 UTC 日期为边界，各批在发送前按 3 倍序列化字符数加配置的输出上限及 128 个接入预留记账。默认 0；无有效预算或存储失败时，deepseek 转 Google，ai-strict 保留原字幕。已验证预算不足的两种行为。此为手机端保守预留，同日不退预留，不能保证多脚本并发或多设备的硬限额，亦不等同于账单。官方 Flash 的成功 usage 可计算峰时费率估算，第三方地址与未识别模型仅记 Token。费率按 2026-12-15 官方价，峰时百万 Token 为缓存命中 0.006 美元、未命中 0.30、输出 1.20。参考 [DeepSeek 定价](https://api-docs.deepseek.com/quick_start/pricing/)。现有 Bridge 项目的凭证未用。真实付费测试需要确认本项目专用 API 凭证及预算。

Google 的 iOS 文档说明，YouTube 会延续在播放器中选择 CC 开关的状态，iOS「设置 → 辅助功能 → 字幕与隐藏式字幕」可开启 CC 与 SDH。实机先验证这一路径能否让后续视频自动发起字幕请求，同时核对手动关闭行为。插件 `autoCC` 仍仅为预留；没有播放器响应改写或新的 MITM 范围。参考 [YouTube iOS 字幕设置](https://support.google.com/youtube/answer/100078?co=GENIE.Platform%3DiOS)。

Worker 按 `telemetry/cloudflare/wrangler.json` 部署。轮换时只在本机更换专用密钥文件并同步更新 Worker 的 `WRITE_TOKEN` Secret，然后重启项目服务、更新 Loon 本地凭证并重跑公网鉴权测试。停用 V3 可立即恢复原生通路；可再启用 V1 稳定订阅。任何回滚均无需变更现有 Tunnel。

iPhone 联调操作、原生 CC 验收判据及待批次的 ¥0.50 DeepSeek 独立预算见 [IPHONE-ACCEPTANCE.md](IPHONE-ACCEPTANCE.md)。本机可运行 `python3 telemetry/telemetry.py session --since UNIX_SECONDS --limit 300` 查询 3.0.1 会话。准备时 SQLite 尚无 3.0.1 事件。

## 3.0.2 实机诊断实验 · 2026-12-15

11:49 CST 起的 3.0.1 SQLite 查询无手机记录，本机接收服务 active，Worker 短时观察无事件。未做基础设施重部署。3.0.2 容许遥测开关布尔 true 或字符串 true，自动清除凭证两端空白。上报仍在 Loon 完成脚本前发生，请求阶段最多等 1 秒，响应阶段最多等 2.2 秒。延长等待可能增加加载时长，设备表现与上报成功率须继续观察。未获取真实引擎、缓存、ASR、覆盖率或 CC 证据。

算法 4 在实验 ASR 选项开启时识别有界累积和至少两词的同窗口滑动重叠。较早的原声字幕保持，完整双语从最后一次更新起显示，以免提前显示后续词。上下文分组识别合并后的最后 ID。普通原轨在 URL 缺格式时，正文明确标示 srv3 也可进入翻译。Google 失败时区分 HTTP、解析和传输。以上经模拟验证，真实字幕与自然度待实测。

字号诊断保留 span 颜色和字号，同时交替指定不同的段落 pen。开启 style 及 styleDiagnostic 后观察相邻两段整体字号是否变化。若两段整体变化而段内中英仍同字号，支持此客户端取段落级字号的解释。若连整体字号也不变，再核对系统字幕样式；此版本不会切换字幕窗口或修改播放器。关闭诊断恢复原有单段双语。

`python3 telemetry/telemetry.py session --version 3.0.2 --since UNIX_SECONDS` 可查本实验版。3.0.1 会话可显式传 `--version 3.0.1`。

11:51 收到 3.0.1 实机译轨，HTTP 200、人工 srv3、双语、autoTranslate 开，321/321、0 缓存、2.321 秒、642 个 pen 引用。实际 Google，DeepSeek 因预算拒绝。尚无 ASR 或跨视频自动开启证据。分支 raw 返回过旧缓存，3.0.2 实验订阅固定引用已核验的脚本提交。

## 3.0.3 · 独立预算及联调证据

3.0.2 实机 trace `8ba39df2e518b5c87b81f7cd86456a60` 为人工 srv3，HTTP 200，Google 289/289，无缓存，1.143 秒，578 个 span pen 引用。没有 ASR 合并、字号实际渲染或跨视频自动 CC 证据。3.0.1 的 `budget` 同时覆盖未配置、存储和预估超限，旧事件无法区分。

3.0.3 区分 `budget_unconfigured`、`budget_estimate`、`budget_day`、`budget_month`、`budget_pilot`、`budget_store` 等原因。新增字段标记原轨、ASR 开关和字号探针，仅供与画面观察对照。没有扩大 MITM 范围或改写播放器；原生 CC 偏好仍是优先验证路径。

人民币预算方案保持 off。获批且项目专用 Key 可用后，使用官方 `deepseek-flash`、`ai-strict`、`budgetPlan=pilot`、`dailyTokens=62500`。pilot 生命周期累计 ¥0.50、自然日 ¥0.50、自然月 ¥10，均按北京时间和峰时保守预留。通过首次验收并取得日常授权后可切换 daily-monthly。预留按估算输入和受 max_tokens 约束的输出计价，包含超时请求且不退回。设备本地 ledger 为单运行时预留，清除 Loon 数据、并发运行时或多设备可能破坏预算保证；硬上限需要原子中心账本或独立供应商配额。未获授权，本轮无实际调用。

同一新英文轨先 Google 后 AI Strict，保持 ASR 和样式设置一致。有缓存的结果单列。记录完整与否、口语自然度、术语、对齐、实际引擎、服务返回的可识别模型 ID、批耗时、输入/缓存/输出 Token 和峰时人民币估算。只有实际 usage 才计入费用估算。3.0.3 的详细遥测仍有限，核对单批缺失和实际账单。AI Strict 轨道没有完整译文时回原字幕，即使部分批次成功也保留批次证据。

更新优先刷新原订阅，保留原插件名称、URL 和所有既有参数名。Loon 是否保留参数以设备为准。固定版本 URL 仅作缓存故障时的备选，切换订阅身份时可能需要重新填凭证。

## 3.0.4 · 人民币预算与 Strict 请求时限

最新查询基线为 3.0.2 的 ASR 轨 `f9445d3c3893d4ebb03253f713ce68b0`。Google 177/177，2.741 秒，354 个 pen 引用，缓存命中 0，无回退。原始 ASR 177、合并 0，旧版本事件无法区分开关关闭和素材不符合合并条件。该期未看到 3.0.3 DeepSeek 批次，实际模型、Token、费用和翻译质量均无实机证据。

`dailyCny` 可直接填 0.50。预算模式默认 off，只有选择 pilot 或 daily-monthly 才允许付费请求。填写正人民币日额度时使用它；未填写或为 0 时保留旧版 `dailyTokens` 和 ¥0.50 日限额。首次及月限额仍为 ¥0.50 和 ¥10。本地账本和并发限制沿用 3.0.3。保持插件订阅 URL、API Key 和遥测参数名。

AI Strict 在整体处理预算内最多为 DeepSeek 批次留 7.5 秒。普通模式仍保留 4.5 秒 AI 阈值和 Google 兜底。离线模拟 5.1 秒响应时，AI Strict 成功而普通模式回退。官方 Flash 请求显式发送 `thinking.type=disabled`，模拟请求体已核验；现阶段缺少真实 API 响应。脚本等待超时与一般传输异常可区分。没有修改字幕同步、字号方案或播放器自动 CC 行为，保留上一版的可控实机实验。
