/**
 * cacheUpapuranaSources.js
 *
 * Politely downloads and locally caches into backend/storage/pilots/cache/upapuranas/:
 *   1) sa_<key>.json             - Clean CC-BY-SA-4.0 Sanskrit from sa.wikisource.org (11 Upapuranas)
 *   2) en_<archiveId>.txt        - Verified Pre-1929 Public Domain Archive.org English volumes (4 works)
 *   3) te_<specKey>.json         - Verified proofread Unicode Telugu pages from te.wikisource.org (3 sources)
 *
 * Strictly enforces license guardrails: throws if any cached page contains
 * Muktabodha CC BY-NC 4.0, GRETIL, or non-commercial restrictions.
 *
 * Usage:
 *   node scripts/cacheUpapuranaSources.js [--refresh] [--only=devi_bhagavata,shiva_gita]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { UPAPURANAS_CATALOG } = require('./lib/upapuranasCatalog');
const {
  fetchWithRetry,
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/upapuranas');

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
    postParams: {
      action: 'query',
      meta: 'siteinfo',
      siprop: 'namespaces',
      format: 'json',
    },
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
    const data = await fetchWithRetry(`https://${host}/w/api.php`, {
      postParams: params,
      timeoutMs: 30000,
    });
    for (const p of data.query?.allpages || []) titles.push(p.title);
    apcontinue = data.continue?.apcontinue || '';
  } while (apcontinue);
  return titles;
}

function numericPageSort(a, b) {
  const na = Number((a.match(/\/(\d+)$/) || [])[1] || 0);
  const nb = Number((b.match(/\/(\d+)$/) || [])[1] || 0);
  return na - nb || a.localeCompare(b);
}

async function fetchSanskritEntry(entry, saPageNs) {
  let titles = [];

  if (entry.fetchMode === 'exact') {
    titles = [entry.saPrefix];
  } else if (entry.fetchMode === 'prefixWithRoot') {
    const subTitles = await getAllPagesByPrefix('sa.wikisource.org', entry.saPrefix);
    const seen = new Set();
    for (const t of [entry.saRootTitle, ...subTitles]) {
      if (t && !seen.has(t)) {
        seen.add(t);
        titles.push(t);
      }
    }
  } else if (entry.fetchMode === 'proofreadPages') {
    const pageTitles = await getAllPagesInNamespace(
      'sa.wikisource.org',
      saPageNs,
      entry.saPagePrefix
    );
    pageTitles.sort(numericPageSort);
    titles = pageTitles;
  } else {
    throw new Error(`Unknown fetchMode "${entry.fetchMode}" on ${entry.key}`);
  }

  const batchSize = entry.fetchMode === 'proofreadPages' ? 8 : 20;
  const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, batchSize);
  if (pages.length === 0) {
    throw new Error(`Zero Sanskrit pages fetched for ${entry.key}`);
  }
  assertCleanLicense(entry.key, pages);

  const totalChars = pages.reduce((acc, p) => acc + (p.wikitext || '').length, 0);
  return { pages, totalChars };
}

async function downloadArchiveBestText(archiveId, outFile, refresh = false) {
  if (!refresh && fs.existsSync(outFile) && fs.statSync(outFile).size > 50000) {
    return {
      skipped: true,
      fileName: 'cached',
      bytes: fs.statSync(outFile).size,
    };
  }
  const meta = await fetchWithRetry(`https://archive.org/metadata/${archiveId}`, {
    timeoutMs: 30000,
  });
  const txtCandidates = (meta.files || [])
    .filter((f) => /_djvu\.txt$|\.txt$/i.test(f.name) && !/_meta\.txt$/i.test(f.name))
    .sort((a, b) => Number(b.size || 0) - Number(a.size || 0));
  if (!txtCandidates[0]) {
    throw new Error(`No _djvu.txt/.txt found for Archive item ${archiveId}`);
  }
  const chosen = txtCandidates[0];
  const encodedPath = chosen.name.split('/').map(encodeURIComponent).join('/');
  const txt = await fetchWithRetry(
    `https://archive.org/download/${archiveId}/${encodedPath}`,
    { asJson: false, timeoutMs: 120000, paceMs: 300 }
  );
  fs.writeFileSync(outFile, txt, 'utf8');
  return {
    skipped: false,
    fileName: chosen.name,
    bytes: Buffer.byteLength(txt),
  };
}

async function main() {
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filter = onlyArg
    ? new Set(onlyArg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const selected = UPAPURANAS_CATALOG.filter(
    (item) => !filter || filter.has(item.key) || filter.has(item.slug)
  );

  // 1. Cache Sanskrit sources (sa.wikisource.org)
  let saPageNs = null;
  let totalSaPages = 0;

  for (const entry of selected) {
    const outSa = path.join(CACHE_DIR, `sa_${entry.key}.json`);
    if (!refresh && fs.existsSync(outSa) && fs.statSync(outSa).size > 200) {
      const cached = JSON.parse(fs.readFileSync(outSa, 'utf8'));
      assertCleanLicense(entry.key, cached.pages || []);
      totalSaPages += cached.pages?.length || 0;
      console.log(
        `[SA Cache Hit] ${entry.num}. ${entry.key}: ${cached.pages?.length || 0} pages (${cached.totalChars || '?'} chars)`
      );
      continue;
    }

    if (entry.fetchMode === 'proofreadPages' && !saPageNs) {
      saPageNs = await getPageNamespaceId('sa.wikisource.org');
    }

    const { pages, totalChars } = await fetchSanskritEntry(entry, saPageNs);
    totalSaPages += pages.length;

    fs.writeFileSync(
      outSa,
      JSON.stringify(
        {
          key: entry.key,
          slug: entry.slug,
          fetchedAt: new Date().toISOString(),
          totalChars,
          pages,
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(
      `[SA Cached] ${entry.num}. ${entry.key}: ${pages.length} pages (${totalChars} chars)`
    );
  }

  // 2. Cache verified pre-1929 Archive.org English volumes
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
    const info = await downloadArchiveBestText(id, outFile, refresh);
    console.log(
      `[Archive EN ${info.skipped ? 'Hit' : 'Cached'}] ${id} (${info.fileName}) -> ${(info.bytes / 1024).toFixed(1)} KB`
    );
  }

  // 3. Cache verified Telugu proofread Page: scans from te.wikisource.org
  const teQueue = [];
  const seenTe = new Set();
  for (const entry of selected) {
    for (const spec of entry.tePageSpecs || []) {
      if (!seenTe.has(spec.key)) {
        seenTe.add(spec.key);
        teQueue.push({ entryKey: entry.key, ...spec });
      }
    }
  }

  let tePageNs = null;
  let totalTePages = 0;
  for (const spec of teQueue) {
    const outTe = path.join(CACHE_DIR, `te_${spec.key}.json`);
    if (!refresh && fs.existsSync(outTe) && fs.statSync(outTe).size > 200) {
      const cached = JSON.parse(fs.readFileSync(outTe, 'utf8'));
      assertCleanLicense(spec.key, cached.pages || []);
      totalTePages += cached.pages?.length || 0;
      console.log(
        `[TE Cache Hit] ${spec.key}: ${cached.pages?.length || 0} pages`
      );
      continue;
    }

    if (!tePageNs) {
      tePageNs = await getPageNamespaceId('te.wikisource.org');
    }
    const pageTitles = await getAllPagesInNamespace(
      'te.wikisource.org',
      tePageNs,
      spec.prefix
    );
    pageTitles.sort(numericPageSort);

    let pages;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        pages = await fetchWikiPagesBatched('te.wikisource.org', pageTitles, 20);
        break;
      } catch (err) {
        if (attempt === 4) throw err;
        await new Promise((r) => setTimeout(r, 2500 * attempt));
      }
    }
    assertCleanLicense(spec.key, pages);
    totalTePages += pages.length;

    const totalChars = pages.reduce((acc, p) => acc + (p.wikitext || '').length, 0);
    fs.writeFileSync(
      outTe,
      JSON.stringify(
        {
          key: spec.key,
          entryKey: spec.entryKey,
          prefix: spec.prefix,
          label: spec.label,
          fetchedAt: new Date().toISOString(),
          totalChars,
          pages,
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(
      `[TE Cached] ${spec.key}: ${pages.length} pages (${totalChars} chars)`
    );
  }

  console.log(
    `[Done] Cached ${selected.length} Sanskrit Upapuranas (${totalSaPages} pages), ${archiveQueue.length} EN Archive volumes, and ${teQueue.length} TE Page collections (${totalTePages} pages).`
  );
}

main().catch((err) => {
  console.error('[cacheUpapuranaSources] Fatal:', err);
  process.exit(1);
});
