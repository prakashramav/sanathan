'use client';

import React, { useState } from 'react';
import { useReader } from '@/context/ReaderContext';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';
import { 
  Bookmark, 
  Volume2, 
  Copy, 
  Check, 
  MessageSquare, 
  Sparkles,
  BookOpen,
  ShieldCheck,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

export default function VerseCard({ passage, chapterTitle, scriptureTitle }) {
  const { 
    selectedLanguages, 
    scriptMode, 
    viewMode, 
    fontSize, 
    lineHeight, 
    showTransliteration,
    currentAudio,
    setCurrentAudio 
  } = useReader();
  const { user } = useAuth();

  const [copied, setCopied] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [showPadavibhaga, setShowPadavibhaga] = useState(false);
  const [showCommentaries, setShowCommentaries] = useState(false);
  const [aiExplainOpen, setAiExplainOpen] = useState(false);
  const [aiExplainLoading, setAiExplainLoading] = useState(false);
  const [aiExplainData, setAiExplainData] = useState(null);

  const handleCopy = () => {
    const textToCopy = `${passage.displayReference}\n${passage.sanskritText}\n\n${passage.transliteration}\n\nTranslations:\n` +
      (passage.translations || [])
        .map((t) => `[${t.language.toUpperCase()}] ${t.translatedText} (${t.translator})`)
        .join('\n');

    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleBookmark = async () => {
    if (!user) {
      alert('Please sign in to bookmark verses to your personal study dashboard.');
      return;
    }
    setIsBookmarked(!isBookmarked);
    await api.post('/user/bookmarks', { passageId: passage._id, label: passage.displayReference });
  };

  const handleSaveNote = async () => {
    if (!user) {
      alert('Please sign in to write personal reflective notes.');
      return;
    }
    await api.post('/user/notes', { passageId: passage._id, noteText });
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 2000);
  };

  const handleExplainWithAi = async () => {
    if (aiExplainOpen) {
      setAiExplainOpen(false);
      return;
    }
    setAiExplainOpen(true);
    if (aiExplainData) return;

    setAiExplainLoading(true);
    try {
      const ref = passage.displayReference || `${scriptureTitle} ${passage.passageNumber}`;
      const res = await api.get(`/ai/explain-verse?ref=${encodeURIComponent(ref)}&language=en`);
      if (res.success && res.data) {
        setAiExplainData(res.data);
      } else {
        setAiExplainData({ error: res.error?.message || 'AI explanation unavailable right now.' });
      }
    } catch (err) {
      setAiExplainData({ error: 'Unable to reach Dharma AI service right now.' });
    } finally {
      setAiExplainLoading(false);
    }
  };

  const isAudioPlaying = currentAudio?.passageId === passage._id;
  const wordList = passage.wordByWordMeaning || [];
  const commentaryList = passage.commentaries || [];

  return (
    <article
      id={`verse-${passage.passageNumber}`}
      className="bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 shadow-card mb-8 transition-all hover:border-amber-300 dark:hover:border-amber-900/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-6 border-b border-stone-100 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-3 py-1 rounded-md border border-amber-200 dark:border-amber-800">
            {passage.displayReference || `Verse ${passage.passageNumber}`}
          </span>
          <span className="text-xs text-stone-500 font-medium">
            {passage.passageType || 'Shloka'}
          </span>
          {passage.meter && (
            <span className="hidden sm:inline-block text-[11px] text-stone-400 italic">
              Meter: {passage.meter}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900/50">
            <ShieldCheck className="w-3 h-3" /> {passage.verificationStatus || 'VERIFIED'}
          </span>
        </div>

        <div className="flex items-center space-x-1.5 sm:space-x-2 text-stone-400 dark:text-stone-500">
          <button
            onClick={handleExplainWithAi}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              aiExplainOpen
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
            }`}
            title="Explain Word-by-Word & Philosophy with Dharma AI"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">AI Study</span>
          </button>

          {passage.audio && (
            <button
              onClick={() => setCurrentAudio(isAudioPlaying ? null : { ...passage.audio, passageId: passage._id, reference: passage.displayReference })}
              className={`p-2 rounded-lg transition-colors ${
                isAudioPlaying 
                  ? 'bg-amber-600 text-white' 
                  : 'hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-amber-600'
              }`}
              title="Play Sanskrit Audio Recitation"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={handleCopy}
            className="p-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
            title="Copy Verse with Translations"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>

          <button
            onClick={handleBookmark}
            className={`p-2 rounded-lg transition-colors ${
              isBookmarked
                ? 'text-amber-600 bg-amber-50 dark:bg-amber-950'
                : 'hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-amber-600'
            }`}
            title="Save Bookmark"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            onClick={() => setNoteOpen(!noteOpen)}
            className="p-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-amber-600 transition-colors"
            title="Add Personal Note"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className={viewMode === 'side-by-side' ? 'grid grid-cols-1 lg:grid-cols-2 gap-8' : 'space-y-6'}>
        <div className="bg-[#FAF6F0] dark:bg-[#141211] p-5 sm:p-6 rounded-xl border border-stone-200/70 dark:border-stone-800/70">
          {scriptMode === 'devanagari' && (
            <div
              className="font-sanskrit text-stone-900 dark:text-stone-50 font-medium whitespace-pre-line tracking-wide"
              style={{ fontSize: `${fontSize + 3}px`, lineHeight: lineHeight + 0.3 }}
            >
              {passage.sanskritText}
            </div>
          )}

          {scriptMode === 'telugu' && (
            <div
              className="font-telugu text-stone-900 dark:text-stone-50 font-medium whitespace-pre-line tracking-wide"
              style={{ fontSize: `${fontSize + 2}px`, lineHeight: lineHeight + 0.2 }}
            >
              {passage.teluguScript || passage.sanskritText}
            </div>
          )}

          {scriptMode === 'iast' && (
            <div
              className="font-serif italic text-stone-800 dark:text-stone-200 whitespace-pre-line"
              style={{ fontSize: `${fontSize}px`, lineHeight }}
            >
              {passage.transliteration}
            </div>
          )}

          {scriptMode !== 'iast' && showTransliteration && (
            <div
              className="mt-4 pt-3 border-t border-stone-200/60 dark:border-stone-800/60 font-serif italic text-stone-600 dark:text-stone-400 whitespace-pre-line"
              style={{ fontSize: `${fontSize - 2}px`, lineHeight: lineHeight - 0.2 }}
            >
              {passage.transliteration}
            </div>
          )}

          {passage.editionId && (
            <div className="mt-4 pt-2 border-t border-stone-200/50 dark:border-stone-800/50 text-[10px] text-stone-400">
              Edition: {passage.editionId.name} • {passage.editionId.publisher}
              {passage.editionId.publicationYear ? ` (${passage.editionId.publicationYear})` : ''}
            </div>
          )}
        </div>

        <div className="space-y-4">
          {passage.translations && passage.translations.length > 0 ? (
            passage.translations
              .filter((t) => selectedLanguages.includes(t.language))
              .map((t, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-stone-50/80 dark:bg-stone-800/40 border border-stone-100 dark:border-stone-800"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase mb-2 text-stone-500">
                    <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                      {t.language === 'en' && 'English Translation'}
                      {t.language === 'te' && 'తెలుగు భావార్థం (Telugu)'}
                      {t.language === 'hi' && 'हिन्दी भावार्थ (Hindi)'}
                      {t.language === 'sa' && 'संस्कृतम् अन्वय टीका'}
                    </span>
                    <span className="text-stone-400 font-normal">
                      {t.translator}
                    </span>
                  </div>

                  <p
                    className={`text-stone-800 dark:text-stone-200 ${
                      t.language === 'te' ? 'font-telugu' : t.language === 'hi' ? 'font-hindi' : 'font-sans'
                    }`}
                    style={{ fontSize: `${fontSize - 1}px`, lineHeight }}
                  >
                    {t.translatedText}
                  </p>

                  {t.attributionSource && (
                    <p className="mt-2 text-[10px] text-stone-400 italic">
                      Source: {t.attributionSource}
                    </p>
                  )}
                </div>
              ))
          ) : (
            <div className="p-4 rounded-xl bg-amber-50/50 dark:bg-stone-800/30 text-xs text-amber-800 dark:text-amber-300 italic">
              Verified translation currently in review by editorial scholars.
            </div>
          )}
        </div>
      </div>

      {/* Scholarly Extensions: Padavibhaga & Traditional Commentaries */}
      {(wordList.length > 0 || commentaryList.length > 0) && (
        <div className="mt-5 pt-4 border-t border-stone-100 dark:border-stone-800 flex flex-wrap gap-3">
          {wordList.length > 0 && (
            <button
              onClick={() => setShowPadavibhaga(!showPadavibhaga)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-amber-600 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-600" />
              <span>Word-by-Word Meaning (Padavibhaga)</span>
              {showPadavibhaga ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          {commentaryList.length > 0 && (
            <button
              onClick={() => setShowCommentaries(!showCommentaries)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-amber-600 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Traditional Commentaries ({commentaryList.length})</span>
              {showCommentaries ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      )}

      {showPadavibhaga && wordList.length > 0 && (
        <div className="mt-4 p-4 rounded-xl bg-[#FAF6F0]/80 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 overflow-x-auto">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-3">
            Authenticated Word-by-Word Sanskrit Analysis (Padavibhāga)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {wordList.map((w, idx) => (
              <div key={idx} className="p-2.5 rounded-lg bg-white dark:bg-[#1A1816] border border-stone-200/70 dark:border-stone-800 text-xs space-y-0.5">
                <div className="font-sanskrit font-bold text-stone-900 dark:text-stone-100">
                  {w.word} <span className="font-serif italic font-normal text-stone-500">({w.transliteration})</span>
                </div>
                <div className="text-stone-700 dark:text-stone-300">{w.englishMeaning}</div>
                {w.teluguMeaning && <div className="text-[11px] font-telugu text-amber-800 dark:text-amber-400">{w.teluguMeaning}</div>}
                {w.hindiMeaning && <div className="text-[11px] font-hindi text-stone-500">{w.hindiMeaning}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {showCommentaries && commentaryList.length > 0 && (
        <div className="mt-4 space-y-3">
          {commentaryList.map((c, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-300">
                  {c.author} — <span className="italic font-normal">{c.workTitle}</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white dark:bg-stone-900 text-stone-500 border border-stone-200 dark:border-stone-700">
                  {c.tradition}
                </span>
              </div>
              <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                {c.commentaryText}
              </p>
              <p className="text-[10px] text-stone-400 italic">
                Source Record: {c.publisher}{c.publicationYear ? ` (${c.publicationYear})` : ''} • {c.spdxLicenseId || 'CC-PD-Mark'}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Inline Dharma AI Verse Explainer Drawer */}
      {aiExplainOpen && (
        <div className="mt-4 p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-800/60 space-y-2 text-xs">
          <div className="flex items-center justify-between font-bold text-amber-900 dark:text-amber-300">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Dharma AI Scholarly Reference Summary ({passage.displayReference})
            </span>
            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">Source-Grounded</span>
          </div>
          {aiExplainLoading ? (
            <p className="text-stone-500 animate-pulse">Retrieving grounded analysis and attribution records...</p>
          ) : aiExplainData?.error ? (
            <p className="text-amber-800 dark:text-amber-300">{aiExplainData.error}</p>
          ) : aiExplainData?.found ? (
            <div className="space-y-2 text-stone-700 dark:text-stone-300">
              <p>
                <strong>Verified Edition:</strong> {aiExplainData.edition?.name} ({aiExplainData.edition?.publisher}, {aiExplainData.edition?.publicationYear || 'Public Domain'})
              </p>
              {aiExplainData.padavibhagaStatus === 'NOT_YET_DIGITIZED' && (
                <p className="italic text-stone-500">
                  Word-by-word padavibhaga for this verse has not yet been digitized; displaying verified primary scripture text and scholarly translations only.
                </p>
              )}
              {aiExplainData.wordByWordMeaning?.length > 0 && (
                <p>
                  <strong>Key Sanskrit Terms:</strong>{' '}
                  {aiExplainData.wordByWordMeaning.slice(0, 5).map(w => `${w.word} (${w.englishMeaning})`).join(' • ')}
                </p>
              )}
              {aiExplainData.commentaries?.length > 0 && (
                <p>
                  <strong>Classical Commentary ({aiExplainData.commentaries[0].author}):</strong> {aiExplainData.commentaries[0].commentaryText}
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}

      {noteOpen && (
        <div className="mt-6 pt-4 border-t border-stone-200 dark:border-stone-800">
          <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-2">
            Personal Reflection & Study Notes (Private)
          </label>
          <textarea
            rows="3"
            placeholder="Write your personal insights, contemplation, or grammatical notes for this passage..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            className="w-full text-sm p-3 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-stone-400">
              {noteSaved ? 'Note saved to your dashboard!' : 'Saved to your profile'}
            </span>
            <button
              onClick={handleSaveNote}
              className="px-4 py-1.5 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 transition-colors"
            >
              Save Note
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
