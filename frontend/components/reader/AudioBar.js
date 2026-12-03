'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useReader } from '@/context/ReaderContext';
import { getApiBaseUrl } from '@/services/api';
import { Play, Pause, X, Volume2, SkipForward, Loader2 } from 'lucide-react';

const BROWSER_TTS_LOCALE_MAP = {
  sa: 'hi-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  or: 'or-IN',
  pa: 'pa-IN',
  as: 'as-IN',
  ur: 'ur-IN',
  ne: 'ne-NP',
  en: 'en-IN',
  kok: 'kok-IN',
  mai: 'mai-IN',
  doi: 'doi-IN',
  mni: 'mni-IN',
  sd: 'sd-IN',
  bho: 'bho-IN',
};

export default function AudioBar() {
  const { currentAudio, setCurrentAudio } = useReader();
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [engineBadge, setEngineBadge] = useState('Neural Voice');

  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const abortRef = useRef(null);
  const playbackModeRef = useRef('none'); // 'html5' | 'speechSynthesis' | 'none'
  const speedRef = useRef(playbackSpeed);
  speedRef.current = playbackSpeed;

  const segments = React.useMemo(() => {
    if (!currentAudio) return [];
    if (Array.isArray(currentAudio.segments) && currentAudio.segments.length > 0) {
      return currentAudio.segments.filter((s) => (s.text && s.text.trim()) || s.audioUrl);
    }
    if (currentAudio.audioUrl) {
      return [
        {
          audioUrl: currentAudio.audioUrl,
          lang: currentAudio.lang || 'sa',
          label: currentAudio.reciter || 'Sacred Recitation',
          text: '',
        },
      ];
    }
    return [];
  }, [currentAudio]);

  const cleanupActiveAudio = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {}
      audioRef.current.removeAttribute('src');
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    playbackModeRef.current = 'none';
  }, []);

  const speakViaBrowser = useCallback((segment, speed, onDone, onFail) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !segment.text) {
      onFail();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(segment.text);
      const targetLocale = BROWSER_TTS_LOCALE_MAP[segment.lang] || 'en-IN';
      utterance.lang = targetLocale;
      utterance.rate = speed;

      const voices = window.speechSynthesis.getVoices() || [];
      const exactVoice =
        voices.find((v) => v.lang?.toLowerCase() === targetLocale.toLowerCase()) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(targetLocale.split('-')[0].toLowerCase()));
      if (exactVoice) utterance.voice = exactVoice;

      utterance.onstart = () => {
        playbackModeRef.current = 'speechSynthesis';
        setEngineBadge('Device Voice');
        setLoadingAudio(false);
        setIsPlaying(true);
      };
      utterance.onend = () => {
        onDone();
      };
      utterance.onerror = () => {
        onDone();
      };

      playbackModeRef.current = 'speechSynthesis';
      setEngineBadge('Device Voice');
      setLoadingAudio(false);
      setIsPlaying(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      onFail();
    }
  }, []);

  const playSegmentAt = useCallback(
    async (index) => {
      cleanupActiveAudio();
      if (!currentAudio || index >= segments.length) {
        setIsPlaying(false);
        setLoadingAudio(false);
        return;
      }

      const segment = segments[index];
      const advance = () => {
        if (index + 1 < segments.length) {
          setSegmentIndex(index + 1);
        } else {
          setIsPlaying(false);
        }
      };

      setLoadingAudio(true);

      // 1. If explicit pre-recorded human recitation URL exists, play it directly
      if (segment.audioUrl && audioRef.current) {
        try {
          audioRef.current.src = segment.audioUrl;
          audioRef.current.playbackRate = speedRef.current;
          playbackModeRef.current = 'html5';
          setEngineBadge('Authentic Chanting');
          setLoadingAudio(false);
          await audioRef.current.play();
          setIsPlaying(true);
          return;
        } catch {
          // Fall through to neural TTS if external audio file fails
        }
      }

      // 2. Try free neural TTS audio stream from FastAPI (/api/v1/ai/tts)
      if (segment.text && segment.text.trim()) {
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const params = new URLSearchParams({
            text: segment.text.slice(0, 1800),
            lang: segment.lang || 'sa',
            rate: '1.0',
          });
          const res = await fetch(`${getApiBaseUrl()}/ai/tts?${params.toString()}`, {
            credentials: 'include',
            signal: controller.signal,
          });
          if (res.ok) {
            const blob = await res.blob();
            if (controller.signal.aborted) return;
            const url = URL.createObjectURL(blob);
            objectUrlRef.current = url;
            if (audioRef.current) {
              audioRef.current.src = url;
              audioRef.current.playbackRate = speedRef.current;
              playbackModeRef.current = 'html5';
              setEngineBadge('Neural Voice');
              setLoadingAudio(false);
              await audioRef.current.play();
              setIsPlaying(true);
              return;
            }
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }

      // 3. Instant zero-cost fallback to native Browser SpeechSynthesis
      speakViaBrowser(segment, speedRef.current, advance, () => {
        setLoadingAudio(false);
        setIsPlaying(false);
      });
    },
    [cleanupActiveAudio, currentAudio, segments, speakViaBrowser]
  );

  useEffect(() => {
    setSegmentIndex(0);
  }, [currentAudio]);

  useEffect(() => {
    if (!currentAudio || segments.length === 0) return;
    playSegmentAt(segmentIndex);
    return () => {
      cleanupActiveAudio();
    };
  }, [currentAudio, segmentIndex, playSegmentAt, cleanupActiveAudio, segments.length]);

  if (!currentAudio) return null;

  const activeSegment = segments[segmentIndex] || segments[0];

  const togglePlay = () => {
    if (playbackModeRef.current === 'speechSynthesis' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (isPlaying) {
        window.speechSynthesis.pause();
        setIsPlaying(false);
      } else {
        window.speechSynthesis.resume();
        setIsPlaying(true);
      }
      return;
    }
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else if (audioRef.current.src) {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      playSegmentAt(segmentIndex);
    }
  };

  const cycleSpeed = () => {
    const speeds = [0.75, 1, 1.25, 1.5];
    const nextIndex = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
    const nextSpeed = speeds[nextIndex];
    setPlaybackSpeed(nextSpeed);
    if (audioRef.current && playbackModeRef.current === 'html5') {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const skipNext = () => {
    if (segmentIndex + 1 < segments.length) {
      setSegmentIndex((prev) => prev + 1);
    }
  };

  const handleClose = () => {
    cleanupActiveAudio();
    setIsPlaying(false);
    setCurrentAudio(null);
  };

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-50 sm:w-11/12 max-w-2xl bg-[#1C1A18]/95 backdrop-blur-md text-white rounded-2xl shadow-2xl p-3 sm:p-4 border border-amber-900/40 flex items-center justify-between gap-2.5 sm:gap-4">
      <audio
        ref={audioRef}
        onEnded={() => {
          if (segmentIndex + 1 < segments.length) {
            setSegmentIndex((prev) => prev + 1);
          } else {
            setIsPlaying(false);
          }
        }}
        onError={() => {
          if (activeSegment) {
            speakViaBrowser(
              activeSegment,
              playbackSpeed,
              () => {
                if (segmentIndex + 1 < segments.length) {
                  setSegmentIndex((prev) => prev + 1);
                } else {
                  setIsPlaying(false);
                }
              },
              () => setIsPlaying(false)
            );
          }
        }}
      />

      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-full bg-amber-600 flex items-center justify-center shrink-0">
          {loadingAudio ? <Loader2 className="w-5 h-5 text-white animate-spin" /> : <Volume2 className="w-5 h-5 text-white" />}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-xs font-bold text-amber-300 truncate">
              {currentAudio.reference || 'Sacred Recitation'}
            </p>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-200 font-mono shrink-0">
              {engineBadge}
            </span>
          </div>
          <p className="text-[11px] text-stone-300 truncate">
            {activeSegment?.label || currentAudio.reciter || 'Traditional Chhandas Pandit'}
            {segments.length > 1 ? ` (${segmentIndex + 1}/${segments.length})` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {segments.length > 1 && segmentIndex + 1 < segments.length && (
          <button
            onClick={skipNext}
            className="p-1.5 text-stone-300 hover:text-amber-300 transition-colors"
            title="Skip to Translation Audio"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        )}

        <button
          onClick={cycleSpeed}
          className="text-xs font-mono font-bold px-2 py-1 bg-stone-800 rounded text-stone-300 hover:text-white"
          title="Adjust Recitation Speed"
        >
          {playbackSpeed}x
        </button>

        <button
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause Audio' : 'Play Audio'}
          className="w-10 h-10 rounded-full bg-amber-500 hover:bg-amber-600 flex items-center justify-center text-stone-900 transition-colors"
        >
          {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
        </button>

        <button
          onClick={handleClose}
          aria-label="Close Audio Player"
          className="p-2 text-stone-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
