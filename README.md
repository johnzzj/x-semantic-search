# x-semantic-search

English · [简体中文](README.zh-CN.md)

**Natural-language search over public posts on X, built on the xAI Grok API and X Search, with every result traceable to its source.**

A command-line tool and JavaScript library. It calls the xAI Responses API with the `x_search` tool, optionally combines that with local x-reader keyword search, and merges duplicate posts while keeping each discovery path.

- Structured X citations are kept as sources. The model's written summary is stored separately in `modelSummary` and is not treated as source text.
- Each item records how it was found (`origins`) and how much of the original post is in hand (`citation_only`, `search_returned`, or `source_read`).
- Zero runtime dependencies. Node.js 22 or later. 16 offline tests.

## Quick start

```sh
cp .env.example .env
# Set XAI_API_KEY and XAI_MODEL to a model that supports x_search.
node src/cli.mjs doctor
node --env-file=.env src/cli.mjs search 'open source astronomy' --mode semantic
```

`doctor` only checks that configuration is present; it makes no network requests. xAI API calls may incur charges.

## Example run

This is a live `semantic` run against xAI X Search for `open source astronomy`:

![Terminal output of a live semantic search for open source astronomy, showing JSON items that cite GitHub posts](docs/assets/semantic-run.png)

Items in this run are `citation_only` with `text: null` until `--verify N` reads the source text. The end of the output includes xAI's `server_side_tool_usage_details` (`x_search_calls`, `x_posts_fetched`).

## Keyword and hybrid search

Keyword search needs an x-reader install that supports `search --coverage`. The default path is `~/.local/share/x-reader-x/node_modules/x-reader/dist/cli/index.js`. For a different install, set `X_READER_COMMAND` to a JSON array of the command and its arguments.

```sh
node src/cli.mjs search 'open source astronomy' --mode keyword --count 10
node --env-file=.env src/cli.mjs search 'open source astronomy' --mode hybrid --verify 3
```

`--verify 3` fetches the original text of up to three citation-only posts.

## Search modes

| Mode | How it searches | Requires |
| --- | --- | --- |
| `keyword` | Runs the original query as a keyword search | x-reader |
| `expanded` | Runs keyword searches for the original query and model-generated variants | xAI and x-reader |
| `semantic` | Calls xAI X Search and extracts X sources from structured citations | xAI |
| `hybrid` | Combines query expansion, keyword search, and xAI X Search | xAI and x-reader |

The default is `hybrid`. Use `--from` and `--to` for the discovery date range, and `--max-queries`, `--max-pages`, and `--max-turns` to bound search scope. See `--help` for all options.

## Reading the results

- `items` holds source links, post text when available, and discovery paths in `origins`.
- `modelSummary` is the xAI model write-up, kept separate from source text. `observedTools` and `semanticSearchObserved` record the tool calls xAI reported.
- `status` is `ok`, `partial`, or `failed`. On `partial`, inspect `errors` and each run's `coverage` alongside any results already collected.

Results appear in discovery order; relevance is left for you to judge. The CLI writes JSON to stdout and does not save files. Keep private queries and output in the Git-ignored `local/`, `results/`, or `reports/` directories.

## Status

**Now.** CLI and library, four search modes, and 16 offline tests. No third-party runtime dependencies. A live `semantic` run against xAI X Search has been verified.

**Limits.** There is no online recall evaluation yet. The output does not score relevance.

**Next.**

1. Freeze a small labeled question set and compare `keyword`, `expanded`, `semantic`, and `hybrid` (known-set recall and unique sources).
2. Add an independent evidence layer that can mark support, contradiction, or unknown from source text, without treating the model summary as evidence.

Implementation notes are in the [design document (Chinese)](docs/design.md).

## JavaScript usage

```js
import { search } from './src/search.mjs';

const { status, items } = await search({
  query: 'open source astronomy',
  mode: 'semantic',
});
```

Run `npm test` for the 16 offline tests.

## License

MIT. See [LICENSE](LICENSE).
