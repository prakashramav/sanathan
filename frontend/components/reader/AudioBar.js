'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useReader } from '@/context/ReaderContext';
import { Play, Pause, X, RotateCcw, Volume2 } from 'lucide-react';

export default function AudioBar() {
  const { currentAudio, setCurrentAudio } = useReader();
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef(null);

  useEffect(() => {
    if (currentAudio && audioRef.current) {
      audioRef.current.src = currentAudio.audioUrl;
      audioRef.current.playbackRate = playbackSpeed;
      audioRef.current.play().then(() => setIsPlaying(true)).catch((e) => console.log('Audio playback paused', e));
    }
  }, [currentAudio]);

  if (!currentAudio) return null;

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play();
      setIsPlaying(true);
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

  const handleTimeUpdate = () => {
    if (audioRef.current && audioRef.current.duration) {
      setProgress((audioRef.current.currentTime / audioRef.current.duration) * 100);
    }
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-11/12 max-w-2xl bg-[#1C1A18]/95 backdrop-blur-md text-white rounded-2xl shadow-2xl p-4 border border-amber-900/40 flex items-center justify-between gap-4">
      <audio
        ref={audioRef}
        onTimeUpdate={handleTimeUpdate}
        onEnded={() => setIsPlaying(false)}
      />

      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-full bg-amber-600 flex items-center justify-center shrink-0">
          <Volume2 className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-amber-300 truncate">
            {currentAudio.reference || 'Sacred Recitation'}
          </p>
          <p className="text-[11px] text-stone-400 truncate">
            Chanter: {currentAudio.reciter || 'Traditional Chhandas Pandit'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Playback speed */}
        <button
          onClick={cycleSpeed}
          className="text-xs font-mono font-bold px-2 py-1 bg-stone-800 rounded text-stone-300 hover:text-white"
          title="Adjust Recitation Speed"
        >
          {playbackSpeed}x
        </button>

        {/* Play / Pause button */}
        <button
          onClick={togglePlay}
          className="w-10 h-10 rounded-full bg-amber-500 hover:bg-amber-600 flex items-center justify-center text-stone-900 transition-colors"
        >
          {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
        </button>

        {/* Close Audio Player */}
        <button
          onClick={() => {
            if (audioRef.current) audioRef.current.pause();
            setCurrentAudio(null);
          }}
          className="p-2 text-stone-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
