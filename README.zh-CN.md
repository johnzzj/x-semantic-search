# x-semantic-search

[English](README.md) · 简体中文

**用自然语言搜索 X 上的公开帖子，基于 xAI Grok API 与 X Search，每条结果都可以追溯到来源。**

这是一个命令行工具和 JavaScript 库。它通过 xAI Responses API 调用 `x_search`，也可再叠加上本地 x-reader 的关键词搜索，并将重复帖子合并，同时保留每条发现路径。

- 结构化的 X 引用会作为来源保留。模型写的摘要单独放在 `modelSummary` 里，不当作原文。
- 每条结果记录发现路径（`origins`），以及手头有多少原文：`citation_only`、`search_returned` 或 `source_read`。
- 零运行时依赖。需要 Node.js 22 或以上。16 个离线测试。

## 快速开始

```sh
cp .env.example .env
# 填写 XAI_API_KEY，以及支持 x_search 的 XAI_MODEL。
node src/cli.mjs doctor
node --env-file=.env src/cli.mjs search 'open source astronomy' --mode semantic
```

`doctor` 只检查配置是否存在，不会发网络请求。调用 xAI API 可能产生费用。

## 示例运行

这是一次针对 `open source astronomy`、调用 xAI X Search 的线上 `semantic` 运行：

![一次线上 semantic 搜索 open source astronomy 的终端输出，JSON 结果中引用了 GitHub 相关帖子](docs/assets/semantic-run.png)

这次运行里的条目是 `citation_only`，`text` 为 `null`；加上 `--verify N` 才会去读取原文。输出末尾包含 xAI 的 `server_side_tool_usage_details`（`x_search_calls`、`x_posts_fetched`）。

## 关键词与混合搜索

关键词搜索需要安装支持 `search --coverage` 的 x-reader。默认路径是 `~/.local/share/x-reader-x/node_modules/x-reader/dist/cli/index.js`。其他安装位置可用 `X_READER_COMMAND` 指定，格式为 JSON 参数数组。

```sh
node src/cli.mjs search 'open source astronomy' --mode keyword --count 10
node --env-file=.env src/cli.mjs search 'open source astronomy' --mode hybrid --verify 3
```

`--verify 3` 会补读最多三条只有引用的帖子原文。

## 搜索模式

| 模式 | 搜索方式 | 所需配置 |
| --- | --- | --- |
| `keyword` | 用原查询执行关键词搜索 | x-reader |
| `expanded` | 由模型生成短查询，用原查询和扩展词分别搜索 | xAI、x-reader |
| `semantic` | 调用 xAI X Search，从结构化引用提取 X 来源 | xAI |
| `hybrid` | 合并查询扩展、关键词搜索和 xAI X Search 的结果 | xAI、x-reader |

默认模式为 `hybrid`。用 `--from`、`--to` 限定发现日期，用 `--max-queries`、`--max-pages` 和 `--max-turns` 控制搜索规模。完整参数见 `--help`。

## 读取结果

- `items` 包含来源链接、可取得的正文，以及发现路径 `origins`。
- `modelSummary` 是 xAI 模型写的摘要，与原文分开存放。实际观察到的工具调用见 `observedTools` 和 `semanticSearchObserved`。
- `status` 可能为 `ok`、`partial` 或 `failed`。出现 `partial` 时，可以继续使用已取得的结果，并查看 `errors` 和各路 `coverage`。

结果按发现顺序排列，相关性由使用者判断。CLI 把 JSON 写到标准输出，不会自动存盘。私人查询和结果请放在 Git 已忽略的 `local/`、`results/` 或 `reports/` 目录。

## 现状

**已完成。** 命令行与库接口、四种搜索模式、16 个离线测试。没有第三方运行时依赖。已用线上 xAI X Search 完成一次 `semantic` 运行验证。

**限制。** 还没有在线召回评测。输出不对相关性打分。

**下一步。**

1. 冻结一小批带标注的问题，比较 `keyword`、`expanded`、`semantic` 和 `hybrid`（已知集合召回、各路独有来源）。
2. 增加独立的证据判断层，根据原文标记支持、反证或未知，不以模型摘要代替证据。

实现说明见 [设计文档](docs/design.md)。

## 在 JavaScript 中使用

```js
import { search } from './src/search.mjs';

const { status, items } = await search({
  query: 'open source astronomy',
  mode: 'semantic',
});
```

运行 `npm test` 可执行全部 16 个离线测试。

## 许可证

采用 MIT 许可证，见 [LICENSE](LICENSE)。
