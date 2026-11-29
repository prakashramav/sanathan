'use strict';

/**
 * Shared polite HTTP/MediaWiki/Archive.org client helper for canonical ingestion caching.
 */
const fs = require('fs');

const DEFAULT_HEADERS = {
  'User-Agent': 'SanatanaDharmaLibraryBot/1.0 (https://github.com/prakashramav/sanathan)',
  'Api-User-Agent': 'SanatanaDharmaLibraryBot/1.0 (https://github.com/prakashramav/sanathan)',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isNetworkUnavailable(err) {
  return ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(err?.cause?.code || err?.code);
}

async function fetchWithRetry(url, { asJson = true, timeoutMs = 45000, postParams = null, paceMs = 220 } = {}) {
  const maxAttempts = asJson ? 5 : 4;
  for (let i = 0; i < maxAttempts; i++) {
    await sleep(paceMs);
    try {
      const opts = { signal: AbortSignal.timeout(timeoutMs), headers: DEFAULT_HEADERS };
      if (postParams) {
        opts.method = 'POST';
        opts.body = new URLSearchParams(postParams);
      }
      const res = await fetch(url, opts);
      if (res.status === 429 || res.status >= 500) {
        await sleep(2500 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return asJson ? await res.json() : await res.text();
    } catch (err) {
      if (isNetworkUnavailable(err) || i === maxAttempts - 1) throw err;
      await sleep(2000 * (i + 1));
    }
  }
}

async function getAllPagesByPrefix(host, prefix) {
  const titles = [];
  let apcontinue = '';
  do {
    const params = {
      action: 'query',
      list: 'allpages',
      apprefix: prefix,
      aplimit: '500',
      apnamespace: '0',
      format: 'json',
    };
    if (apcontinue) params.apcontinue = apcontinue;
    const data = await fetchWithRetry(`https://${host}/w/api.php`, { postParams: params, timeoutMs: 30000 });
    for (const p of data.query?.allpages || []) titles.push(p.title);
    apcontinue = data.continue?.apcontinue || '';
  } while (apcontinue);
  return titles;
}

async function fetchWikiPagesBatched(host, titles, batchSize = 20) {
  const byRequestedTitle = new Map();
  const singleFallback = [];

  for (let i = 0; i < titles.length; i += batchSize) {
    const chunk = titles.slice(i, i + batchSize);
    const data = await fetchWithRetry(`https://${host}/w/api.php`, {
      timeoutMs: 45000,
      postParams: {
        action: 'query',
        prop: 'revisions',
        rvprop: 'content|ids',
        rvslots: 'main',
        redirects: '1',
        titles: chunk.join('|'),
        format: 'json',
      },
    });

    const normalizedMap = new Map((data.query?.normalized || []).map((n) => [n.to, n.from]));
    const redirectMap = new Map((data.query?.redirects || []).map((r) => [r.to, r.from]));

    for (const p of Object.values(data.query?.pages || {})) {
      if (p.missing !== undefined || !p.revisions?.[0]) continue;
      const rev = p.revisions[0];
      const wikitext = rev.slots?.main?.['*'] ?? rev['*'] ?? '';
      const entry = { title: p.title, pageid: p.pageid, revid: rev.revid, wikitext };
      byRequestedTitle.set(p.title, entry);
      const fromRedir = redirectMap.get(p.title);
      if (fromRedir) byRequestedTitle.set(fromRedir, { ...entry, title: fromRedir, resolvedTitle: p.title });
      const fromNorm = normalizedMap.get(p.title);
      if (fromNorm) byRequestedTitle.set(fromNorm, { ...entry, title: fromNorm, resolvedTitle: p.title });
    }

    for (const t of chunk) {
      if (!byRequestedTitle.has(t)) singleFallback.push(t);
    }
  }

  for (const t of singleFallback) {
    const data = await fetchWithRetry(`https://${host}/w/api.php`, {
      timeoutMs: 30000,
      postParams: {
        action: 'query',
        prop: 'revisions',
        rvprop: 'content|ids',
        rvslots: 'main',
        redirects: '1',
        titles: t,
        format: 'json',
      },
    });
    for (const p of Object.values(data.query?.pages || {})) {
      if (p.missing !== undefined || !p.revisions?.[0]) continue;
      const rev = p.revisions[0];
      const wikitext = rev.slots?.main?.['*'] ?? rev['*'] ?? '';
      byRequestedTitle.set(t, { title: t, resolvedTitle: p.title, pageid: p.pageid, revid: rev.revid, wikitext });
    }
  }

  return titles.map((t) => byRequestedTitle.get(t)).filter(Boolean);
}

async function downloadArchiveDjvuText(archiveId, outFile, refresh = false) {
  if (!refresh && fs.existsSync(outFile) && fs.statSync(outFile).size > 2000) {
    return { skipped: true, bytes: fs.statSync(outFile).size };
  }
  const meta = await fetchWithRetry(`https://archive.org/metadata/${archiveId}`, { timeoutMs: 25000 });
  const txtCandidates = (meta.files || [])
    .filter((f) => /_djvu\.txt$|\.txt$/i.test(f.name) && !/_meta\.txt$/i.test(f.name))
    .sort((a, b) => Number(b.size || 0) - Number(a.size || 0));
  if (!txtCandidates[0]) throw new Error(`No _djvu.txt found for Archive item ${archiveId}`);
  const txt = await fetchWithRetry(
    `https://archive.org/download/${archiveId}/${encodeURIComponent(txtCandidates[0].name)}`,
    { asJson: false, timeoutMs: 120000, paceMs: 300 }
  );
  fs.writeFileSync(outFile, txt, 'utf8');
  return { skipped: false, bytes: Buffer.byteLength(txt) };
}

module.exports = {
  fetchWithRetry,
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
  downloadArchiveDjvuText,
};
