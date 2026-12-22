# AA YouTube Danmaku 0.1.5 — 实验版

用于验证 iOS 原生 YouTube App 是否支持独立顶部字幕窗口。没有修改现有 Loon 配置、去广告插件、双语字幕或路由。

## 安装与验收

1. Loon 3.5.4（1028）→ 配置 → 插件 → 添加 URL：
   https://raw.githubusercontent.com/der035/Loon-/main/YouTubeDanmaku/AA.YouTubeDanmaku.plugin
2. 暂时禁用现有 YouTube 双语字幕插件；其他匹配 timedtext 的脚本也暂时停用。Loon 同一响应仅执行第一条匹配脚本。
3. 默认 probe 模式不发起额外网络请求，不需要 API Key。可填入测试视频 11 位 ID 限定范围。
4. 重新打开 YouTube，选择一段有普通字幕且超过 15 秒的视频，手动打开字幕，从头播放。SRV3 第 3 秒出现「【顶部测试】」，第 8–12 秒出现 默认 120 帧（30fps、33/34ms 一帧，可选20/10fps）右向左「【滚动测试】」；不修改原字幕。JSON3 仍做独立窗口测试；SRV1 原样放行。Loon 本地通知显示 HTTP 状态、fmt、注入数或跳过原因，每 15 秒最多一条；不记录字幕内容或请求凭证。
5. 截图：竖屏/横屏、原字幕与顶部标记同时显示；查看 Loon AA Danmaku 日志（injected 或 skipped）。若视频使用非 JSON3 格式，脚本原样放行。
6. 测完停用本插件、重新启用原双语插件，重新打开视频以恢复正常字幕。

## 真实评论模式（可选）

在 Google Cloud 自己的项目启用 YouTube Data API v3 并创建限制为该 API 的 key，在 Loon 插件本地参数填写；不将 key 写入仓库、不发送给任何第三方。将模式设为 comments。

每次最多请求 100 条公开一级评论，只取开头有明确视频时间戳的评论，不虚构时间轴。最多 60 条，每 4 秒最多 1 条，单条最多 48 字符。只请求 Google 官方接口，结果缓存最多 8 个视频、10 分钟，失败短暂缓存，失败时保留原始字幕。不会发送评论、不会调用 DeepSeek。评论是其他用户发布的内容，可能含不当内容。

## 已测试与限制

- Node 单元测试与模拟 Loon 响应环境通过。没有真实手机或实际 Google API key，因此未验证真实网络请求和原生 iOS 渲染。
- 处理 www/m/裸 youtube.com 的 /api/timedtext。JSON3 支持原模式；SRV3 支持独立顶部及移动位置测试，SRV1 原样放行。未知格式只报告 MIME 和结构类型，不修改；真实评论模式暂仅支持 JSON3。
- 位置由播放器决定，可能忽略顶部窗口、替换原字幕或不显示；移动是位置分帧模拟，非原生滚动，需要手机实测。
- 双语字幕并未合并。第一轮先验证独立渲染，再按用户真实在用的 DeepSeek 双语脚本进行合并。
- 尚未接入 Dmooji/B站数据源；不使用未经验证的公共 API。

测试：node YouTubeDanmaku/test.js

参考：[Loon Script](https://nsloon.app/docs/Script/script_v2/)，[YouTube commentThreads.list](https://developers.google.com/youtube/data/reference/rest/v3/commentThreads/list)，[JSON3 样例](https://github.com/TeamNewPipe/NewPipe/issues/4096)。

0.1.4：单次线性扫描合并字幕，位置精度0.01%，限10/20/30fps。默认单条4秒测试约新增11KB XML。实际iOS渲染帧率与小数定位需实机确认。

0.1.5：默认60fps / 6秒 / 360帧，8–14秒测试；可选10/20/30/60fps及4/6/8秒。单条测试增加约33KB XML，不代表真实渲染帧率。若仍卡顿，字幕法不适合B站质感的多轨弹幕。
