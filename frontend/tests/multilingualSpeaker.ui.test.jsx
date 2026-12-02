import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ReaderProvider } from '@/context/ReaderContext';
import TypographyControls from '@/components/reader/TypographyControls';
import VerseCard from '@/components/reader/VerseCard';
import AudioBar from '@/components/reader/AudioBar';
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
  commentaries: [],
};

describe('Multilingual Indian Scripts, AI Translation & Speaker Playback UI', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    window.speechSynthesis = {
      cancel: jest.fn(),
      speak: jest.fn(),
      pause: jest.fn(),
      resume: jest.fn(),
      getVoices: jest.fn(() => []),
    };
    window.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
    };
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
  });

  test('switches Indian scripts dynamically, fetches AI translation, and opens speaker player', async () => {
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
        preferences: { preferredLanguage: 'ta', scriptPreference: 'tamil' },
      },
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
        preferences: { preferredLanguage: 'ta', scriptPreference: 'kannada' },
      },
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
        preferences: { preferredLanguage: 'ta', scriptPreference: 'iast' },
      },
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

    const speakShlokaBtn = screen.getByText('Speak Shloka');
    fireEvent.click(speakShlokaBtn);

    await waitFor(() => {
      expect(screen.getByLabelText('Close Audio Player')).toBeInTheDocument();
    });
  });
});
