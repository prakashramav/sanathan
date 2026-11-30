/**
 * cacheRemainingCanonSources.js
 *
 * Politely downloads and locally caches into backend/storage/pilots/cache/remaining_canon/:
 *   1) sa_<key>.json             - Clean CC-BY-SA-4.0 Sanskrit from sa.wikisource.org (78 treatises)
 *   2) en_<archiveId>.txt        - Verified Pre-1929 Public Domain Archive.org English volumes
 *   3) enws_<wikiTitle>.json     - Verified PD English Wikisource texts (Ashtavakra Gita - John Richards)
 *   4) te_<key>.json             - Verified proofread Telugu pages (te.wikisource.org Niti Chandrika)
 *   5) hi_<key>.json             - Verified proofread PD-India Hindi pages (hi.wikisource.org Dwivedi)
 *
 * Strictly enforces license guardrails: throws if any cached page contains
 * Muktabodha CC BY-NC 4.0, GRETIL, or non-commercial restrictions.
 *
 * Usage:
 *   node scripts/cacheRemainingCanonSources.js [--refresh] [--only=satapatha_brahmana,charaka_samhita]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { REMAINING_CANON_CATALOG } = require('./lib/remainingCanonCatalog');
const {
  fetchWithRetry,
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/remaining_canon');

const FORBIDDEN_LICENSE_RE =
  /MUKTABODHA|muktalib|BY-NC\s*4\.0|by-nc|gretil\.sub\.uni-goettingen|non-commercial|noncommercial/i;

function assertCleanLicense(key, pages) {
  for (const p of pages) {
    const wt = p.wikitext || '';
    const match = wt.match(FORBIDDEN_LICENSE_RE);
    if (match) {
      throw new Error(
        `LICENSE GUARDRAIL VIOLATION in ${key} page "${p.title}": matched "${match[0]}"`
      );
    }
  }
}

async function getPageNamespaceId(host) {
  const data = await fetchWithRetry(`https://${host}/w/api.php`, {
    timeoutMs: 30000,
    postParams: { action: 'query', meta: 'siteinfo', siprop: 'namespaces', format: 'json' },
  });
  for (const [id, info] of Object.entries(data.query?.namespaces || {})) {
    if (info.canonical === 'Page') return String(id);
  }
  return '104';
}

async function getAllPagesInNamespace(host, nsId, prefix) {
  const titles = [];
  let apcontinue = '';
  do {
    const params = {
      action: 'query',
      list: 'allpages',
      apprefix: prefix,
      apnamespace: String(nsId),
      aplimit: '500',
      format: 'json',
    };
    if (apcontinue) params.apcontinue = apcontinue;
    const data = await fetchWithRetry(`https://${host}/w/api.php`, { postParams: params, timeoutMs: 30000 });
    for (const p of data.query?.allpages || []) titles.push(p.title);
    apcontinue = data.continue?.apcontinue || '';
  } while (apcontinue);
  return titles;
}

function numericPageSort(a, b) {
  const toAscii = (s) => s.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
  const na = Number((toAscii(a).match(/\/(\d+)$/) || [])[1] || 0);
  const nb = Number((toAscii(b).match(/\/(\d+)$/) || [])[1] || 0);
  return na - nb || a.localeCompare(b);
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

function htmlToCleanSanskritText(html) {
  let body = String(html || '');
  const idx = body.indexOf('<div class="prp-pages-output"');
  if (idx !== -1) body = body.slice(idx);
  body = body
    .replace(/<div id="ws-data"[\s\S]*?<\/div>/gi, '')
    .replace(/<table[\s\S]*?<\/table>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<span[^>]*class="pagenum"[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<span[^>]*class="mw-editsection"[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  body = decodeHtmlEntities(body)
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return body;
}

function resolveLinks(rootTitle, wikitext, entry = {}) {
  const seen = new Set();
  const out = [];
  let body = String(wikitext || '')
    .replace(/\{\{\s*header[\s\S]*?\n\}\}/gi, '')
    .replace(/\[\[(?:वर्गः|Category):[^\]]+\]\]/gi, '');
  const seeAlsoIdx = body.search(/==\s*(?:संबंधित कड़ियाँ|सम्बद्ध|बाह्यसम्पर्क|बाहरी कड़ियाँ|अन्यत्र|See also|External links)/i);
  if (seeAlsoIdx !== -1) body = body.slice(0, seeAlsoIdx);

  for (const m of body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    let target = m[1].trim().replace(/_/g, ' ');
    if (!target || /^(?:चित्रम्|वर्गः|सञ्चिका|File|Image|Category|Special|w|sa|en|hi|te):/i.test(target)) continue;
    if (target.startsWith('/')) target = `${rootTitle}${target}`;
    if (/भिन्नपाठ|श्लोकानुक्रमणिका/.test(target)) continue;
    if (entry.saRequiredPrefix && !target.startsWith(entry.saRequiredPrefix)) continue;
    if (target !== rootTitle && !seen.has(target)) {
      seen.add(target);
      out.push(target);
    }
  }
  return out;
}

async function fetchSanskritEntry(entry) {
  let titles = [];
  const pushUnique = (list) => {
    const seen = new Set(titles);
    for (const t of list) {
      if (!t || seen.has(t)) continue;
      if (/भिन्नपाठ|श्लोकानुक्रमणिका/.test(t)) continue;
      if (entry.saRequiredPrefix && t !== entry.saPrefix && t !== entry.saRootTitle && !t.startsWith(entry.saRequiredPrefix)) {
        continue;
      }
      seen.add(t);
      titles.push(t);
    }
  };

  if (entry.fetchMode === 'exact') {
    pushUnique([entry.saPrefix]);
  } else if (entry.fetchMode === 'prefix') {
    pushUnique(await getAllPagesByPrefix('sa.wikisource.org', entry.saPrefix));
  } else if (entry.fetchMode === 'prefixWithRoot') {
    const subTitles = await getAllPagesByPrefix('sa.wikisource.org', entry.saPrefix);
    pushUnique([entry.saRootTitle, ...subTitles]);
  } else if (entry.fetchMode === 'links' || entry.fetchMode === 'deepLinks') {
    const roots = await fetchWikiPagesBatched('sa.wikisource.org', [entry.saPrefix], 5);
    assertCleanLicense(entry.key, roots);
    const hop1Linked = roots.length ? resolveLinks(entry.saPrefix, roots[0].wikitext, entry) : [];
    const subTitles = await getAllPagesByPrefix('sa.wikisource.org', `${entry.saPrefix}/`);
    pushUnique([entry.saPrefix, ...hop1Linked, ...subTitles]);

    if (entry.fetchMode === 'deepLinks' && hop1Linked.length) {
      const hop1Pages = await fetchWikiPagesBatched('sa.wikisource.org', hop1Linked, 15);
      assertCleanLicense(entry.key, hop1Pages);
      for (const hp of hop1Pages) {
        pushUnique(resolveLinks(hp.title || entry.saPrefix, hp.wikitext, entry));
      }
    }
  } else {
    throw new Error(`Unknown fetchMode: ${entry.fetchMode}`);
  }

  const rawPages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
  const seenTitles = new Set();
  const pages = [];
  for (const p of rawPages) {
    if (!p?.title || seenTitles.has(p.title)) continue;
    seenTitles.add(p.title);
    let wt = p.wikitext || '';
    const nonHeaderBody = wt.replace(/\{\{\s*header[\s\S]*?\n\}\}/gi, '').replace(/\[\[(?:वर्गः|Category):[^\]]+\]\]/gi, '').trim();
    if (entry.parseTransclusions && /<pages\s/i.test(wt) && nonHeaderBody.length < 400) {
      const parsed = await fetchWithRetry('https://sa.wikisource.org/w/api.php', {
        postParams: { action: 'parse', page: p.title, prop: 'text', format: 'json' },
        timeoutMs: 30000,
      });
      const rendered = htmlToCleanSanskritText(parsed.parse?.text?.['*'] || '');
      if (rendered.length > 100) {
        wt = rendered;
        p.parsedFromTransclusion = true;
      }
    }
    pages.push({ ...p, wikitext: wt });
  }

  if (!pages.length) throw new Error(`Zero SA pages fetched for ${entry.key}`);
  assertCleanLicense(entry.key, pages);
  const totalChars = pages.reduce((a, p) => a + (p.wikitext || '').length, 0);
  return { pages, totalChars };
}

async function downloadArchiveBestText(archiveId, outFile, refresh = false) {
  if (!refresh && fs.existsSync(outFile) && fs.statSync(outFile).size > 15000) {
    return { skipped: true, fileName: 'cached', bytes: fs.statSync(outFile).size };
  }
  const meta = await fetchWithRetry(`https://archive.org/metadata/${archiveId}`, { timeoutMs: 30000 });
  const txtCandidates = (meta.files || [])
    .filter((f) => /_djvu\.txt$|\.txt$/i.test(f.name) && !/_meta\.txt$/i.test(f.name))
    .sort((a, b) => Number(b.size || 0) - Number(a.size || 0));
  if (!txtCandidates[0]) throw new Error(`No _djvu.txt/.txt for Archive item ${archiveId}`);
  const chosen = txtCandidates[0];
  const encodedPath = chosen.name.split('/').map(encodeURIComponent).join('/');
  const txt = await fetchWithRetry(`https://archive.org/download/${archiveId}/${encodedPath}`, {
    asJson: false,
    timeoutMs: 120000,
    paceMs: 280,
  });
  fs.writeFileSync(outFile, txt, 'utf8');
  return { skipped: false, fileName: chosen.name, bytes: Buffer.byteLength(txt) };
}

async function withTransientRetry(fn) {
  for (let i = 1; i <= 4; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === 4 || /LICENSE GUARDRAIL/i.test(err.message)) throw err;
      await new Promise((r) => setTimeout(r, 2500 * i));
    }
  }
}

async function main() {
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filter = onlyArg
    ? new Set(onlyArg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const selected = REMAINING_CANON_CATALOG.filter(
    (item) => !filter || filter.has(item.key) || filter.has(item.slug)
  );

  // 1. Sanskrit sources (sa.wikisource.org)
  let totalSaPages = 0;
  for (const entry of selected) {
    const outSa = path.join(CACHE_DIR, `sa_${entry.key}.json`);
    if (!refresh && fs.existsSync(outSa) && fs.statSync(outSa).size > 200) {
      const cached = JSON.parse(fs.readFileSync(outSa, 'utf8'));
      assertCleanLicense(entry.key, cached.pages || []);
      totalSaPages += cached.pages?.length || 0;
      console.log(`[SA Hit] ${entry.num}. ${entry.key}: ${cached.pages?.length || 0} pages`);
      continue;
    }
    const { pages, totalChars } = await withTransientRetry(() => fetchSanskritEntry(entry));
    totalSaPages += pages.length;
    fs.writeFileSync(
      outSa,
      JSON.stringify({ key: entry.key, slug: entry.slug, fetchedAt: new Date().toISOString(), totalChars, pages }, null, 2),
      'utf8'
    );
    console.log(`[SA Cached] ${entry.num}. ${entry.key}: ${pages.length} pages (${totalChars} chars)`);
  }

  // 2. Archive.org Pre-1929 EN volumes
  const seenArchive = new Set();
  const archiveQueue = [];
  for (const entry of selected) {
    for (const id of entry.enArchiveIds || []) {
      if (!seenArchive.has(id)) {
        seenArchive.add(id);
        archiveQueue.push(id);
      }
    }
  }
  for (const id of archiveQueue) {
    const safeName = id.replace(/[^a-zA-Z0-9._-]/g, '_');
    const outFile = path.join(CACHE_DIR, `en_${safeName}.txt`);
    const info = await withTransientRetry(() => downloadArchiveBestText(id, outFile, refresh));
    console.log(`[Archive EN ${info.skipped ? 'Hit' : 'Cached'}] ${id} -> ${(info.bytes / 1024).toFixed(1)} KB`);
  }

  // 3. EN Wikisource PD pages (Ashtavakra Gita)
  for (const entry of selected.filter((x) => x.enWikiTitles?.length)) {
    const outEnWs = path.join(CACHE_DIR, `enws_${entry.key}.json`);
    if (!refresh && fs.existsSync(outEnWs) && fs.statSync(outEnWs).size > 200) {
      console.log(`[ENWS Hit] ${entry.key}`);
      continue;
    }
    const pages = await fetchWikiPagesBatched('en.wikisource.org', entry.enWikiTitles, 10);
    fs.writeFileSync(outEnWs, JSON.stringify({ key: entry.key, pages }, null, 2), 'utf8');
    console.log(`[ENWS Cached] ${entry.key}: ${pages.length} pages`);
  }

  // 4. Telugu proofread / PD pages (te.wikisource.org)
  let teNs = null;
  for (const entry of selected.filter((x) => x.tePagePrefix || x.teMainTitle)) {
    const outTe = path.join(CACHE_DIR, `te_${entry.key}.json`);
    if (!refresh && !entry.teMainTitle && fs.existsSync(outTe) && fs.statSync(outTe).size > 200) {
      console.log(`[TE Hit] ${entry.key}`);
      continue;
    }
    if (entry.teMainTitle) {
      if (!refresh && fs.existsSync(outTe)) {
        const prev = JSON.parse(fs.readFileSync(outTe, 'utf8'));
        if (prev.teMainTitle === entry.teMainTitle && (prev.pages?.[0]?.wikitext?.length || 0) > 20000) {
          console.log(`[TE Hit] ${entry.key} (${entry.teMainTitle})`);
          continue;
        }
      }
      const parsed = await fetchWithRetry('https://te.wikisource.org/w/api.php', {
        postParams: { action: 'parse', page: entry.teMainTitle, prop: 'text', format: 'json' },
        timeoutMs: 30000,
      });
      const text = htmlToCleanSanskritText(parsed.parse?.text?.['*'] || '');
      const pages = [{ title: entry.teMainTitle, wikitext: text, parsedFromMain: true }];
      assertCleanLicense(entry.key, pages);
      fs.writeFileSync(outTe, JSON.stringify({ key: entry.key, teMainTitle: entry.teMainTitle, pages }, null, 2), 'utf8');
      console.log(`[TE Cached] ${entry.key}: ${entry.teMainTitle} (${text.length} chars)`);
      continue;
    }
    if (!teNs) teNs = await getPageNamespaceId('te.wikisource.org');
    const titles = await getAllPagesInNamespace('te.wikisource.org', teNs, entry.tePagePrefix);
    titles.sort(numericPageSort);
    const pages = await fetchWikiPagesBatched('te.wikisource.org', titles, 20);
    assertCleanLicense(entry.key, pages);
    fs.writeFileSync(outTe, JSON.stringify({ key: entry.key, pages }, null, 2), 'utf8');
    console.log(`[TE Cached] ${entry.key}: ${pages.length} pages`);
  }

  // 5. Hindi proofread pages (hi.wikisource.org PD-India Dwivedi)
  let hiNs = null;
  for (const entry of selected.filter((x) => x.hiPagePrefix)) {
    const outHi = path.join(CACHE_DIR, `hi_${entry.key}.json`);
    if (!refresh && fs.existsSync(outHi) && fs.statSync(outHi).size > 200) {
      console.log(`[HI Hit] ${entry.key}`);
      continue;
    }
    if (!hiNs) hiNs = await getPageNamespaceId('hi.wikisource.org');
    const titles = await getAllPagesInNamespace('hi.wikisource.org', hiNs, entry.hiPagePrefix);
    titles.sort(numericPageSort);
    const pages = await fetchWikiPagesBatched('hi.wikisource.org', titles, 20);
    assertCleanLicense(entry.key, pages);
    fs.writeFileSync(outHi, JSON.stringify({ key: entry.key, pages }, null, 2), 'utf8');
    console.log(`[HI Cached] ${entry.key}: ${pages.length} pages`);
  }

  console.log(`[Done] Cached ${selected.length} SA books (${totalSaPages} pages) + ${archiveQueue.length} EN Archive volumes.`);
}

main().catch((err) => {
  console.error('[cacheRemainingCanonSources] Fatal:', err);
  process.exit(1);
});
