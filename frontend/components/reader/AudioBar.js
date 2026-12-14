'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useReader } from '@/context/ReaderContext';
import { deriveAuthFlags } from '@/utils/authHelpers';
import { fetchTtsObjectUrl, getCachedTtsObjectUrlSync, warmTtsSegment } from '@/utils/ttsAudioCache';
import { Play, Pause, X, Volume2, SkipForward, Loader2 } from 'lucide-react';

export default function AudioBar() {
  const reader = useReader();
  const { currentAudio, setCurrentAudio } = reader;
  const canUseChant = Boolean(reader?.isPremium || deriveAuthFlags(reader?.authUser).isPremium);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [engineBadge, setEngineBadge] = useState('Vāgdhenu Chant');
  const [chantError, setChantError] = useState('');

  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const abortRef = useRef(null);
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
      objectUrlRef.current = null;
    }
  }, []);

  const playSegmentAt = useCallback(
    async (index) => {
      cleanupActiveAudio();
      setChantError('');
      if (!currentAudio || index >= segments.length) {
        setIsPlaying(false);
        setLoadingAudio(false);
        return;
      }

      const segment = segments[index];
      if (!canUseChant) {
        setLoadingAudio(false);
        setIsPlaying(false);
        setEngineBadge('Pro Feature');
        setChantError('Sanskrit shloka chanting is available on Monthly Pro or Annual Pro.');
        return;
      }
      setLoadingAudio(true);

      // Pre-warm the next Sanskrit chant segment if one exists
      if (index + 1 < segments.length && segments[index + 1]?.text) {
        warmTtsSegment(segments[index + 1]);
      }

      // 1. If explicit pre-recorded human or static Vāgdhenu recitation URL exists, play it directly
      if (segment.audioUrl && audioRef.current) {
        try {
          audioRef.current.src = segment.audioUrl;
          audioRef.current.playbackRate = speedRef.current;
          const reciterText = `${segment.reciter || currentAudio.reciter || ''}`.toLowerCase();
          const isVagdhenuStatic =
            reciterText.includes('vāgdhenu') ||
            reciterText.includes('vagdhenu') ||
            segment.audioUrl.includes('/audio/chants/');
          setEngineBadge(isVagdhenuStatic ? 'Vāgdhenu Chant' : 'Authentic Chanting');
          setLoadingAudio(false);
          await audioRef.current.play();
          setIsPlaying(true);
          return;
        } catch {
          // Fall through to live Vāgdhenu Sanskrit chant if static audio file fails
        }
      }

      // 2. Synthesize or load cached Vāgdhenu Sanskrit shloka chant strictly (no Neural/device voice fallback)
      const segLang = (segment.lang || 'sa').trim().toLowerCase();
      if (segment.text && segment.text.trim() && segLang === 'sa') {
        const syncUrl = getCachedTtsObjectUrlSync({ ...segment, lang: 'sa' });
        if (syncUrl && audioRef.current) {
          try {
            objectUrlRef.current = syncUrl;
            audioRef.current.src = syncUrl;
            audioRef.current.playbackRate = speedRef.current;
            setEngineBadge('Vāgdhenu Chant');
            setLoadingAudio(false);
            await audioRef.current.play();
            setIsPlaying(true);
            return;
          } catch {
            // Fall through to async fetch path if needed
          }
        }
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const url = await fetchTtsObjectUrl({ ...segment, lang: 'sa' }, controller.signal);
          if (controller.signal.aborted) return;
          if (url && audioRef.current) {
            objectUrlRef.current = url;
            audioRef.current.src = url;
            audioRef.current.playbackRate = speedRef.current;
            setEngineBadge('Vāgdhenu Chant');
            setLoadingAudio(false);
            await audioRef.current.play();
            setIsPlaying(true);
            return;
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }

      setLoadingAudio(false);
      setIsPlaying(false);
      setEngineBadge('Chant Unavailable');
      setChantError('Vāgdhenu Sanskrit chanting is currently unavailable.');
    },
    [cleanupActiveAudio, currentAudio, segments, canUseChant]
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
    if (audioRef.current) {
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
    setChantError('');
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
          setLoadingAudio(false);
          setIsPlaying(false);
          setEngineBadge('Chant Unavailable');
          setChantError('Unable to play Vāgdhenu Sanskrit chant.');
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
          <p className={`text-[11px] truncate ${chantError ? 'text-red-300' : 'text-stone-300'}`}>
            {chantError || activeSegment?.label || currentAudio.reciter || 'Vāgdhenu Sanskrit Chanting'}
            {!chantError && segments.length > 1 ? ` (${segmentIndex + 1}/${segments.length})` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {segments.length > 1 && segmentIndex + 1 < segments.length && (
          <button
            onClick={skipNext}
            className="p-1.5 text-stone-300 hover:text-amber-300 transition-colors"
            title="Skip to Next Shloka"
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
