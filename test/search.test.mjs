import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceFromUrl, candidate, mergeCandidates, validateOptions, SearchError } from '../src/model.mjs';
import { XaiClient, parseDiscovery } from '../src/xai.mjs';
import { XReader, runReader } from '../src/reader.mjs';
import { search } from '../src/search.mjs';

const options = validateOptions({ query: 'fixture-original', mode: 'hybrid' });
const source = id => sourceFromUrl(`https://x.com/example/status/${id}`);
const hit = id => candidate(source(id), { provider: 'x-reader', query: 'fixture-original' }, { text: 'Synthetic fixture post', evidence: 'search_returned' });
const response = (text, more = {}) => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }], ...more });

test('canonical source IDs merge changed handles and tracking parameters', () => {
  assert.equal(sourceFromUrl('https://twitter.com/old/status/123?s=20').key, sourceFromUrl('https://x.com/new/status/123').key);
  assert.equal(sourceFromUrl('https://x.com/fixture_profile').key, 'profile:fixture_profile');
});

test('non-X hosts, search pages and embedded credentials are not source candidates', () => {
  for (const url of ['https://x.com.evil.test/a/status/1', 'https://x.com/search?q=a', 'https://user:pass@x.com/a/status/1', 'http://x.com/a/status/1']) assert.equal(sourceFromUrl(url), null);
});

test('only structured citations count, generated prose URLs do not', () => {
  const data = response('A fabricated link https://x.com/fake/status/999');
  data.output[0].content[0].annotations = [{ type: 'url_citation', url: 'https://x.com/demo/status/123' }];
  data.output.push({ type: 'custom_tool_call', name: 'x_semantic_search' });
  const r = parseDiscovery(data, 'fixture-original');
  assert.deepEqual(r.items.map(x => x.id), ['123']);
  assert.equal(r.items[0].text, null);
  assert.equal(r.items[0].evidence, 'citation_only');
  assert.equal(r.semanticSearchObserved, true);
  assert.equal(r.coverage.status, 'partial');
});

test('semantic mode does not falsely assert semantic tool invocation', () => {
  assert.equal(parseDiscovery(response('No sources'), 'q').semanticSearchObserved, false);
});

test('reading a citation enriches evidence and preserves both origins', () => {
  const a = candidate(source('123'), { provider: 'xai' });
  const b = { ...hit('123'), evidence: 'source_read' };
  const result = mergeCandidates([a, b]);
  assert.equal(result.length, 1); assert.equal(result[0].origins.length, 2);
  assert.equal(result[0].evidence, 'source_read');
  assert.equal(result[0].relevance, 'unassessed');
});

test('invalid dates and budgets fail before requests', () => {
  for (const extra of [{ from: '2026-02-30' }, { from: '2026-01-02', to: '2026-01-01' }, { maxQueries: 0 }, { verify: -1 }, { count: Infinity }]) {
    assert.throws(() => validateOptions({ query: 'q', ...extra }), SearchError);
  }
});

test('request uses fixed HTTPS endpoint, no redirect, explicit model, and bounded turns', async () => {
  let body;
  const c = new XaiClient({ apiKey: 'test-secret', model: 'test-model', fetchImpl: async (url, opts) => {
    assert.equal(url, 'https://api.x.ai/v1/responses'); assert.equal(opts.redirect, 'error');
    body = JSON.parse(opts.body); return { ok: true, json: async () => response('') };
  } });
  await c.discover('fixture-original', { ...options, from: '2026-01-01', to: '2026-02-01' });
  assert.equal(body.max_turns, 2); assert.equal(body.store, false);
  assert.deepEqual(body.tools, [{ type: 'x_search', from_date: '2026-01-01', to_date: '2026-02-01' }]);
});

test('HTTP errors expose a code, not response contents or credentials, without retry', async () => {
  let calls = 0;
  const c = new XaiClient({ apiKey: 'secret', model: 'test', fetchImpl: async () => {
    calls++; return { ok: false, status: 429, json: async () => ({ secret: 'do not expose' }) };
  } });
  await assert.rejects(c.discover('q', options), { message: 'xai_http_429' }); assert.equal(calls, 1);
});

