# YouTube 字幕 · Loon 实验版

导入 YouTube.plugin。需要 Loon 脚本和已信任的 MITM 证书。MITM 覆盖 www.youtube.com，只有 GET /api/timedtext 进入处理逻辑。未在 iPhone 验证。

默认 observe 不改请求和响应。依次选择原字幕、自动翻译，查看脚本日志中的 tlang=0 和 tlang=1 及 HTTP 状态。只在后者为 429 时切换 single（简体中文）或 dual（原文在上）。诊断授权在 24 小时后失效，后续 observe 的非 429 翻译响应也会清除授权。重新打开视频触发请求。禁用插件即可停止处理。

修复只接管 lang 非中文、带 tlang 且 fmt 或 format 为 srv3 的轨道，无论菜单目标均转简中。本地 302 去掉 tlang，15 秒内第一个相同 URL 响应会匹配，并发原字幕请求可能抢先匹配。翻译会把字幕文本交给 Google 非官方免费 gtx 服务，译文在本机缓存，有效期 7 天，过期不保证物理删除。服务可能限流。失败保留可用原文，若原轨请求失败或 App 拒绝 302 则无法恢复。无日志或其他状态请保持 observe。不要分享完整 URL 或抓包。

复用上游稳定版的 srv3 解析、分段、缓存和 POST/GET 翻译流程。重写 Loon 入口、一次性状态和超时处理，关闭自重定向和字幕内诊断。运行 node test.cjs 进行离线验证。
