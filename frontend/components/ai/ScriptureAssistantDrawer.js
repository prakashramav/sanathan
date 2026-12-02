'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { 
  X, 
  Send, 
  Sparkles, 
  BookOpen, 
  Copy, 
  Check, 
  RotateCcw,
  Bookmark,
  ShieldCheck,
  Search,
  GitCompare,
  Maximize2,
  AlertTriangle,
  Volume2
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useOptionalReader } from '@/context/ReaderContext';

const SUGGESTED_QUERIES = [
  { label: 'Nishkama Karma (BG 2.47)', query: 'What is the essence of Nishkama Karma in the Bhagavad Gita?', lang: 'en' },
  { label: 'ఈశావాస్యోపనిషత్ మంత్రం 1', query: 'ఈశావాస్యోపనిషత్తులోని మొదటి మంత్రం యొక్క అర్థం మరియు తాత్పర్యం ఏమిటి?', lang: 'te' },
  { label: 'आत्मा की अमरता (गीता २.२०)', query: 'भगवद्गीता के द्वितीय अध्याय में आत्मा की अमरता के विषय में क्या कहा गया है?', lang: 'hi' },
  { label: 'Gayatri Mantra (RV 3.62.10)', query: 'Provide the original Sanskrit text, meter, and Sayana commentary of RV 3.62.10 Gayatri Mantra.', lang: 'en' },
  { label: 'Vidya & Avidya (Isha Up. 11)', query: 'How does Isha Upanishad synthesize Vidya and Avidya?', lang: 'en' },
];

const INITIAL_WELCOME = {
  id: 'welcome',
  role: 'assistant',
  text: 'Ask any question in Sanskrit, Telugu, Hindi, or English. Every response strictly distinguishes Direct Scripture Quotations, Authenticated Translations, Traditional Commentaries, and Source-Grounded Explanation.',
  grounded: true,
  citations: ['BG 2.47', 'Isha Up. 1', 'RV 3.62.10'],
  directQuotations: [],
  translations: [],
  commentaries: [],
  aiExplanation: '',
  sources: [],
};

