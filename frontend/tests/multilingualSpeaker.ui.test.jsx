import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ReaderProvider } from '@/context/ReaderContext';
import TypographyControls from '@/components/reader/TypographyControls';
import VerseCard from '@/components/reader/VerseCard';
import AudioBar from '@/components/reader/AudioBar';
import { buildTtsUrl, clearTtsAudioCache, prewarmChapterChants, splitSanskritChantChunks } from '@/utils/ttsAudioCache';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(() => ({ user: null })),
}));

jest.mock('@/services/api', () => {
  const actual = jest.requireActual('@/services/api');
  return {
    ...actual,
    api: {
      get: jest.fn(),
      post: jest.fn(),
    },
  };
});

const SAMPLE_PASSAGE = {
  _id: '69a000000000000000000047',
  displayReference: 'BG 2.47',
  passageNumber: 47,
  sanskritText: 'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ॥ २-४७ ॥',
  transliteration: 'karmaṇyevādhikāraste mā phaleṣu kadācana || 2-47 ||',
  teluguScript: 'కర్మణ్యేవాధికారస్తే మా ఫలేషు కదాచన || ౨-౪౭ ||',
  verificationStatus: 'VERIFIED',
  translations: [
    {
      language: 'en',
      translatedText: 'Your right is to action alone, never to its fruits.',
    },
  ],
  wordByWordMeaning: [],
  commentaries: [
    {
      author: 'Adi Shankaracharya',
      workTitle: 'Gita Bhashya',
      tradition: 'Advaita Vedanta',
      language: 'en',
      commentaryText: 'Perform duty without attachment to outcomes.',
    },
  ],
};

