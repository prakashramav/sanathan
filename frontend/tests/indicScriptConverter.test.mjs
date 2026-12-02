import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCRIPT_OPTIONS,
  INDIAN_LANGUAGE_OPTIONS,
  convertSanskritToScript,
  devanagariToIAST,
} from '../utils/indicScriptConverter.js';

const GITA_SAMPLE = 'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ॥ २-४७ ॥';

test('supports all 10 Indian and IAST scripts cleanly', () => {
  assert.ok(SCRIPT_OPTIONS.length >= 10);
  assert.ok(INDIAN_LANGUAGE_OPTIONS.length >= 20);

  assert.equal(convertSanskritToScript(GITA_SAMPLE, 'devanagari'), GITA_SAMPLE);

  const telugu = convertSanskritToScript(GITA_SAMPLE, 'telugu');
  assert.ok(telugu.includes('కర్మణ్యేవాధికారస్తే'));
  assert.ok(telugu.includes('౨-౪౭'));

  const kannada = convertSanskritToScript(GITA_SAMPLE, 'kannada');
  assert.ok(kannada.includes('ಕರ್ಮಣ್ಯೇವಾಧಿಕಾರಸ್ತೇ'));

  const tamil = convertSanskritToScript(GITA_SAMPLE, 'tamil');
  assert.ok(tamil.includes('கர்மண்யேவாதிகாரஸ்தே'));

  const malayalam = convertSanskritToScript(GITA_SAMPLE, 'malayalam');
  assert.ok(malayalam.includes('കര്മണ്യേവാധികാരസ്തേ') || malayalam.includes('കർമണ്യേവാധികാരസ്തേ'));

  const bengali = convertSanskritToScript(GITA_SAMPLE, 'bengali');
  assert.ok(bengali.includes('কর্মণ্যেবাধিকারস্তে'));

  const gujarati = convertSanskritToScript(GITA_SAMPLE, 'gujarati');
  assert.ok(gujarati.includes('મા ફલેષુ કદાચન') && gujarati.includes('૨-૪૭'));
  assert.ok(gujarati.includes('\u0A95\u0AB0\u0ACD\u0AAE\u0AA3\u0ACD\u0AAF\u0AC7'));

  const odia = convertSanskritToScript(GITA_SAMPLE, 'odia');
  assert.ok(odia.includes('ମା ଫଲେଷୁ କଦାଚନ') && odia.includes('କର୍ମ'));
  assert.ok(odia.includes('୨-୪୭'));

  const gurmukhi = convertSanskritToScript(GITA_SAMPLE, 'gurmukhi');
  assert.ok(gurmukhi.includes('ਕਰ੍ਮਣ੍ਯੇਵਾਧਿਕਾਰਸ੍ਤੇ'));

  const iast = devanagariToIAST('ॐ कर्मण्येवाधिकारस्ते');
  assert.match(iast, /oṁ karmaṇyevādhikāraste/i);
});
