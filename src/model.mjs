export const DEFAULT_TIMEOUT_MS = 90_000;

export class SearchError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export function sourceFromUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.port ||
        !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(u.hostname)) return null;
    const post = u.pathname.match(/^\/(?:[A-Za-z0-9_]+\/status|i\/web\/status)\/(\d+)\/?$/);
    if (post) return { key: `post:${post[1]}`, kind: 'post', id: post[1], url: `https://x.com/i/web/status/${post[1]}` };
    const profile = u.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
    const reserved = ['home', 'search', 'explore', 'settings', 'notifications', 'messages', 'i', 'intent', 'compose', 'login', 'logout', 'signup', 'tos', 'privacy'];
    if (profile && !reserved.includes(profile[1].toLowerCase())) {
      const handle = profile[1].toLowerCase();
      return { key: `profile:${handle}`, kind: 'profile', handle, url: `https://x.com/${handle}` };
    }
  } catch { /* Invalid citations are not evidence. */ }
  return null;
}

export function candidate(source, origin, fields = {}) {
  return { ...source, text: null, evidence: 'citation_only', relevance: 'unassessed', origins: [origin], ...fields };
}

export function mergeCandidates(items) {
  const merged = new Map();
  for (const item of items) {
    const old = merged.get(item.key);
    if (!old) { merged.set(item.key, { ...item, origins: [...item.origins] }); continue; }
    const origins = [...old.origins, ...item.origins];
    if (item.evidence === 'source_read' || (old.evidence === 'citation_only' && item.text !== null)) Object.assign(old, item);
    old.origins = [...new Map(origins.map(o => [JSON.stringify(o), o])).values()];
  }
  return [...merged.values()];
}

export function validateOptions(input) {
  const o = { mode: 'hybrid', count: 20, maxPages: 1, maxQueries: 3, maxTurns: 2, verify: 0, timeoutMs: DEFAULT_TIMEOUT_MS, ...input };
  if (typeof o.query !== 'string' || !o.query.trim() || o.query.length > 8000) throw new SearchError('invalid_query');
  if (!['keyword', 'expanded', 'semantic', 'hybrid'].includes(o.mode)) throw new SearchError('invalid_mode');
  for (const [key, min, max] of [['count', 1, 100], ['maxPages', 1, 100], ['maxQueries', 1, 20], ['maxTurns', 1, 10], ['verify', 0, 100], ['timeoutMs', 1000, 300000]]) {
    if (!Number.isInteger(o[key]) || o[key] < min || o[key] > max) throw new SearchError(`invalid_${key}`);
  }
  for (const key of ['from', 'to']) {
    if (o[key] !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(o[key]) ||
      !Number.isFinite(Date.parse(o[key])) || new Date(o[key]).toISOString().slice(0, 10) !== o[key])) throw new SearchError(`invalid_${key}`);
  }
  if (o.from && o.to && o.from >= o.to) throw new SearchError('invalid_date_range');
  return o;
}
