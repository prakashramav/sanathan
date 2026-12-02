/**
 * Shared language and script preference constants enforced across Mongoose models and Zod validators.
 */
const SUPPORTED_LANGUAGES = [
  'sa',
  'en',
  'hi',
  'te',
  'ta',
  'kn',
  'ml',
  'bn',
  'mr',
  'gu',
  'or',
  'pa',
  'as',
  'ur',
  'ne',
  'kok',
  'mai',
  'doi',
  'mni',
  'sd',
  'bho',
];

const SUPPORTED_SCRIPTS = [
  'devanagari',
  'telugu',
  'kannada',
  'tamil',
  'malayalam',
  'bengali',
  'gujarati',
  'odia',
  'gurmukhi',
  'iast',
];

module.exports = {
  SUPPORTED_LANGUAGES,
  SUPPORTED_SCRIPTS,
};
