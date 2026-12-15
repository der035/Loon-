# YouTube Subtitle Enhancement

本机是 V3 开发分支的维护端。以本地 Git 和 GitHub 提交为准。V1、V2 订阅为历史基线，未经实机验收与授权不得替换稳定订阅。只匹配 `www.youtube.com/api/timedtext`。播放器响应、认证、广告、流地址及其他服务不在改写范围内。

从工作区进入 `repo`。使用 `rtk git status`、`rg` 和定向读取检查增量。测试运行 `node --check yt.js && node --test test.cjs`。提交前运行 `git diff --check`。故障优先查遥测，确认版本、配置、实际引擎及 trace，再复现、修复、回归并发布实验版。设备验收证据写入维护档案。

本机 CLI 为 `python3 telemetry/telemetry.py status`。同一入口支持 `latest`、`errors`、`trace TRACE`、`engines`、`performance`、`usage`、`captions`、`style`、`auto`。服务状态使用 `systemctl --user status yt-telemetry.service`。完整部署、回滚与待验收项见 [维护档案](MAINTENANCE.md)。

严禁将 API Key、遥测凭证、真实字幕或视频身份字段提交到 Git。实际运行 Token 由运行时提供才记录，RTK 估算单列。