export default function ScriptureAssistantDrawer({ isOpen, onClose, embedded = false }) {
  const { user } = useAuth();
  const reader = useOptionalReader();
  const [activeTab, setActiveTab] = useState('chat'); // 'chat' | 'semantic' | 'compare'
  const [messages, setMessages] = useState([INITIAL_WELCOME]);
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState('en');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [bookmarkedRefs, setBookmarkedRefs] = useState({});
  const [semanticResults, setSemanticResults] = useState([]);
  const [compareResult, setCompareResult] = useState(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('sanatana_ai_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      if (messages.length > 1) {
        localStorage.setItem('sanatana_ai_history', JSON.stringify(messages.slice(-15)));
      }
    } catch {
      // ignore
    }
    if (isOpen || embedded) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, embedded]);

  const handleResetHistory = () => {
    setMessages([INITIAL_WELCOME]);
    localStorage.removeItem('sanatana_ai_history');
  };

  const handleChatSend = async (queryText = null, queryLang = null) => {
    const textToSend = queryText || input;
    const activeLang = queryLang || language;
    if (!textToSend.trim() || loading) return;

    const userMsg = { id: 'user-' + Date.now(), role: 'user', text: textToSend };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setLoading(true);

    try {
      const historyPayload = updatedMessages
        .filter((m) => m.id !== 'welcome')
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.aiExplanation || m.text || '' }));

      const res = await api.post('/ai/chat', {
        message: textToSend,
        language: activeLang,
        conversationHistory: historyPayload,
      });

      if (res.success && res.data) {
        setMessages([
          ...updatedMessages,
          {
            id: 'bot-' + Date.now(),
            role: 'assistant',
            text: res.data.answer,
            grounded: res.data.grounded,
            citations: res.data.citations || [],
            directQuotations: res.data.directQuotations || [],
            translations: res.data.translations || [],
            commentaries: res.data.commentaries || [],
            aiExplanation: res.data.aiExplanation || '',
            sources: res.data.sources || [],
          },
        ]);
      } else {
        throw new Error(res.error?.message || 'Dharma AI service could not complete this query.');
      }
    } catch (err) {
      setMessages([
        ...updatedMessages,
        {
          id: 'err-' + Date.now(),
          role: 'assistant',
          grounded: false,
          text: err.message || 'Unable to connect to the Sanatana Dharma AI service. No unverified or fabricated verse was generated.',
          citations: [],
          directQuotations: [],
          translations: [],
          commentaries: [],
          aiExplanation: '',
          sources: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSemanticSearch = async (e) => {
    e.preventDefault();
    if (input.trim().length < 2 || loading) return;
    setLoading(true);
    try {
      const res = await api.get(`/ai/semantic-search?q=${encodeURIComponent(input.trim())}&limit=6`);
      setSemanticResults(res.success && res.data?.results ? res.data.results : []);
    } finally {
      setLoading(false);
    }
  };

  const handleCrossCompare = async (e) => {
    e.preventDefault();
    if (input.trim().length < 2 || loading) return;
    setLoading(true);
    try {
      const res = await api.get(`/ai/cross-compare?theme=${encodeURIComponent(input.trim())}&language=${language}`);
      setCompareResult(res.success ? res.data : null);
    } finally {
      setLoading(false);
    }
  };

  const handleBookmarkSource = async (src) => {
    if (!user) {
      alert('Please sign in to bookmark scripture passages to your dashboard.');
      return;
    }
    if (!src.passageId) {
      alert('Bookmarking requires live MongoDB passage ID; open the verse in Reader to bookmark.');
      return;
    }
    const res = await api.post('/user/bookmarks', { passageId: src.passageId, label: src.displayReference });
    if (res.success) {
      setBookmarkedRefs((prev) => ({ ...prev, [src.displayReference]: res.data?.bookmarked ?? true }));
    }
  };

  const copyText = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (!isOpen && !embedded) return null;

  const panelContent = (
    <div
      className={
        embedded
          ? 'w-full h-[78vh] min-h-[600px] bg-[#FAF7F2] dark:bg-[#161412] text-stone-900 dark:text-stone-100 rounded-3xl shadow-card border border-stone-200 dark:border-stone-800 flex flex-col overflow-hidden'
          : 'w-full max-w-2xl h-full bg-[#FAF7F2] dark:bg-[#161412] text-stone-900 dark:text-stone-100 shadow-2xl flex flex-col border-l border-stone-200 dark:border-stone-800 transition-all'
      }
    >
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-stone-800 bg-white/80 dark:bg-[#1A1816]/80 backdrop-blur space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif font-bold text-base flex items-center gap-2">
                <span>Dharma AI Research Assistant</span>
                <span className="hidden sm:inline-flex text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> LlamaIndex RAG
                </span>
              </h2>
              <p className="text-[11px] text-stone-500">
                Source-grounded citations • Zero fabricated scripture
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Assistant Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="text-xs font-medium rounded-lg px-2 py-1.5 bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-200 focus:outline-none"
            >
              <option value="en">English</option>
              <option value="te">తెలుగు (Telugu)</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="sa">संस्कृतम् (Sanskrit)</option>
            </select>

            {activeTab === 'chat' && (
              <button
                onClick={handleResetHistory}
                className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-500"
                title="Clear Conversation History"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            {!embedded && (
              <Link
                href="/ai"
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-500"
                title="Open Full AI Workspace"
              >
                <Maximize2 className="w-4 h-4" />
              </Link>
            )}

            {!embedded && (
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-500"
                aria-label="Close AI Drawer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('chat')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
              activeTab === 'chat' ? 'bg-amber-600 text-white' : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Scripture AI Chat
          </button>
          <button
            onClick={() => setActiveTab('semantic')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
              activeTab === 'semantic' ? 'bg-amber-600 text-white' : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
            }`}
          >
            <Search className="w-3.5 h-3.5" /> Semantic Search
          </button>
          <button
            onClick={() => setActiveTab('compare')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
              activeTab === 'compare' ? 'bg-amber-600 text-white' : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" /> Cross-Compare
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
        {activeTab === 'chat' && (
          <>
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[95%] p-4 rounded-2xl text-xs sm:text-sm leading-relaxed space-y-3 ${
                    m.role === 'user'
                      ? 'bg-amber-600 text-white rounded-br-none shadow-md'
                      : 'bg-white dark:bg-[#201D1A] border border-stone-200 dark:border-stone-800 rounded-bl-none shadow-subtle w-full'
                  }`}
                >
                  {m.role === 'user' && <div>{m.text}</div>}

                  {m.role === 'assistant' && !m.grounded && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>{m.text}</span>
                    </div>
                  )}

                  {m.role === 'assistant' && m.grounded && m.id === 'welcome' && (
                    <p className="text-stone-700 dark:text-stone-300 text-xs">{m.text}</p>
                  )}

                  {/* Structured 4-layer Scholarly Answer Cards */}
                  {m.role === 'assistant' && m.grounded && m.directQuotations && m.directQuotations.length > 0 && (
                    <div className="space-y-3">
                      {m.directQuotations.map((q, qi) => (
                        <div key={qi} className="p-3.5 rounded-xl bg-[#FAF6F0] dark:bg-[#141211] border border-stone-200/80 dark:border-stone-800 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-400">
                            <span>DIRECT SCRIPTURE QUOTATION • {q.displayReference}</span>
                            {q.meter && <span className="font-mono text-stone-400 font-normal">Meter: {q.meter}</span>}
                          </div>
                          <p className="font-sanskrit text-base sm:text-lg font-medium text-stone-900 dark:text-stone-50 whitespace-pre-line">
                            {language === 'te' && q.teluguScript ? q.teluguScript : q.sanskritText}
                          </p>
                          <p className="font-serif italic text-xs text-stone-500 whitespace-pre-line">
                            {q.transliteration}
                          </p>
                          {q.edition && (
                            <p className="text-[10px] text-stone-400">
                              Canonical Text ({q.edition.spdxLicenseId || 'CC-PD-Mark'})
                            </p>
                          )}
                        </div>
                      ))}

                      {m.translations && m.translations.length > 0 && (
                        <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/60 dark:border-stone-800 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            Authenticated Translation
                          </p>
                          {(m.translations.filter((t) => t.language === language).length > 0
                            ? m.translations.filter((t) => t.language === language)
                            : m.translations.slice(0, 1)
                          ).map((t, ti) => (
                            <div key={ti} className="space-y-1">
                              <p className="text-xs text-stone-800 dark:text-stone-200">{t.translatedText}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {m.commentaries && m.commentaries.length > 0 && (
                        <div className="p-3 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                            Traditional Commentary ({m.commentaries[0].author} — {m.commentaries[0].workTitle})
                          </p>
                          <p className="text-xs text-stone-700 dark:text-stone-300">{m.commentaries[0].commentaryText}</p>
                        </div>
                      )}

                      {m.aiExplanation && (
                        <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            AI-Generated Source-Grounded Explanation
                          </p>
                          <p className="text-xs text-stone-700 dark:text-stone-300">{m.aiExplanation}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Source Citation Cards with Bookmark & Open Reader links */}
                  {m.sources && m.sources.length > 0 && (
                    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
                      <span className="text-[10px] text-stone-400 uppercase font-bold">Verified Source Cards:</span>
                      <div className="grid grid-cols-1 gap-1.5">
                        {m.sources.map((src, sIdx) => (
                          <div key={sIdx} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 text-[11px]">
                            <Link
                              href={`/scriptures/${src.scriptureSlug || 'bhagavad-gita'}/chapter/${src.chapterNumber || 1}#verse-${src.passageNumber || 1}`}
                              onClick={() => { if (!embedded && onClose) onClose(); }}
                              className="font-mono font-bold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1.5"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>{src.displayReference} ({src.scripture})</span>
                            </Link>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => handleBookmarkSource(src)}
                                className={`hover:text-amber-600 flex items-center gap-0.5 ${bookmarkedRefs[src.displayReference] ? 'text-amber-600 font-bold' : 'text-stone-400'}`}
                                title="Bookmark Cited Verse"
                              >
                                <Bookmark className="w-3 h-3" />
                                <span>{bookmarkedRefs[src.displayReference] ? 'Saved' : 'Save'}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {m.role === 'assistant' && (
                    <div className="pt-1 flex items-center justify-between text-[10px] text-stone-400">
                      <span>{m.grounded ? 'Strictly Grounded in Corpus' : 'Guardrail Triggered'}</span>
                      <div className="flex items-center gap-3">
                        {reader?.setCurrentAudio && (
                          <button
                            onClick={() => {
                              const segments = [];
                              if (m.directQuotations?.[0]?.sanskritText) {
                                segments.push({
                                  text: m.directQuotations[0].sanskritText,
                                  lang: 'sa',
                                  label: `Shloka (${m.directQuotations[0].displayReference || 'Sanskrit'})`,
                                });
                              }
                              const expText =
                                m.translations?.[0]?.translatedText || m.aiExplanation || m.text;
                              if (expText) {
                                segments.push({
                                  text: expText,
                                  lang: m.translations?.[0]?.language || language || 'en',
                                  label: 'AI Explanation',
                                });
                              }
                              if (segments.length > 0) {
                                reader.setCurrentAudio({
                                  passageId: m.id,
                                  reference: m.citations?.[0] || 'Dharma AI Study',
                                  segments,
                                });
                              }
                            }}
                            className="hover:text-amber-600 flex items-center gap-1 transition-colors text-amber-700 dark:text-amber-400 font-medium"
                            title="Read out shloka and explanation in custom narrator voice"
                          >
                            <Volume2 className="w-3 h-3" /> <span>Speak</span>
                          </button>
                        )}
                        <button
                          onClick={() => copyText(m.id, m.text)}
                          className="hover:text-amber-600 flex items-center gap-1 transition-colors"
                        >
                          {copiedId === m.id ? (
                            <><Check className="w-3 h-3 text-emerald-600" /> <span className="text-emerald-600">Copied</span></>
                          ) : (
                            <><Copy className="w-3 h-3" /> <span>Copy Answer</span></>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 p-4 rounded-2xl bg-white dark:bg-[#201D1A] border border-stone-200 dark:border-stone-800 text-xs text-stone-500 animate-pulse">
                <Sparkles className="w-4 h-4 text-amber-600 animate-spin" />
                <span>Retrieving verified verses via LlamaIndex + Qdrant...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}

        {activeTab === 'semantic' && (
          <div className="space-y-4">
            <p className="text-xs text-stone-500">
              Enter a philosophical concept, question, or phrase in Sanskrit, Telugu, Hindi, or English to search vector embeddings in Qdrant.
            </p>
            {semanticResults.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-white dark:bg-[#201D1A] border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                Try searching concepts like <strong>&ldquo;immutability of the Self&rdquo;</strong>, <strong>&ldquo;Gayatri&rdquo;</strong>, or <strong>&ldquo;Vidya and Avidya&rdquo;</strong>.
              </div>
            ) : (
              semanticResults.map((r, i) => (
                <div key={i} className="p-4 rounded-2xl bg-white dark:bg-[#201D1A] border border-stone-200 dark:border-stone-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <Link
                      href={`/scriptures/${r.passage.scriptureSlug || 'bhagavad-gita'}/chapter/${r.passage.chapterNumber || 1}#verse-${r.passage.passageNumber || 1}`}
                      className="font-mono font-bold text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      {r.passage.displayReference} — {r.passage.scripture}
                    </Link>
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      Score: {r.score}
                    </span>
                  </div>
                  <p className="font-sanskrit text-base text-stone-900 dark:text-stone-100 whitespace-pre-line">
                    {r.passage.sanskritText}
                  </p>
                  <p className="text-stone-600 dark:text-stone-300">
                    {(r.passage.translations || []).find((t) => t.language === language)?.translatedText || r.passage.translations?.[0]?.translatedText}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'compare' && (
          <div className="space-y-4">
            <p className="text-xs text-stone-500">
              Compare how themes like <strong>Karma</strong>, <strong>Atman</strong>, or <strong>Dharma</strong> appear across Bhagavad Gita, Isha Upanishad, and Rigveda.
            </p>
            {compareResult ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300 uppercase text-[10px]">
                    Cross-Scripture Grounded Synthesis ({compareResult.theme})
                  </p>
                  <p className="text-stone-700 dark:text-stone-300">{compareResult.scholarlySynthesis}</p>
                </div>
                {Object.entries(compareResult.comparisons || {}).map(([scripName, items]) => (
                  <div key={scripName} className="space-y-2">
                    <h3 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100">{scripName}</h3>
                    {items.map((item, idx) => (
                      <div key={idx} className="p-3.5 rounded-xl bg-white dark:bg-[#201D1A] border border-stone-200 dark:border-stone-800 space-y-1 text-xs">
                        <Link
                          href={`/scriptures/${item.scriptureSlug || 'bhagavad-gita'}/chapter/${item.chapterNumber || 1}`}
                          className="font-mono font-bold text-amber-700 dark:text-amber-400 hover:underline"
                        >
                          {item.displayReference}
                        </Link>
                        <p className="font-sanskrit text-sm text-stone-900 dark:text-stone-100">{item.sanskritText}</p>
                        {item.translation && <p className="text-stone-600 dark:text-stone-300">{item.translation.translatedText}</p>}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center rounded-2xl bg-white dark:bg-[#201D1A] border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                Enter a theme below (e.g., <strong>karma</strong>, <strong>atman</strong>, <strong>truth</strong>) to run a cross-scripture comparison.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Suggested Queries */}
      {activeTab === 'chat' && (
        <div className="p-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 overflow-x-auto">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {SUGGESTED_QUERIES.map((sq, i) => (
              <button
                key={i}
                onClick={() => {
                  setLanguage(sq.lang);
                  handleChatSend(sq.query, sq.lang);
                }}
                className="px-2.5 py-1 rounded-full text-[11px] bg-white dark:bg-[#1E1C1A] border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-amber-500 hover:text-amber-600 transition-colors"
              >
                {sq.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input Bar */}
      <div className="p-4 border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1A1816]">
        <form
          onSubmit={(e) => {
            if (activeTab === 'semantic') return handleSemanticSearch(e);
            if (activeTab === 'compare') return handleCrossCompare(e);
            e.preventDefault();
            return handleChatSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            placeholder={
              activeTab === 'semantic'
                ? 'Enter concept for semantic vector search...'
                : activeTab === 'compare'
                ? 'Enter theme to compare across scriptures (e.g., Karma, Atman)...'
                : language === 'te'
                ? 'శ్లోకము, మంత్రము లేదా ధర్మ ప్రశ్నను అడగండి...'
                : language === 'hi'
                ? 'श्लोक, मन्त्र अथवा धर्म सम्बन्धी प्रश्न पूछें...'
                : 'Ask a scripture question, verse meaning, or concept...'
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 px-4 py-2.5 text-xs sm:text-sm rounded-xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {activeTab === 'semantic' ? 'Search' : activeTab === 'compare' ? 'Compare' : 'Ask'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );

  if (embedded) return panelContent;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden flex justify-end bg-black/40 backdrop-blur-sm animate-fade-in">
      {panelContent}
    </div>
  );
}
