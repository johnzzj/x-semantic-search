import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { candidate, SearchError, sourceFromUrl } from './model.mjs';

export function readerCommand(env = process.env) {
  try {
    const cmd = env.X_READER_COMMAND ? JSON.parse(env.X_READER_COMMAND) :
      [process.execPath, join(homedir(), '.local/share/x-reader-x/node_modules/x-reader/dist/cli/index.js')];
    if (!Array.isArray(cmd) || !cmd.length || cmd.some(x => typeof x !== 'string' || !x)) throw new Error();
    return cmd;
  } catch { throw new SearchError('invalid_X_READER_COMMAND'); }
}

export function runReader(argv, timeoutMs, command = readerCommand()) {
  return new Promise((resolve, reject) => {
    execFile(command[0], [...command.slice(1), ...argv], { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, shell: false }, (error, stdout) => {
      let data;
      try { data = JSON.parse(stdout); } catch { reject(new SearchError(error ? 'reader_process_failed' : 'reader_invalid_json')); return; }
      // A nonzero exit may still carry valuable partial pages.
      if (error && (!Array.isArray(data.items) || !data.coverage)) { reject(new SearchError('reader_process_failed')); return; }
      resolve({ data, failed: Boolean(error) });
    });
  });
}

export function normalizeTweet(tweet, origin, evidence = 'search_returned') {
  if (typeof tweet?.id !== 'string' || !/^\d+$/.test(tweet.id) || typeof tweet.text !== 'string') throw new SearchError('reader_invalid_tweet');
  return candidate(sourceFromUrl(`https://x.com/i/web/status/${tweet.id}`), origin,
    { text: tweet.text, author: tweet.author?.username ?? null, createdAt: tweet.createdAt ?? null, evidence });
}

export class XReader {
  constructor({ run = runReader } = {}) { this.run = run; }
  async search(query, o) {
    const effective = [query, o.from && `since:${o.from}`, o.to && `until:${o.to}`].filter(Boolean).join(' ');
    const { data, failed } = await this.run(['--timeout', String(o.timeoutMs), 'search', effective,
      '-n', String(o.count), '--max-pages', String(o.maxPages), '--coverage', '--format', 'json'], o.timeoutMs + 2000);
    if (!Array.isArray(data.items) || !data.coverage) throw new SearchError('reader_missing_coverage');
    const items = []; let malformedItems = 0;
    for (const t of data.items) {
      try { items.push(normalizeTweet(t, { provider: 'x-reader', query: effective })); } catch { malformedItems++; }
    }
    const c = data.coverage;
    const failedChannel = failed || Boolean(c.errors?.length) || ['error', 'failed'].includes(c.status);
    return { items, halt: failedChannel, coverage: {
      status: failedChannel || malformedItems ? 'partial' : (['complete', 'limit', 'partial'].includes(c.status) ? c.status : 'unknown'),
      scope: 'accessible_response_only', pages: c.pages ?? null, uniqueItems: items.length,
      hasMore: typeof c.hasMore === 'boolean' ? c.hasMore : null,
      stopReason: failedChannel ? 'reader_reported_error' : c.stopReason ?? 'unknown',
      errorCount: c.errors?.length ?? 0, malformedItems,
    } };
  }
  async read(item, o) {
    if (item.kind !== 'post') return item;
    const { data } = await this.run(['--timeout', String(o.timeoutMs), 'read', item.url, '--format', 'json'], o.timeoutMs + 2000);
    if (data.id !== item.id) throw new SearchError('reader_id_mismatch');
    return normalizeTweet(data, { provider: 'x-reader', operation: 'read', url: item.url }, 'source_read');
  }
}
