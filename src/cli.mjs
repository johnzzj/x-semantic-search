#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { access } from 'node:fs/promises';
import { search } from './search.mjs';
import { readerCommand } from './reader.mjs';
import { DEFAULT_TIMEOUT_MS, SearchError } from './model.mjs';

const help = `x-semantic-search — general public-source research on X

node src/cli.mjs doctor
node src/cli.mjs search "自然语言问题" [options]

--mode keyword|expanded|semantic|hybrid   default: hybrid
--count N          per keyword query (1..100, default 20); advisory to xAI
--max-queries N    includes original query (1..20, default 3)
--max-pages N      per reader query (1..100, default 1)
--max-turns N      xAI search turns (1..10, default 2), not a dollar cap
--verify N         read up to N citation-only posts (default 0)
--from YYYY-MM-DD  inclusive UTC date
--to YYYY-MM-DD    exclusive UTC date
--timeout-ms N    per request (default ${DEFAULT_TIMEOUT_MS})

JSON is written to stdout; no files are saved automatically.
expanded/semantic/hybrid require XAI_API_KEY and XAI_MODEL.
API modes incur provider charges. keyword uses only local x-reader.
Exit 0: usable response (may be partial); exit 2: failed request/configuration.
`;

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, mode: { type: 'string' }, count: { type: 'string' },
    'max-queries': { type: 'string' }, 'max-pages': { type: 'string' }, 'max-turns': { type: 'string' },
    verify: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, 'timeout-ms': { type: 'string' },
  } });
  if (values.help || !positionals.length) console.log(help);
  else if (positionals[0] === 'doctor') {
    const cmd = readerCommand();
    const script = cmd.find(x => /\.(?:mjs|js)$/.test(x));
    let scriptExists = null;
    if (script) { try { await access(script); scriptExists = true; } catch { scriptExists = false; } }
    console.log(JSON.stringify({ node: process.version, xaiApiKeyConfigured: Boolean(process.env.XAI_API_KEY),
      xaiModelConfigured: Boolean(process.env.XAI_MODEL), readerScriptExists: scriptExists,
      note: 'Configuration presence only; no network, login, or model availability tested.' }, null, 2));
  } else if (positionals[0] === 'search' && positionals.length === 2) {
    const o = { query: positionals[1] };
    const names = { 'max-queries': 'maxQueries', 'max-pages': 'maxPages', 'max-turns': 'maxTurns', 'timeout-ms': 'timeoutMs' };
    for (const [key, value] of Object.entries(values)) {
      if (key === 'help') continue;
      o[names[key] ?? key] = ['mode', 'from', 'to'].includes(key) ? value : Number(value);
    }
    const result = await search(o); console.log(JSON.stringify(result, null, 2));
    if (result.status === 'failed') process.exitCode = 2;
  } else throw new SearchError('invalid_command');
} catch (e) {
  console.error(JSON.stringify({ error: e instanceof SearchError ? e.code : 'invalid_arguments_or_internal_error' }));
  process.exitCode = 2;
}