describe('Multilingual Indian Scripts, AI Translation & Vāgdhenu Shloka Chanting UI', () => {
  beforeEach(() => {
    localStorage.clear();
    clearTtsAudioCache();
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
  });

  test('switches Indian scripts dynamically, renders AI translation without Speak buttons, and opens Vāgdhenu chant player', async () => {
    api.post.mockResolvedValueOnce({
      success: true,
      data: {
        passageId: SAMPLE_PASSAGE._id,
        displayReference: 'BG 2.47',
        language: 'ta',
        languageName: 'Tamil',
        nativeName: 'தமிழ்',
        translatedText: 'கடமையைச் செய்ய மட்டுமே உனக்கு உரிமை உண்டு.',
        explanation: 'உன் கடமையை மட்டும் செய்; பலனை எதிர்பார்க்காதே.',
        isAiGenerated: true,
        disclaimer: 'AI-generated meaning translation for study convenience.',
      },
    });

    useAuth.mockReturnValue({
      user: {
        _id: 'user-ta-1',
        role: 'premium_user',
        preferences: { preferredLanguage: 'ta', scriptPreference: 'tamil' },
      },
      isPremium: true,
    });

    const { rerender } = render(
      <ReaderProvider>
        <TypographyControls />
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );

    expect(screen.queryByLabelText('Reading Script (Lipi)')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('AI Translate Language')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Choose Indian language for AI translation')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Translations:$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/संस्कृत अन्वय/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/English Translation/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/IAST Rom\./i)).not.toBeInTheDocument();
    expect(screen.queryByText(/AI Study/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^AI Translate$/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/Translate meaning into any Indian language with AI/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/Copy Verse with Translations/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/Add Personal Note/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Voice: Custom/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Voice: Standard/i)).not.toBeInTheDocument();
    expect(screen.getByTitle(/Save Bookmark/i)).toBeInTheDocument();
    expect(screen.getByText(/Listen/i)).toBeInTheDocument();

    expect(screen.getByText(/கர்மண்யேவாதிகாரஸ்தே/)).toBeInTheDocument();
    expect(screen.queryByText(/karmaṇyevādhikāraste/i)).not.toBeInTheDocument();

    // Updating profile script preference switches reading script cleanly
    useAuth.mockReturnValue({
      user: {
        _id: 'user-ta-1',
        role: 'premium_user',
        preferences: { preferredLanguage: 'ta', scriptPreference: 'kannada' },
      },
      isPremium: true,
    });
    rerender(
      <ReaderProvider>
        <TypographyControls />
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );
    expect(screen.getByText(/ಕರ್ಮಣ್ಯೇವಾಧಿಕಾರಸ್ತೇ/)).toBeInTheDocument();
    expect(screen.queryByText(/karmaṇyevādhikāraste/i)).not.toBeInTheDocument();

    useAuth.mockReturnValue({
      user: {
        _id: 'user-ta-1',
        role: 'premium_user',
        preferences: { preferredLanguage: 'ta', scriptPreference: 'iast' },
      },
      isPremium: true,
    });
    rerender(
      <ReaderProvider>
        <TypographyControls />
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );
    expect(screen.getByText(/karmaṇyevādhikāraste/i)).toBeInTheDocument();

    const translateBtn = screen.getByText('Translate Now');
    fireEvent.click(translateBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/ai/translate-passage',
        expect.objectContaining({
          targetLanguage: 'ta',
          reference: 'BG 2.47',
        }),
        expect.any(Object)
      );
      expect(screen.getByText(/கடமையைச் செய்ய மட்டுமே உனக்கு உரிமை உண்டு/)).toBeInTheDocument();
      expect(screen.getByText(/Simple Explanation/i)).toBeInTheDocument();
      expect(screen.getByText(/பலனை எதிர்பார்க்காதே/)).toBeInTheDocument();
    });

    // Neither AI Translation card nor Commentary section has a Speak button or disclaimer footer
    expect(screen.queryByRole('button', { name: /^Speak$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/AI-generated meaning/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(/Commentaries/i));
    await waitFor(() => {
      expect(screen.getByText(/Adi Shankaracharya/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^Speak$/i })).not.toBeInTheDocument();

    const speakShlokaBtn = screen.getByText('Speak Shloka');
    fireEvent.click(speakShlokaBtn);

    await waitFor(() => {
      expect(screen.getByLabelText('Close Audio Player')).toBeInTheDocument();
    });
    expect(buildTtsUrl({ text: 'கடமையைச் செய்ய மட்டுமே', lang: 'ta' })).toBe('');
  });

  test('pre-warms & caches Vāgdhenu chant on hover and shows Chant Unavailable without browser fallback on 503', async () => {
    useAuth.mockReturnValue({
      user: {
        _id: 'user-sa-warm',
        role: 'premium_user',
        preferences: { preferredLanguage: 'en', scriptPreference: 'devanagari' },
      },
      isPremium: true,
    });

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:mock-sanskrit-audio');
    URL.revokeObjectURL = jest.fn();

    const playSpy = jest
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve());

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: {
        get: (name) => (String(name).toLowerCase() === 'x-tts-engine' ? 'vagdhenu' : null),
      },
      blob: jest.fn().mockResolvedValue(new Blob(['RIFF'], { type: 'audio/wav' })),
    });

    const { rerender } = render(
      <ReaderProvider>
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );

    const speakShlokaBtn = screen.getByText('Speak Shloka');
    fireEvent.mouseEnter(speakShlokaBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    // Clicking Speak Shloka reuses cached objectUrl without triggering a second network TTS fetch
    fireEvent.click(speakShlokaBtn);

    await waitFor(() => {
      expect(screen.getByLabelText('Close Audio Player')).toBeInTheDocument();
      expect(screen.getByText('Vāgdhenu Chant')).toBeInTheDocument();
      expect(playSpy).toHaveBeenCalled();
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Offline / 503 Vāgdhenu error reports Chant Unavailable cleanly and NEVER invokes SpeechSynthesis
    clearTtsAudioCache();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    const mockSpeak = jest.fn();
    window.speechSynthesis = {
      cancel: jest.fn(),
      speak: mockSpeak,
      pause: jest.fn(),
      resume: jest.fn(),
      getVoices: jest.fn(() => [{ name: 'Indian Hindi', lang: 'hi-IN' }]),
    };

    fireEvent.click(screen.getByLabelText('Close Audio Player'));
    rerender(
      <ReaderProvider>
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );
    fireEvent.click(screen.getByText('Speak Shloka'));

    await waitFor(() => {
      expect(screen.getByText('Chant Unavailable')).toBeInTheDocument();
      expect(screen.getByText(/Vāgdhenu Sanskrit chanting is currently unavailable/i)).toBeInTheDocument();
    });
    expect(mockSpeak).not.toHaveBeenCalled();

    playSpy.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  test('displays Vāgdhenu Chant badge for Listen & Speak Shloka and never queues AI meaning audio', async () => {
    useAuth.mockReturnValue({
      user: {
        _id: 'user-vagdhenu-1',
        role: 'premium_user',
        preferences: { preferredLanguage: 'te', scriptPreference: 'telugu' },
      },
      isPremium: true,
    });

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:mock-tts-segment');
    URL.revokeObjectURL = jest.fn();

    const playSpy = jest
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve());

    // 1. Pre-generated static Vāgdhenu chant URL plays Sanskrit directly via Listen without queuing Telugu meaning TTS
    const passageWithChant = {
      ...SAMPLE_PASSAGE,
      audio: {
        audioUrl: '/audio/chants/bhagavad-gita/2/47.wav',
        reciter: 'Vāgdhenu (IISc Meter-Aware Chant)',
      },
      translations: [
        {
          language: 'te',
          translatedText: 'నీకు కర్మ చేయుటయందే అధికారము కలదు.',
        },
      ],
    };

    global.fetch = jest.fn();

    const { rerender } = render(
      <ReaderProvider>
        <VerseCard passage={passageWithChant} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );

    fireEvent.click(screen.getByText('Listen'));

    await waitFor(() => {
      expect(screen.getByText('Vāgdhenu Chant')).toBeInTheDocument();
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(screen.queryByTitle('Skip to Translation Audio')).not.toBeInTheDocument();
    expect(screen.queryByText('Neural Voice')).not.toBeInTheDocument();

    // 2. When no static audioUrl exists, Speak Shloka fetches Sanskrit Vāgdhenu WAV strictly
    clearTtsAudioCache();
    fireEvent.click(screen.getByLabelText('Close Audio Player'));

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: {
        get: (name) => (String(name).toLowerCase() === 'x-tts-engine' ? 'vagdhenu' : null),
      },
      blob: jest.fn().mockResolvedValue(new Blob(['RIFF'], { type: 'audio/wav' })),
    });

    rerender(
      <ReaderProvider>
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );

    fireEvent.click(screen.getByText('Speak Shloka'));

    await waitFor(() => {
      expect(screen.getByText('Vāgdhenu Chant')).toBeInTheDocument();
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toContain('lang=sa');

    playSpy.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  test('prewarmChapterChants queues uncached chapter verses once cleanly without re-posting', () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ success: true, data: { alreadyCached: 0, queued: 1, total: 1 } }),
    });

    const passages = [
      SAMPLE_PASSAGE,
      {
        _id: 'prewarm-skip-static',
        sanskritText: 'ईशा वास्यमिदं सर्वम्',
        audio: { audioUrl: '/audio/chants/isha/1/1.wav' },
      },
    ];

    prewarmChapterChants(passages, 'bhagavad-gita:2');
    prewarmChapterChants(passages, 'bhagavad-gita:2'); // deduplicated cleanly

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toContain('/ai/tts/prewarm');
    expect(global.fetch.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ lang: 'sa', items: [{ text: SAMPLE_PASSAGE.sanskritText }], replace: true }),
      })
    );
  });

  test('splits long Vedic prose passages into fast opening and sequential follow-up chunks', () => {
    // Normal short shloka stays a single unbroken chant
    expect(splitSanskritChantChunks(SAMPLE_PASSAGE.sanskritText)).toEqual([SAMPLE_PASSAGE.sanskritText]);

    // Long Taittiriya Samhita prose passage splits by danda with a short opening chunk for rapid start
    const longVedicProse =
      '१ ॥ अन्नाद्यस्यावरुद्ध्यै । अथो प्रैव तेन जायन्ते । एकविंशो भवति प्रतिष्ठित्यै । ' +
      'अथो रुचम् एवात्मन् दधते त्रिणवो भवति विजित्यायै त्रयस्त्रिंशो भवति प्रतिष्ठित्यै । ' +
      'सदोहविर्धानानि एतेन षड्रात्रेण यजेरन् । आश्वत्थी हविर्धानं चाग्नीध्रं च भवतः । ' +
      'चक्रावती भवतः सुवर्गस्य लोकस्य समष्ट्यै । एकविंशः सप्तदशः पञ्चदशस्त्रिवृदिति ।';
    const chunks = splitSanskritChantChunks(longVedicProse);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].length).toBeLessThanOrEqual(150);
    expect(chunks[0]).not.toMatch(/^१/);
    expect(chunks[0]).toContain('अन्नाद्यस्यावरुद्ध्यै ।');
  });

  test('blocks Vāgdhenu shloka chanting for Free users and prompts Upgrade to Pro without fetching TTS', async () => {
    useAuth.mockReturnValue({
      user: {
        _id: 'user-free-nochants',
        role: 'user',
        preferences: { preferredLanguage: 'en', scriptPreference: 'devanagari' },
        entitlement: { isPro: false, chantAllowed: false, dailyAiRemaining: 3 },
      },
      isPremium: false,
    });

    global.fetch = jest.fn();

    render(
      <ReaderProvider>
        <VerseCard passage={SAMPLE_PASSAGE} chapterTitle="Sankhya Yoga" scriptureTitle="Bhagavad Gita" />
        <AudioBar />
      </ReaderProvider>
    );

    const lockedSpeak = screen.getByRole('button', { name: /Speak Shloka \(Pro\)/i });
    const lockedListen = screen.getByRole('button', { name: /Listen \(Pro\)/i });
    fireEvent.mouseEnter(lockedSpeak);
    fireEvent.click(lockedSpeak);

    await waitFor(() => {
      expect(screen.getByText(/Sanskrit shloka chanting is available exclusively for Pro members/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Upgrade to Pro/i })).toHaveAttribute('href', '/pricing');
    });
    expect(lockedListen).toBeInTheDocument();
    expect(screen.queryByLabelText('Close Audio Player')).not.toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
