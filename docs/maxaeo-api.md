# MaxAEO 接口与监控数据字典

按 2026-12-26 中国站[开放 API 清单](https://maxaeo.cn/docs/developers/api/)核对。[服务端客户端](../monitor-service/maxaeo.mjs)支持 6 个问答接口和 9 个品牌只读接口。另有 [MCP](https://maxaeo.cn/docs/developers/mcp/) 封装相同能力，当前客户端直接调用 REST。

[开发者用量页](https://maxaeo.cn/developers/usage)显示全账户余额、限额和按来源汇总的用量。公开接口没有独立的余额、充值、密钥管理或用量汇总端点。本站按自己记录的任务汇总请求量、成功率、耗时和点数。平台状态、单价和过去 24 小时的全平台统计另从平台接口获取。两个口径分开展示。

## 凭据和传输

- 后端通过 `createMaxAEO({apiKey, brandToken})` 建立客户端。两个参数各自独立，按调用的方法检查。凭据只放在服务端的加密配置里，不下发给网页。
- 普通开发者 Key 用于下方 6 个问答方法。读取已有品牌需 [OAuth 授权码与 PKCE](https://maxaeo.cn/docs/developers/authentication/) 取得含 `brand:read` 范围的访问令牌，并在授权账户上有有效套餐或试用。团队所有者或管理员可选择团队账户，团队授权仅含只读品牌权限。只使用普通 Key 读取品牌会收到 `1054`。
- [官方 OAuth 回调白名单](https://maxaeo.cn/docs/developers/mcp/)目前包括指定客户端和本机回环地址。自定义站点回调不在该清单中。令牌的取得、刷新与撤销由授权客户端负责，本模块接收已签发的令牌。获取令牌后先调用 `brand('list_brands')` 确认授权账户和品牌范围。
- 固定根地址为 `https://maxaeo.cn/geoapi/geodata/developer`。统一 POST，使用 Bearer 请求头和 UTF-8 JSON 对象，空参传 `{}`，上限 64 KiB。禁止附带未定义字段和跨站重定向。请求通过时返回 `data.ent`，保留上游附加字段并把顶层空列表 `items: null` 和 `platforms: null` 转成 `[]`。
- HTTP 200 也可能遇到业务错误。模块按 `ret === 1` 判断成功，失败抛出 `MaxAEOError`，记录 `ret`、`httpStatus`、`traceId`、`uncertain` 和解析后的简短消息。业务分支以错误码为准。默认请求超时 30 秒，有 `wait_seconds` 时至少再留 15 秒。

## 创建与追踪问答

| 方法 | 端点 | 请求参数与返回 |
| --- | --- | --- |
| `platforms()` | [平台清单](https://maxaeo.cn/docs/developers/api/list-platforms/) `/platforms/get` | 无参。返回 `platforms[]` 标识和 `items[]` 详情，含维护中的平台 |
| `submit(params)` | [提交](https://maxaeo.cn/docs/developers/api/submit-task/) `/task/submit` | 必填 `platform` 和 `query`。可选 `priority`、`thinking`、`country`、`monitor_date`、`wait_seconds`。返回任务对象 |
| `get(id)` | [详情](https://maxaeo.cn/docs/developers/api/get-task/) `/task/get` | 只传 `task_id`，最长 64 个字符。返回任务对象 |
| `list(params)` | [列表](https://maxaeo.cn/docs/developers/api/list-tasks/) `/task/key/list` | 可选 `page`、`page_size`、`start_time`、`end_time`、`platform`、`status`、`keyword`。返回 `total`、`page`、`page_size`、`items[]` |
| `cancel(id)` | [取消](https://maxaeo.cn/docs/developers/api/cancel-task/) `/task/cancel` | 只传 `task_id`。返回更新后的任务。只有 `status=canceled` 才算完成取消 |
| `retry(id)` | [重试](https://maxaeo.cn/docs/developers/api/retry-task/) `/task/retry` | 只传 `task_id`。需原任务 `failed` 且 `error_code=crawl_failed`，提交后 7 天内有效。重试沿用原 ID、日期和单价，重新预占 |

### 平台和提交选项

平台详情含 `platform`、`region`（`domestic` 或 `overseas`）、`platform_status`（`normal` 正常、`degraded` 波动、`maintenance` 暂停提交）、`p1_credits` 和 `p2_credits`。统计字段为 `has_stats`、`success_rate`、`p50_duration_seconds`、`sample_count` 和 `stats_updated_at`。样本不足时隐藏成功率和中位耗时。耗时包括排队时间。

[官方平台标识](https://maxaeo.cn/docs/developers/guides/platforms/)会变化，选择器应使用当次平台响应。文档列出的国内平台有 `doubao`、`doubao_app`、`deepseek`、`kimi`、`yuanbao`、`yuanbao_app`、`qianwen`、`qianwen_app`、`wenxin`、`zhipu`、`xunfei`、`metaso`、`xiaohongshu`。海外包括 `chatgpt`、`gemini`、`claude`、`perplexity`、`copilot`、`grok`、`google-ai-mode`、`google-ai-overview`。

- 每次提交一个平台和一个问题，去除两端空白后最多 4096 字符。10 题投放 3 个平台会产生 30 个独立任务。没有批量提交、定时投放、指定模型、联网开关、多轮对话或 Webhook，周期和轮询由本站调度。
- `priority` 为 1 表示 P1 优先，2 表示 P2 标准，省略或 0 使用 P2。两档均没有固定交付时间。每轮预计点数为问题数乘以各平台所选档位单价之和。
- `thinking` 取 JSON 布尔值，默认关闭。实际开启看 `raw_result.thinking`。`country` 是两位字母的海外出口国家代码。这两个选项不加价。
- `monitor_date` 只标记业务日期，默认北京时间当天。可传 YYYY-MM-DD 或带时区的 RFC 3339 时间。`wait_seconds` 在 0–120 秒内，默认立即返回。等待结束时仍可能处于排队或运行中。

### 对账和数据归属

列表只含当前 Key 创建的任务，按创建时间降序，每页默认 20，最多 100。时间窗口左闭右开，单位 Unix 秒。翻页期间保持 `end_time` 不变。`status=pending` 会同时匹配 `queued`、`dispatching`、`pending`。`keyword` 最长 256 字符，以 `task_` 开头时按任务号精确查找，其余按问题子串查询。

每次提交都会建立独立任务。网络中断、超时、提交返回 `ret=-1`、缺少任务号或 HTTP 异常（404 和 405 除外）均可能导致 `uncertain=true`。客户端不会自动重发。按提交前记录的时间与平台检索列表，再核对问题全文、日期、档位和任务归属。无唯一匹配时保留待核对状态。查回任务号后再获取详情。

同一上游用户的不同 Key 可以按 ID 读取或操作彼此的任务。本站必须按本地项目和账号权限查出对应任务 ID，不能让普通成员传入任意上游 ID。共享凭据下的列表和品牌原始数据同样需要做范围控制。

### 任务字段及状态

按[任务对象](https://maxaeo.cn/docs/developers/api/task-object/)和[结果解析说明](https://maxaeo.cn/docs/developers/guides/results/)读取。

| 分组 | 字段及含义 |
| --- | --- |
| 归属与参数 | `task_id`、`platform`、`query`、`monitor_date`、`priority`、`country`、`thinking` |
| 状态与结算 | `status`、`credits`、`error_code`、`error_message`。待执行和执行中为预占，成功为实扣，失败或取消为 0 |
| 时间 | `created_at`、`started_at`、`finished_at`、`updated_at` 使用 Unix 秒，0 代表未记录或尚未发生 |
| 原文与证据 | `answer` 为 Markdown，`share_link` 可能为空，`result_json` 为原始 JSON 字符串，`raw_result` 为结构化对象。列表省略这四项及 `updated_at` |
| 结构化结果 | `taskId`、`platform`、`monitorDate`、`query`、`conversationId`、`messageId`、`success`、`rawContent`、`shareLink`、`error`、`completedAt`、`elapsedMs`、`priority`、`thinking`。执行耗时是毫秒字符串，不含排队。零值字段可省略 |
| `references[]` | `rank`、`title`、`url`、`snippet`、`domain`、`source`、`contentPlatform`、`author`、`publishTime`、`cited`。仅对有效 HTTP(S) 地址提供链接。引用状态分为已引用、搜索到但未引用、平台未标注 |
| `agentSteps[]` | 按 `type` 读取思考的 `content`、`summary`，搜索的 `name`、`queries`、`results[]`（`title`、`url`、`siteName`、`snippet`），工具的 `name`、`args`。覆盖随平台而异 |
| `mediaCards[]` | `type`（`image`、`video`、`product`、`ranking`、`other`）、`platformType`、`anchor` 和 `items[]`。单项可含 `title`、`url`、`imageUrl`、`source`、`author`、`duration`、`price`、`rating`、`publishTime`、`description`，部分链接会过期 |

排队和执行状态包括 `queued`、`dispatching`、`pending`、`running`。约每 15 秒或更长间隔检查一次。P2 可能回到排队状态。只有 `succeeded`、`failed`、`canceled` 表示本次执行结束。中间状态即使带 `dispatch_uncertain`、`retry_uncertain`、`crawler_query_unavailable` 也应继续查询。成功仅代表任务完成，仍需独立核对正文质量、是否涉及目标品牌、是否有可用来源。

## 已有品牌的只读数据

[品牌 REST 接口](https://maxaeo.cn/docs/developers/api/brand-data/)使用 `/brand/{名称}`，调用方式为 `brand(名称, 参数对象)`。各字段见[官方工具参考](https://maxaeo.cn/docs/developers/mcp/tools/)。上游只读接口不能在 MaxAEO 中新建品牌或改动问法。

除首行外均需整数 `brand_id`。表中“日期”指可选的 `start_date`、`end_date`，须同时传入，使用北京时间 YYYY-MM-DD，头尾均含，默认近 7 天，最多 90 天且受套餐保留期限制。日期类接口还可用 `platform` 筛选，平台以品牌返回的 `platforms` 为准。比率为 0–1。

“分页”表示可传 `page_size`（默认 20，最多 50）和 `cursor`。响应含 `items[]`、`total`、`next_cursor`。回包限制 48 KB，判断是否到末页要看游标。翻页时保持凭证和其他参数不变。日期类响应还会返回 `brand_id`、`start_date` 和 `end_date`。

| 名称 | 参数 | 数据 |
| --- | --- | --- |
| `list_brands` | 分页 | 启用中的 `brand_id`、`name`、`website`、`created_at`、`platforms`、`query_count` |
| `get_brand_overview` | 日期 | `mention_rate`、`avg_rank`、相对竞品的 `rank`、`citation_count`。另有 `platforms[]` 中各 `platform` 的 `mention_rate`、`mention_count`、`valid_count` |
| `get_query_trend` | 日期、分页、可选 `query_id` | `query_id`、`question`、`days[]` 中各 `date` 的 `mention_count`、`valid_count` |
| `get_query_answers` | 日期、分页、必填 `query_id` | `answer_id`、`platform`、`date`、`mentioned`、`rank`、`summary`（最多 400 字）、`refs[]`（最多 3 对 `title` 和 `url`） |
| `list_competitors` | 分页，固定近 7 天 | `name`、`configured`、`rank`、`mention_rate`，响应附实际起止日期 |
| `get_citation_sources` | 日期、分页 | 媒体 `name`、`platform`、`citation_count`、`articles[]`（最多 3 篇文章的 `title` 和 `url`） |
| `get_sentiment` | 日期、可选 `query_id` | `positive_count`、`positive_rate`、`neutral_count`、`neutral_rate`、`negative_count`、`negative_rate`、`negative_summaries`（最多 5 条，每条至多 200 字） |
| `list_optimization_actions` | 分页，可选 `run_id`、`platform`、`status`，详情需 `action_id` 和 `run_id` 同传 | `action_id`、`run_id`、`title`、`type`、`status`、`priority`、`summary`。详情还含 `description`、`target_question` |
| `list_content_assets` | 分页 | `asset_id`、`title`、`url`、`status`、`cited_count` |

优化建议状态为 `suggested`、`todo`、`doing`、`published`、`ignored`。内容资产状态包括 `draft`、`published`、`unlinked`、`link_issue`、`record_only`、`waiting_citation`、`stale`、`cited`、`cited_no_brand`。

## 计费、限制与异常

截至核对日，[默认额度](https://maxaeo.cn/docs/developers/guides/rate-limits/)为每账户 500 个准入任务（计 `queued`、`dispatching`、`running`）、滚动 60 秒 120 次提交。准入量不代表同时执行的数量。豆包 App、千问 App、元宝 App 的每日默认提交上限依次为 25、50、100，北京时间零点恢复。各档合计，失败计入，成功取消和原任务重试不另计。品牌读取 9 个接口合计每分钟 60 次，不消耗问答点数。实际以账户控制台为准。详见[计费规则](https://maxaeo.cn/docs/developers/guides/billing/)和[错误码](https://maxaeo.cn/docs/developers/guides/errors/)。

| `ret` | 含义及处理 |
| --- | --- |
| `-1` | 服务暂不可用或本地传输失败。读操作退避后再试，提交先检查 `uncertain` 并对账 |
| `1001`、`1003` | 参数不合规或账户权限异常 |
| `1022`、`1023` | 计费未开通或可用点数不足，停止新提交 |
| `1024`、`1025`、`1037` | 达到准入、提交频率或平台日限额。前两项退避，日限额次日再处理 |
| `1029`、`1030`、`1031`、`1032` | 平台不可用、凭据无效、任务不可访问、任务不满足重试条件 |
| `1049`、`1050`、`1051` | 品牌资源不属于授权账户、套餐无效、数据仍在生成 |
| `1052`、`1053`、`1054` | 品牌读取过频、功能未开放、缺少品牌读取授权 |

离线验证使用 `node --test tests/test-maxaeo.mjs`。测试替换全部 HTTP 调用，不读取真实凭据，不产生线上任务。
