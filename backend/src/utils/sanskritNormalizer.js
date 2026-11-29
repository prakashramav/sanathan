// Sanskrit and multilingual text normalization utility
// Strips diacritics / accents for search indexing while keeping original sacred texts untouched

const normalizeSanskritSearch = (text) => {
  if (!text || typeof text !== 'string') return '';

  return text
    // Normalize Unicode decomposition
    .normalize('NFD')
    // Remove diacritical combining characters
    .replace(/[\u0300-\u036f]/g, '')
    // Lowercase
    .toLowerCase()
    // Map common IAST transliteration characters
    .replace(/[āáàâä]/g, 'a')
    .replace(/[īíìîï]/g, 'i')
    .replace(/[ūúùûü]/g, 'u')
    .replace(/[ṛṝ]/g, 'r')
    .replace(/[ḷḹ]/g, 'l')
    .replace(/[ēéèêë]/g, 'e')
    .replace(/[ōóòôö]/g, 'o')
    .replace(/[ṃṁ]/g, 'm')
    .replace(/[ḥ]/g, 'h')
    .replace(/[ñṅṇ]/g, 'n')
    .replace(/[ṭ]/g, 't')
    .replace(/[ḍ]/g, 'd')
    .replace(/[śṣ]/g, 's')
    // Remove punctuation, danda, double danda
    .replace(/[।॥,;.?!'"`\-\(\)\[\]\{\}]/g, ' ')
    // Normalize spaces
    .replace(/\s+/g, ' ')
    .trim();
};

const normalizeDevanagari = (text) => {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/[।॥,;.?!'"`\-\(\)\[\]\{\}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const escapeRegex = (string) => {
  if (!string || typeof string !== 'string') return '';
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

module.exports = {
  normalizeSanskritSearch,
  normalizeDevanagari,
  escapeRegex,
};
