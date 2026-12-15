# AA Manga Routing

漫画智能区域分流 · AA

[单订阅 Manga.plugin](https://raw.githubusercontent.com/der035/Loon-/main/Manga/Manga.plugin) 包含全部 64 条规则。大陆 10 条直连，其余 54 条共用一个代理选择。无需远程规则集、脚本、解密或改写。

## 在 Loon 中使用

1. 复制上方 Raw 链接，进入 Loon 的配置 → 插件，点添加，粘贴链接并保存。
2. 在插件详情的代理策略选择中绑定已有策略组，启用插件并使用规则模式。可先选香港或常用自动选择组。未绑定时 Loon 按找不到策略组处理。
3. 打开漫画并翻页，查看 Loon 请求记录中的域名、命中规则和实际出口。若本地已有通用规则抢先命中，插件无法强制覆盖。与其他插件重复时也需核对实际命中顺序。

[Loon 插件文档](https://nsloon.app/docs/Plugin/)限定插件规则使用 DIRECT、REJECT 系列或 PROXY。Argument 的 input、select、switch 没有官方支持的规则策略绑定方式，也没有可核实的多远程规则集独立绑定方式。因此单订阅无法按六个地区分别选择已有策略组。插件不声明无效参数，不依赖特定组名。[规则优先级](https://nsloon.app/docs/Rule/)为本地规则优先，其次插件，最后订阅规则。域名规则先于解析后的 IP 规则。

## 可选分区订阅

需要独立出口时，停用合并版，按需添加下表链接，各自选组。缺少某地区时可任选现有组。表中为建议，未做跨地区测速、账号授权或地区解锁验证。国际站与本土站分开处理，同域不同语言版本无法区分。WEBTOON 共用图片域名归 Global，Lezhin 共用主机归 KR，具体作品可能另有限制。

|插件|建议|规则|平台或服务|
|---|---|---:|---|
|[CN](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/CN.plugin)|直连|10|6 个，哔哩哔哩漫画、快看、腾讯动漫、咚漫、再漫画、动漫之家|
|[Asia](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/Asia.plugin)|香港|28|9 个，COLA、拷贝漫画、包子漫画、漫画柜、漫画人、动漫屋、MangaBZ、热韩漫、HipMH|
|[TW](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/TW.plugin)|台湾|6|4 个，Komiic、CCC追漫台、东立、Toptoon|
|[JP](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/JP.plugin)|日本|4|4 个，少年Jump+、ComicDays、ComicGardo、ComicFuz|
|[KR](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/KR.plugin)|韩国|5|3 个，NaverWebtoon、KakaoPage、Lezhin|
|[Global](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/Global.plugin)|新加坡|8|5 个，MangaDex、WEBTOON、MangaPlus、Tapas、AsuraScans|
|[Source](https://raw.githubusercontent.com/der035/Loon-/main/Manga/regions/Source.plugin)|美国|3|3 个，Aidoku、Tamdok、Keiyoushi|

## 覆盖和限制

平台数按来源条目计算，镜像、API、CDN 不重复计数。31 个平台包含 2 个可用性存疑的历史来源。3 个书源服务单列。规则只看主机。共享的 GitHub Raw、Google 存储、腾讯、哔哩哔哩、Naver 等未整域接管。Keiyoushi 只匹配其 Pages 主机，GitHub 上的索引或 APK 仍走原配置。动态返回的外部图片主机不保证覆盖。

- 2026-12-15 单一云环境抽测。MangaDex 的 /manga 接口返回 JSON，按返回的封面文件名访问 uploads.mangadex.org 得到 HTTP 200 和 1793982 字节 PNG。Aidoku、Tamdok 索引均返回 200。拷贝 www.2026copy.com、漫画柜、腾讯动漫、KakaoPage、MANGA Plus 首页均返回 200。首页可访问不代表章节可用。
- 漫画柜 i.hamreus.com 和 cf.hamreus.com 根路径返回 200。WEBTOON、Toptoon、Lezhin 的部分图片主机和 MANGA Plus API 根路径返回 403，快看和拷贝 API 根路径返回 404，均未确认真实章节请求。tw.mhgui.com 重试仍解析失败，已排除。部分域名如 mangaapi.manhuaren.com 通过 HTTPS 有响应但本机 DNS 间歇失败。
- 动漫之家旧 idmzj.com 接口和 colamanga.com 在本次环境返回网关错误。旧 www.colamanhua.com 跳转至 www.yoyomanga.com 再到 www.manjiemao.com，未将跳转目标自动归为同一运营者。COLA 与动漫之家仅保留源码可追溯主机，不承诺可用。再漫画单列。多多漫画、Madomi 暂无足够证据确认对应书源，未猜测添加。
- 未在 iOS 真机加载，未验证现有配置的优先级、各区延迟、付费内容和地域限制。没有在客户端发起探测请求。

## 维护

sources.json 记录上游、首次采集提交、文件路径及审核后的规则。加号表示域名后缀，其余精确匹配。K、A、P、T、H 分别对应 Keiyoushi、Aidoku、Paperback、Tamdok、Tachimanga 扩展。observations.json 记录候选主机和源码摘要，包含开发文档及可能的误匹配，不是路由表。

在 Manga 目录使用 Python 3.10+ 标准库运行以下命令。离线复建只需后两行。

```sh
python3 -B scripts/update.py
python3 -B scripts/build.py
python3 -B scripts/validate.py
```

每周一 UTC 04:23 检查清单内的文件，比较候选域名增删和源码摘要，检测 DNS 异常，更新日志并构建。仅发布已审核规则。新域名和疑似迁移需核对用途后写入 sources.json。未监视新增文件，DNS 也无法识别停放站或 HTTP 级失效。文件移除、抓取或 DNS 失败、规则证据消失或冲突会阻止提交，详见 Actions 日志。无差异不提交。需启用 Actions 并允许工作流写入 main。使用公开仓库标准 Linux runner，无付费 API。

回滚时在 GitHub 历史中选上一稳定提交，将订阅地址中的 main 替换为该提交 SHA。维护者也可 revert 对应发布提交恢复 main。
