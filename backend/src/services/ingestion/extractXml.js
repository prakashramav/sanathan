/**
 * extractXml.js — Phase 2 Ingestion (Task 3)
 *
 * Safe non-XXE XML & TEI-XML extractor using fast-xml-parser with entity
 * expansion explicitly disabled (processEntities: false) and <!DOCTYPE / <!ENTITY rejection.
 *
 * Supports:
 *  - TEI-XML: <TEI><text><body><div type="adhyaya|chapter" n="1"><lg n="1"><l>...</l>...
 *  - Generic Scripture XML: <scripture><chapter number="1"><verse number="1"><sanskrit>...</sanskrit>...
 */
'use strict';

const { XMLParser, XMLValidator } = require('fast-xml-parser');
const { indicDigitsToAscii } = require('../../utils/sanskritValidator');

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function getTextNode(node) {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (typeof node === 'object') {
    if ('#text' in node) return String(node['#text']);
    if ('l' in node) {
      return toArray(node.l)
        .map(getTextNode)
        .filter(Boolean)
        .join('\n');
    }
  }
  return '';
}

function parseNumAttr(node, fallback = null) {
  if (!node || typeof node !== 'object') return fallback;
  const raw = node['@_n'] ?? node['@_number'] ?? node['@_num'] ?? node.chapterNumber ?? node.verseNumber ?? node.number;
  if (raw === undefined || raw === null) return fallback;
  const n = parseInt(indicDigitsToAscii(String(raw)), 10);
  return Number.isNaN(n) ? fallback : n;
}

/**
 * Extract structured chapters and verses from XML or TEI-XML Buffer.
 */
