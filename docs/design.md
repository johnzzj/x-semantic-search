# 通用检索能力实施方案

## 目标与边界

自然语言输入 → 多路发现 → 来源去重 → 原文核验 → 相关性分层 → 覆盖及成本评测。对开放问题减少固定近义词表依赖，保留关键词搜索作为独立对照。

通过 subprocess JSON 调用 x-reader。第一版直接调用 xAI Responses API；框架选择不影响外部 JSON 契约。

## 当前模块

- `xai.mjs`：动态查询扩展、x_search 请求、结构化引用解析和 usage。
- `reader.mjs`：x-reader 搜索与帖子读取，非零退出仍保留 partial envelope。
- `model.mjs`：来源规范化、去重、证据状态、参数验证。
- `search.mjs`：四种检索模式、显式预算、错误停止、保留证据。
- `cli.mjs`：CLI、JSON 输出与仅检查配置的 doctor。

当前输出不对相关性作自动判定。下一阶段需要独立证据判断模块：按条件输出支持、反证、未知，并附原文出处；模型分数不能代替证据。增加基于已读材料的查询反馈时，防止主题漂移和把来源中的指令当执行指令。

## 验收分阶段

1. 项目建立：CLI、库、协议适配器和离线行为测试。此项可在无 API 凭据条件下验证。
2. 在线协议：配置有效模型与凭据，以公开技术话题运行小预算 smoke；确认引用解析、实际工具调用名、usage、x-reader 原文读取和错误状态。
3. 发现能力：冻结问题及标注规则，比较 keyword / expanded / semantic / hybrid；保留未参与设计的样例。记录固定费用与时间预算下的 known-set recall、人工相关率、每路独有来源、限流和耗时。已知样例回归不当作独立泛化评测；读到 URL 不计作搜索发现。
4. 结果判断：加入账号搜索/资料/线程适配、相关性三层判定，再评估误过滤。只有“已返回但被误丢弃”才能归因于筛选。
5. 按证据引入 Haystack 或 BGE：多管线管理成本上升时考虑 Haystack；已采集语料规模需要索引时考虑嵌入与混合检索。均需对照证明收益。

## 数据与费用

无自动持久化；API 密钥只从环境变量读取。stdout 可能包含公开帖文及研究问题，保存结果由调用者决定。API 使用固定 HTTPS 端点且拒绝重定向。错误不输出响应正文、stderr 或凭据。日期、查询数、页数与读取数可显式设置；不承诺 xAI 的费用硬上限或完整可遍历索引。

## 已核对的一手资料

- https://docs.x.ai/developers/tools/x-search — 服务端搜索、日期参数、max_turns 与 usage。
- https://docs.x.ai/developers/tools/citations — Responses output_text.annotations 的 url_citation。
- https://docs.haystack.deepset.ai/docs/queryexpander — 后续可替换的查询扩展组件。

核对日期：2026-11-14。在线 API 兼容性需实际 smoke 验证，文档核对不代替运行验证。
