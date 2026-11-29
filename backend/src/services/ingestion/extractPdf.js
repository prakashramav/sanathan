/**
 * extractPdf.js — Phase 2 Ingestion (Task 3)
 *
 * Extracts Sanskrit & multilingual text from:
 *  - Text-based PDFs using pdf-parse (`PDFParse`)
 *  - Scanned/OCR-assisted PDFs (when `fileFormat === 'PDF_OCR'` or text-layer yield is empty),
 *    using either vetted pre-OCR text input (`ocrTextOverride`) or system Tesseract CLI + `pdftoppm`.
 *
 * Strictly enforces:
 *  - %PDF- magic-byte check
 *  - Never guesses missing Devanagari if OCR binary is unavailable
 *  - Every OCR-derived verse is tagged `isOcrDerived: true` and `ocrConfidence`, forcing DRAFT review.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { extractFromTxt } = require('./extractTxt');

const DEVANAGARI_RE = /[\u0900-\u097F]/g;

/**
 * Attempt OCR on a scanned PDF using pdftoppm + tesseract (san+eng) if installed on host.
 * Fails loudly and actionably if local OCR tooling is absent.
 */
function runLocalPdfOcr(buffer, ocrLangHint = 'sa') {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanatana-ocr-'));
  const pdfPath = path.join(tmpDir, 'source.pdf');
  const pagePrefix = path.join(tmpDir, 'page');
  const tessLang = ocrLangHint === 'te' ? 'tel+san+eng' : ocrLangHint === 'hi' ? 'hin+san+eng' : 'san+eng';

  try {
    fs.writeFileSync(pdfPath, buffer);
    execFileSync('pdftoppm', ['-png', '-r', '300', pdfPath, pagePrefix], { timeout: 60000 });

    const pageFiles = fs
      .readdirSync(tmpDir)
      .filter((f) => f.startsWith('page-') && f.endsWith('.png'))
      .sort();

    if (pageFiles.length === 0) {
      throw new Error('pdftoppm rendered zero raster pages from PDF.');
    }

    const pagesText = [];
    for (const fileName of pageFiles) {
      const imgPath = path.join(tmpDir, fileName);
      const outText = execFileSync('tesseract', [imgPath, 'stdout', '-l', tessLang, '--psm', '6'], {
        encoding: 'utf8',
        timeout: 60000,
      });
      pagesText.push(outText);
    }

    return {
      text: pagesText.join('\n\n'),
      ocrConfidence: 0.78, // conservative baseline confidence requiring human verification
      engine: `tesseract:${tessLang}`,
    };
  } catch (err) {
    throw new Error(
      `OCR-assisted PDF extraction requires pdftoppm & tesseract CLI installed (or supply vetted ocrTextOverride in extract payload). Details: ${err.message}`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Extract verses/chapters from a PDF Buffer.
 */
async function extractFromPdf(buffer, options = {}) {
  const {
    fileFormat = 'PDF_TEXT',
    defaultTargetChapter = 1,
    ocrLanguageHint = 'sa',
    ocrTextOverride = '',
    ocrConfidence = null,
    skipOcr = false,
  } = options;

  const warnings = [];
  const errors = [];

  if (!buffer || buffer.length < 5 || !buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return {
      chapters: {},
      chapterMetadata: {},
      isOcrDerived: false,
      ocrConfidence: null,
      errors: ['PDF magic-byte check failed: file does not begin with %PDF-'],
      warnings,
    };
  }

  let extractedText = '';
  let isOcrDerived = fileFormat === 'PDF_OCR';
  let resolvedOcrConfidence = ocrConfidence ?? null;

  // If operator explicitly supplied vetted OCR output for a scanned PDF batch:
  if (ocrTextOverride && typeof ocrTextOverride === 'string' && ocrTextOverride.trim()) {
    extractedText = ocrTextOverride;
    isOcrDerived = true;
    resolvedOcrConfidence = ocrConfidence ?? 0.85;
    warnings.push('Used supplied pre-OCR text stream; all verses marked isOcrDerived=true for double editorial verification.');
  } else if (fileFormat === 'PDF_TEXT') {
    let parser = null;
    try {
      const { PDFParse } = require('pdf-parse');
      parser = new PDFParse({ data: new Uint8Array(buffer) });
      const textResult = await parser.getText();
      extractedText = textResult?.text || '';
    } catch (err) {
      errors.push(`PDF text extraction failed: ${err.message}`);
      return { chapters: {}, chapterMetadata: {}, isOcrDerived: false, ocrConfidence: null, errors, warnings };
    } finally {
      if (parser && typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }

    const devMatches = extractedText.match(DEVANAGARI_RE) || [];
    if (extractedText.trim().length < 40 || devMatches.length < 10) {
      warnings.push(
        `Low Devanagari Unicode yield in PDF text layer (${devMatches.length} Devanagari chars). Treated as scanned PDF requiring OCR.`
      );
      if (skipOcr) {
        errors.push('PDF has minimal embedded text layer and skipOcr=true was specified.');
        return { chapters: {}, chapterMetadata: {}, isOcrDerived: false, ocrConfidence: null, errors, warnings };
      }
      isOcrDerived = true;
      try {
        const ocrRes = runLocalPdfOcr(buffer, ocrLanguageHint);
        extractedText = ocrRes.text;
        resolvedOcrConfidence = resolvedOcrConfidence ?? ocrRes.ocrConfidence;
        warnings.push(`Fallback OCR completed using ${ocrRes.engine}; manual Sanskrit verification mandatory.`);
      } catch (ocrErr) {
        errors.push(ocrErr.message);
        return { chapters: {}, chapterMetadata: {}, isOcrDerived: true, ocrConfidence: null, errors, warnings };
      }
    }
  } else {
    // PDF_OCR mode without ocrTextOverride
    if (skipOcr) {
      errors.push('PDF_OCR batch requires OCR execution or ocrTextOverride (skipOcr=true cannot proceed).');
      return { chapters: {}, chapterMetadata: {}, isOcrDerived: true, ocrConfidence: null, errors, warnings };
    }
    try {
      const ocrRes = runLocalPdfOcr(buffer, ocrLanguageHint);
      extractedText = ocrRes.text;
      resolvedOcrConfidence = resolvedOcrConfidence ?? ocrRes.ocrConfidence;
      warnings.push(`Scanned PDF OCR completed via ${ocrRes.engine}; forced DRAFT pending human review.`);
    } catch (ocrErr) {
      errors.push(ocrErr.message);
      return { chapters: {}, chapterMetadata: {}, isOcrDerived: true, ocrConfidence: null, errors, warnings };
    }
  }

  const parsedTxt = extractFromTxt(extractedText, 'utf8', defaultTargetChapter);
  const flaggedChapters = {};
  for (const [chNum, verses] of Object.entries(parsedTxt.chapters)) {
    flaggedChapters[chNum] = verses.map((v) => ({
      ...v,
      isOcrDerived,
      ocrConfidence: isOcrDerived ? resolvedOcrConfidence : null,
    }));
  }

  return {
    chapters: flaggedChapters,
    chapterMetadata: parsedTxt.chapterMetadata,
    isOcrDerived,
    ocrConfidence: isOcrDerived ? resolvedOcrConfidence : null,
    errors: [...errors, ...parsedTxt.errors],
    warnings: [...warnings, ...parsedTxt.warnings],
  };
}

module.exports = { extractFromPdf };
