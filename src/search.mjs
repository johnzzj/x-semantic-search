import { mergeCandidates, SearchError, validateOptions } from './model.mjs';
import { XaiClient } from './xai.mjs';
import { XReader } from './reader.mjs';

export async function search(input, { xai = new XaiClient(), reader = new XReader() } = {}) {
  const o = validateOptions(input);
  if (o.mode !== 'keyword') xai.check();
  const result = { schemaVersion: 1, query: o.query, mode: o.mode, retrievedAt: new Date().toISOString(),
    status: 'ok', items: [], runs: [], errors: [], limitations: ['Search coverage is not exhaustive.', 'Relevance is unassessed; reading a source does not establish that it meets all conditions.'] };
  const addError = (provider, e) => result.errors.push({ provider, code: e instanceof SearchError ? e.code : 'unexpected_provider_error' });
  let queries = [o.query];
  if (['expanded', 'hybrid'].includes(o.mode) && o.maxQueries > 1) {
    try {
      const expanded = await xai.expand(o.query, o); queries = expanded.queries;
      result.runs.push({ provider: 'xai', operation: 'expand', queries, usage: expanded.usage });
    } catch (e) {
      addError('xai', e);
      // Do not follow an API failure with another API call to the same provider.
      result.status = 'failed'; return result;
    }
  }
  if (['semantic', 'hybrid'].includes(o.mode)) {
    try {
      const found = await xai.discover(o.query, o);
      result.items.push(...found.items);
      result.runs.push({ provider: 'xai', operation: 'discover', ...found, items: undefined });
    } catch (e) { addError('xai', e); result.status = 'failed'; return result; }
  }
  let readerHalted = false;
  if (o.mode !== 'semantic') {
    for (const query of queries) {
      try {
        const found = await reader.search(query, o);
        result.items.push(...found.items);
        result.runs.push({ provider: 'x-reader', operation: 'search', query, coverage: found.coverage });
        if (found.halt) { readerHalted = true; result.errors.push({ provider: 'x-reader', code: 'reader_reported_error' }); break; }
      } catch (e) { addError('x-reader', e); readerHalted = true; break; }
    }
  }
  result.items = mergeCandidates(result.items);
  let verified = 0;
  if (!readerHalted) {
    for (const item of [...result.items]) {
      if (verified >= o.verify) break;
      if (item.kind !== 'post' || item.evidence !== 'citation_only') continue;
      verified++;
      try { result.items = mergeCandidates([...result.items, await reader.read(item, o)]); }
      catch (e) { addError('x-reader', e); break; }
    }
  }
  result.verificationAttempts = verified;
  result.status = result.errors.length ? (result.items.length ? 'partial' : 'failed') :
    result.runs.some(r => r.coverage && r.coverage.status !== 'complete') ? 'partial' : 'ok';
  return result;
}
