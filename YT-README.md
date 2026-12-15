# YouTube 字幕 V2 · Loon 实验版

[订阅文件](https://raw.githubusercontent.com/der035/Loon-/yt-timedtext-v2/YouTube.plugin) · [测试报告](TEST.md) · [V1](https://github.com/der035/Loon-/tree/yt-timedtext-v1)

停用 V1 后导入 V2，两者不可同时运行。需要 Loon 脚本及已信任的 MITM。只在 www.youtube.com 上匹配 GET /api/timedtext。保持 observe 打开视频，选择自动翻译，查看脚本日志。确认 tlang=1 HTTP=429 后选 single 或 dual，再打开视频。沿用 V1 的 24 小时 429 记录，过期后重新诊断。observe 下非 429 翻译响应会清除记录。禁用 V2 后可重新启用 V1。

|参数|默认|说明|
|---|---|---|
|mode|observe|只诊断。single 简中，dual 双语|
|engine|google|免费 gtx。deepseek 可能计费，失败转 Google|
|context|开|按停顿、标点、连词和说话人线索分组。关闭时每条单独成组，仍批量发送，AI 仍提供邻文|
|base|https://api.deepseek.com|仅填可信 HTTPS 根地址，可含 /v1，脚本追加 /chat/completions|
|model|deepseek-v4-flash|可改为兼容 Chat Completions 和 JSON 输出的模型|
|apiKey|空|仅在 Loon 本地插件参数填写密钥本身，无 Bearer 前缀|
|style|开|实验性 pen 样式，关闭可恢复普通双语|
|size|75|75 至 100，每档 5，目标相对字号百分比|
|order|en-zh|原文在上，zh-en 为中文在上。原文语言跟随字幕轨|

**隐私**　密钥只作为所选 AI 服务的 Authorization 请求头发送。关闭自动重定向和 Cookie。自定义地址会收到密钥和字幕，请核对域名。Loon 普通输入框并非系统钥匙串，避免导出、同步含密钥配置或分享抓包。脚本不记录密钥。字幕会发送至所选服务，回退时 Google 也会收到字幕。译文在本机缓存 7 天，过期不保证物理删除。缓存按内容、源语言、上下文、引擎和模型区分，切换样式复用。AI 失败后的 Google 结果不写入 AI 缓存。

**边界**　仅处理有 tlang、非中文且 fmt 或 format 为 srv3 的轨道。保留本地 302 和 15 秒一次性匹配，同 URL 并发请求仍可能抢先消费。按 p 段落保留时间，不保留段内逐词高亮。分组不会合并播放时间。Google 使用行内 ID 标记，分组不能保证服务端按整句理解。AI 每批附前后各最多三条，不保证跨批术语完全一致。ID 和完整性校验无法识别所有语义错译。

每次响应 AI 最多并发 2，约 4.5 秒后转 Google，Google 最多并发 4。总计最多调度 32 批，Google 队列最多 24 批，单批 POST 失败时短文本可尝试 GET。约 8.3 秒输出已完成结果，9 秒兜底。超长轨、过长单组、超时或失败部分保留原文。日志 ai 和 google 表示本次新译条数，缓存命中不计入。

**样式依据**　参考 [YTSubConverter 的 srv3 实现](https://github.com/arcusmaximus/YTSubConverter/blob/b186a40bc21e58a8c9651cf616cbb5e80425dfc6/YTSubConverter.Shared/Formats/YttDocument.cs#L904-L914)，视觉比例约为 1+(sz/100−1)/4。目标 75% 对应 sz=0，100% 对应 sz=100。给两段 s 分别引用白色及浅灰色 pen，显式保留换行。缺少可用 head 时降级为普通双语。脚本无法检测客户端渲染，若字号异常请关闭 style。未验证 iOS 的字号、颜色或换行行为。