function extractFromXml(buffer) {
  const errors = [];
  const warnings = [];
  const xmlText = buffer.toString('utf8').replace(/^\uFEFF/, '');

  // Block DOCTYPE / ENTITY declarations against XXE & Billion Laughs
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xmlText)) {
    return {
      chapters: {},
      chapterMetadata: {},
      errors: ['XML contains disallowed DOCTYPE or ENTITY declaration (XXE protection).'],
      warnings,
    };
  }

  const validCheck = XMLValidator.validate(xmlText);
  if (validCheck !== true) {
    return {
      chapters: {},
      chapterMetadata: {},
      errors: [`XML syntax validation error: ${validCheck?.err?.msg || 'Malformed XML'}`],
      warnings,
    };
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    processEntities: false, // XXE hardening
    trimValues: true,
    parseTagValue: false,
  });

  let doc;
  try {
    doc = parser.parse(xmlText);
  } catch (err) {
    return { chapters: {}, chapterMetadata: {}, errors: [`XML parse failure: ${err.message}`], warnings };
  }

  const chapters = {};
  const chapterMetadata = {};

  // ── Path A: TEI-XML (<TEI><text><body><div ...>) ────────────────────────────
  const teiRoot = doc.TEI || doc['tei:TEI'];
  if (teiRoot) {
    const body = teiRoot.text?.body || teiRoot['tei:text']?.['tei:body'] || teiRoot.body;
    const divs = toArray(body?.div || body?.['tei:div']);

    divs.forEach((divNode, divIdx) => {
      const chNum = parseNumAttr(divNode, divIdx + 1);
      const lgs = toArray(divNode.lg || divNode['tei:lg']);
      const head = getTextNode(divNode.head);
      const trailer = getTextNode(divNode.trailer);

      chapterMetadata[chNum] = {
        title: head,
        colophonText: trailer,
      };

      chapters[chNum] = lgs.map((lg, vIdx) => {
        const vNum = parseNumAttr(lg, vIdx + 1);
        const lines = toArray(lg.l || lg['tei:l']).map(getTextNode).filter(Boolean);
        const sanskrit = lines.join('\n') || getTextNode(lg);

        // Extract translations/notes if nested in <cit><quote xml:lang="en"> or <note>
        const translations = [];
        for (const noteNode of toArray(lg.note || lg.cit)) {
          const lang = noteNode['@_xml:lang'] || noteNode['@_lang'];
          const text = getTextNode(noteNode.quote || noteNode);
          if (lang && text && ['en', 'hi', 'te', 'sa'].includes(lang)) {
            translations.push({
              language: lang,
              translatedText: text,
              translator: noteNode['@_resp'] || '',
              attributionSource: noteNode['@_source'] || '',
              translationType: noteNode['@_type'] === 'word-by-word' ? 'WordByWord' : 'Literal',
              isMachineGenerated: noteNode['@_type'] === 'machine-draft',
            });
          }
        }

        // Preserve TEI textual apparatus variants (<app><rdg>) if encoded
        const variants = toArray(lg.app).map((appNode) => ({
          editionName: appNode?.rdg?.['@_wit'] || 'TEI Apparatus',
          alternateReading: getTextNode(appNode?.rdg),
          note: getTextNode(appNode?.note),
        }));

        return {
          chapterNumber: chNum,
          verseNumber: vNum,
          verseNumberHint: String(vNum),
          originalSourceVerseNumber: lg['@_n'] ? `${chNum}.${lg['@_n']}` : `${chNum}.${vNum}`,
          bodyText: sanskrit,
          raw: sanskrit,
          sanskritText: sanskrit,
          transliteration: getTextNode(lg.seg?.find?.((s) => s['@_type'] === 'iast')) || (lg['@_xml:lang'] === 'sa-Latn' ? sanskrit : ''),
          teluguScript: '',
          translations,
          variants,
        };
      });
    });

    if (Object.keys(chapters).length === 0) {
      warnings.push('TEI-XML root found, but no <div>/<lg> chapters extracted.');
    }
    return { chapters, chapterMetadata, errors, warnings };
  }

  // ── Path B: Generic XML (<gita> / <scripture> / <book>) ─────────────────────
  const rootNode = doc.gita || doc.scripture || doc.book || Object.values(doc).find((v) => typeof v === 'object');
  const chNodes = toArray(rootNode?.chapter || rootNode?.chapters?.chapter);

  chNodes.forEach((chNode, idx) => {
    const chNum = parseNumAttr(chNode, idx + 1);
    const vNodes = toArray(chNode.verse || chNode.verses?.verse || chNode.passage);

    chapterMetadata[chNum] = {
      title: getTextNode(chNode.title),
      transliteratedTitle: getTextNode(chNode.transliteratedTitle),
      sanskritTitle: getTextNode(chNode.sanskritTitle),
      colophonText: getTextNode(chNode.colophon || chNode.colophonText),
    };

    chapters[chNum] = vNodes.map((vNode, vIdx) => {
      const vNum = parseNumAttr(vNode, vIdx + 1);
      const sanskrit = getTextNode(vNode.sanskritText || vNode.sanskrit || vNode.devanagari || vNode.text);
      const iast = getTextNode(vNode.transliteration || vNode.iast);
      const tel = getTextNode(vNode.teluguScript || vNode.telugu_script);

      const translations = toArray(vNode.translations?.translation || vNode.translation)
        .map((tNode) => ({
          language: tNode['@_lang'] || tNode['@_language'] || tNode.language,
          translatedText: getTextNode(tNode.text || tNode),
          translator: tNode['@_translator'] || getTextNode(tNode.translator),
          attributionSource: tNode['@_source'] || getTextNode(tNode.attributionSource),
          translationType: tNode['@_type'] || getTextNode(tNode.translationType) || 'Literal',
          isMachineGenerated: tNode['@_machineGenerated'] === 'true' || tNode.isMachineGenerated === 'true',
        }))
        .filter((t) => t.language && t.translatedText);

      return {
        chapterNumber: chNum,
        verseNumber: vNum,
        verseNumberHint: String(vNum),
        originalSourceVerseNumber: vNode['@_sourceNumber'] ? String(vNode['@_sourceNumber']) : `${chNum}.${vNum}`,
        bodyText: sanskrit,
        raw: sanskrit,
        sanskritText: sanskrit,
        transliteration: iast,
        teluguScript: tel,
        translations,
      };
    });
  });

  if (Object.keys(chapters).length === 0) {
    errors.push('Unrecognized XML structure. Expected TEI <TEI><text><body><div><lg> or <scripture><chapter><verse>.');
  }

  return { chapters, chapterMetadata, errors, warnings };
}

module.exports = { extractFromXml };