test('query expansion preserves original and rejects narrowing operators', async () => {
  const c = new XaiClient({ apiKey: 'test', model: 'test', fetchImpl: async () => ({ ok: true,
    json: async () => response(JSON.stringify({ queries: ['from:known', 'fixture-variant-a', 'fixture-variant-a', 'fixture-variant-b'] })) }) });
  const r = await c.expand('fixture-original', options);
  assert.deepEqual(r.queries, ['fixture-original', 'fixture-variant-a', 'fixture-variant-b']);
});

test('reader passes query as one argument and appends only explicit date constraints', async () => {
  let argv;
  const reader = new XReader({ run: async args => { argv = args; return { data: { items: [], coverage: { status: 'complete', hasMore: false } }, failed: false }; } });
  await reader.search('$(touch /tmp/should-not-run) fixture-original', { ...options, from: '2026-01-01' });
  assert.equal(argv[3], '$(touch /tmp/should-not-run) fixture-original since:2026-01-01');
});

test('nonzero CLI exit retains partial coverage envelope', async () => {
  const data = { items: [{ id: '1', text: 'fixture-original' }], coverage: { status: 'partial', errors: ['rate limited'] } };
  const r = await runReader([], 2000, [process.execPath, '-e', `process.stdout.write(${JSON.stringify(JSON.stringify(data))});process.exitCode=1;`]);
  assert.equal(r.failed, true); assert.equal(r.data.items.length, 1);
});

test('reader rejects source ID mismatch during verification', async () => {
  const reader = new XReader({ run: async () => ({ data: { id: '999', text: 'different source' } }) });
  await assert.rejects(reader.read(hit('123'), options), { message: 'reader_id_mismatch' });
});

test('hybrid merges retrieval routes and verification does not count as discovery', async () => {
  const xai = { check() {}, expand: async () => ({ queries: ['q', 'alternate'] }),
    discover: async () => ({ items: [candidate(source('1'), { provider: 'xai' }), candidate(source('2'), { provider: 'xai' })], coverage: { status: 'partial' } }) };
  const reader = { search: async () => ({ items: [hit('1')], coverage: { status: 'complete' } }),
    read: async item => ({ ...hit(item.id), evidence: 'source_read' }) };
  const r = await search({ query: 'q', verify: 1 }, { xai, reader });
  assert.equal(r.items.length, 2); assert.equal(r.verificationAttempts, 1);
  assert.equal(r.items.find(x => x.id === '2').evidence, 'source_read');
  assert.equal(r.status, 'partial');
});

test('reader partial errors preserve results and halt further searches and reads', async () => {
  let calls = 0;
  const xai = { check() {}, expand: async () => ({ queries: ['q', 'alternate'] }) };
  const reader = { search: async () => { calls++; return { items: [hit('1')], halt: true, coverage: { status: 'partial' } }; }, read: async () => { throw new Error('must not run'); } };
  const r = await search({ query: 'q', mode: 'expanded', verify: 2 }, { xai, reader });
  assert.equal(calls, 1); assert.equal(r.items.length, 1); assert.equal(r.status, 'partial');
});

test('expansion failure is explicit and does not silently downgrade to original query', async () => {
  const xai = { check() {}, expand: async () => { throw new SearchError('xai_http_429'); }, discover: async () => { throw new Error('must not run'); } };
  const r = await search({ query: 'q' }, { xai, reader: {} });
  assert.equal(r.status, 'failed'); assert.equal(r.errors[0].code, 'xai_http_429');
});

test('keyword baseline needs no xAI configuration', async () => {
  const r = await search({ query: 'fixture-original', mode: 'keyword' }, { xai: { check() { throw new Error(); } },
    reader: { search: async () => ({ items: [], coverage: { status: 'complete' } }) } });
  assert.equal(r.status, 'ok'); assert.equal(r.items.length, 0);
});
