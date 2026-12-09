# StashDB

Amane 影片刮削来源, 从 [StashDB](https://stashdb.org) 的 GraphQL 接口取元数据.

## 需要

- Amane 0.33 及以上 (插件 API v1).
- StashDB 账户. 在账户设置页生成 API Key.

## 安装

把本目录复制到数据目录的 `plugins/sources/ymstu.stashdb/`, 或在「管理 → 插件」里上传本目录的 zip. 目录名必须与插件 ID `ymstu.stashdb` 一致.

## 配置

| 配置项 | 说明 |
|--------|------|
| `api_key` | StashDB API Key. 留空时本源不参与刮削, 网络检测显示「缺少凭据」. |

安装后在「设置 → 影片刮削 → 类型路由」把 `ymstu.stashdb` 加入需要的内容类型, 插件才会被调用.

## 支持范围

内容类型: `censored`、`uncensored`、`fc2`、`amateur`、`western`.

字段: 标题、简介、演员 (含性别)、导演、标签、发行日、时长、片商、封面与海报.

检索顺序:

1. 有文件 oshash 时先查指纹 (插件声明 `uses_file_hash`).
2. 欧美日期号 (`Studio.YY.MM.DD`) 先按片商名解析出站内片商 (连写的片商段由长到短截取前缀重试), 再以片商与发行日做结构化检索; 片商解析不到或过滤后无结果时退回当天全量, 以折叠片商名与文件名标题消歧.
3. 其余按番号取候选, 再自行比对 `code` 与 `title`. 厂牌前缀被省略的无码番号 (HEYZO / KIN8 / Caribbeancom / 1Pondo / 10musume / pacopacomama / Tokyo-Hot) 先取站内片商, 再按编号检索.

## 已知限制

- 每条 scene 只有一张横版场景图. 有码与无码条目只写封面 (`thumb_urls`), 由 Amane 裁切竖版海报; 其余类型把同一张图兼作海报.
- 站内没有评分, 不提供 `score`.
- 欧美条目同日同片商可能多条, 文件名不含标题时无法消歧, 按未命中处理.
- Heydouga 的站内编号带单片序号, 文件名只给出系列号时无法确认, 按未命中处理.
- 站内 `code` 与文件名番号形态不同的条目按前缀分族识别; 未收录的前缀退回通用比对, 可能未命中.

## 卸载

在插件页卸载即可. 插件不写运行时数据.
