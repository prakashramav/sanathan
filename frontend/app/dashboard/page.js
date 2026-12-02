'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Flame,
  Bookmark,
  MessageSquare,
  BookOpen,
  ChevronRight,
  Clock,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  FolderPlus,
  AlertCircle,
  RefreshCw,
  Lock,
  Globe,
  Loader2,
  LogIn,
  Languages,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, extractApiError } from '@/services/api';
import {
  INDIAN_LANGUAGE_OPTIONS,
  SCRIPT_OPTIONS,
} from '@/utils/indicScriptConverter';
import {
  normalizeStreak,
  formatBookmarkItem,
  formatNoteItem,
  formatProgressItem,
  filterBookmarksByCollection,
  upsertFormattedNote,
  parseTagInput,
  flattenScripturePassages,
} from '@/utils/dashboardHelpers';

const COLLECTION_COLORS = [
  { label: 'Vermilion', value: '#8B1E24' },
  { label: 'Saffron', value: '#d97706' },
  { label: 'Teal', value: '#0f766e' },
  { label: 'Indigo', value: '#3730a3' },
  { label: 'Umber', value: '#78350f' },
];

export default function UserDashboardPage() {
  const { user, loading: authLoading, isPremium, updateProfile, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');

  // Profile & Reading Language preferences state
  const [profileName, setProfileName] = useState('');
  const [profileLang, setProfileLang] = useState('en');
  const [profileScript, setProfileScript] = useState('devanagari');
  const [savingProfile, setSavingProfile] = useState(false);

  // Core backend-backed states (no static demo items)
  const [bookmarks, setBookmarks] = useState([]);
  const [collections, setCollections] = useState([]);
  const [notes, setNotes] = useState([]);
  const [progressList, setProgressList] = useState([]);
  const [readingPlans, setReadingPlans] = useState([]);
  const [streak, setStreak] = useState(() => normalizeStreak(null));

  // Loading & feedback states
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionBanner, setActionBanner] = useState(null); // { type: 'success' | 'error', message: string }

  // Bookmarks & Collections interactive states
  const [selectedCollectionId, setSelectedCollectionId] = useState('all');
  const [showNewCollectionForm, setShowNewCollectionForm] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDescription, setNewCollectionDescription] = useState('');
  const [newCollectionColor, setNewCollectionColor] = useState(COLLECTION_COLORS[0].value);
  const [savingCollection, setSavingCollection] = useState(false);
  const [confirmDeleteCollectionId, setConfirmDeleteCollectionId] = useState(null);
  const [busyBookmarkId, setBusyBookmarkId] = useState(null);

  // Notes Create / Edit / Delete states
  const [showNewNoteForm, setShowNewNoteForm] = useState(false);
  const [scriptureCatalog, setScriptureCatalog] = useState([]);
  const [selectedScriptureSlug, setSelectedScriptureSlug] = useState('');
  const [passageOptions, setPassageOptions] = useState([]);
  const [loadingPassages, setLoadingPassages] = useState(false);
  const [newNotePassageId, setNewNotePassageId] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteTags, setNewNoteTags] = useState('');
  const [newNotePrivate, setNewNotePrivate] = useState(true);
  const [savingNewNote, setSavingNewNote] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [editNoteTags, setEditNoteTags] = useState('');
  const [editNotePrivate, setEditNotePrivate] = useState(true);
  const [savingEditNote, setSavingEditNote] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState(null);
  const [deletingNoteId, setDeletingNoteId] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    setLoadError('');

    const [bmRes, colRes, noteRes, progRes, planRes] = await Promise.all([
      api.get('/user/bookmarks'),
      api.get('/user/collections'),
      api.get('/user/notes'),
      api.get('/user/progress'),
      api.get('/user/reading-plans'),
    ]);

    const errors = [];

    if (bmRes.success && Array.isArray(bmRes.data?.bookmarks)) {
      setBookmarks(bmRes.data.bookmarks.map(formatBookmarkItem));
    } else {
      errors.push(`Bookmarks: ${extractApiError(bmRes, 'Failed to load bookmarks.')}`);
    }

    if (colRes.success && Array.isArray(colRes.data?.collections)) {
      setCollections(colRes.data.collections);
    } else {
      errors.push(`Collections: ${extractApiError(colRes, 'Failed to load collections.')}`);
    }

    if (noteRes.success && Array.isArray(noteRes.data?.notes)) {
      setNotes(noteRes.data.notes.map(formatNoteItem));
    } else {
      errors.push(`Notes: ${extractApiError(noteRes, 'Failed to load personal notes.')}`);
    }

    if (progRes.success) {
      const items = Array.isArray(progRes.data?.progress) ? progRes.data.progress.map(formatProgressItem) : [];
      setProgressList(items);
      setStreak(normalizeStreak(progRes.data?.streak, user.readingStreak));
    } else {
      setStreak(normalizeStreak(null, user.readingStreak));
      errors.push(`Progress: ${extractApiError(progRes, 'Failed to load reading progress.')}`);
    }

    if (planRes.success && Array.isArray(planRes.data?.plans)) {
      setReadingPlans(planRes.data.plans);
    } else {
      errors.push(`Reading Plans: ${extractApiError(planRes, 'Failed to load reading plans.')}`);
    }

    if (errors.length > 0) {
      setLoadError(errors.join(' '));
    }

    setLoadingData(false);
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      fetchDashboardData();
      setProfileName(user.name || '');
      setProfileLang(user.preferences?.preferredLanguage || 'en');
      setProfileScript(user.preferences?.scriptPreference || 'devanagari');
    }
  }, [authLoading, user, fetchDashboardData]);

  // Load scripture list when user opens the New Note composer
  useEffect(() => {
    if (!showNewNoteForm || scriptureCatalog.length > 0) return;

    let cancelled = false;
    async function loadCatalog() {
      const res = await api.get('/scriptures');
      if (cancelled) return;
      if (res.success && Array.isArray(res.data?.scriptures)) {
        setScriptureCatalog(res.data.scriptures);
        if (res.data.scriptures.length > 0) {
          setSelectedScriptureSlug(res.data.scriptures[0].slug);
        }
      } else {
        setActionBanner({
          type: 'error',
          message: extractApiError(res, 'Could not load scriptures for verse selection.'),
        });
      }
    }

    loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [showNewNoteForm, scriptureCatalog.length]);

  // Load verses whenever the chosen scripture changes inside New Note composer
  useEffect(() => {
    if (!showNewNoteForm || !selectedScriptureSlug) return;

    let cancelled = false;
    async function loadPassages() {
      setLoadingPassages(true);
      const res = await api.get(`/scriptures/${encodeURIComponent(selectedScriptureSlug)}/full`);
      if (cancelled) return;

      if (res.success && res.data) {
        const flattened = flattenScripturePassages(res.data);
        setPassageOptions(flattened);
        setNewNotePassageId(flattened[0]?._id || '');
      } else {
        setPassageOptions([]);
        setNewNotePassageId('');
        setActionBanner({
          type: 'error',
          message: extractApiError(res, 'Could not load verses for selected scripture.'),
        });
      }
      setLoadingPassages(false);
    }

    loadPassages();
    return () => {
      cancelled = true;
    };
  }, [showNewNoteForm, selectedScriptureSlug]);

  const filteredBookmarks = useMemo(
    () => filterBookmarksByCollection(bookmarks, selectedCollectionId),
    [bookmarks, selectedCollectionId]
  );

  const uncategorizedCount = useMemo(
    () => bookmarks.filter((b) => !b.collectionId).length,
    [bookmarks]
  );

  const collectionBookmarkCounts = useMemo(() => {
    const counts = {};
    for (const bookmark of bookmarks) {
      if (bookmark.collectionId) {
        counts[bookmark.collectionId] = (counts[bookmark.collectionId] || 0) + 1;
      }
    }
    return counts;
  }, [bookmarks]);

  const primaryProgress = progressList[0] || null;
  const secondaryProgress = progressList.slice(1);

  const handleCreateCollection = async (e) => {
    e.preventDefault();
    const trimmedName = newCollectionName.trim();
    if (!trimmedName) {
      setActionBanner({ type: 'error', message: 'Please enter a collection name.' });
      return;
    }

    setSavingCollection(true);
    setActionBanner(null);

    const res = await api.post('/user/collections', {
      name: trimmedName,
      description: newCollectionDescription.trim(),
      color: newCollectionColor,
    });

    if (res.success && res.data?.collection) {
      const created = res.data.collection;
      setCollections((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedCollectionId(created._id);
      setNewCollectionName('');
      setNewCollectionDescription('');
      setShowNewCollectionForm(false);
      setActionBanner({ type: 'success', message: `Collection "${created.name}" created.` });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not create collection.') });
    }

    setSavingCollection(false);
  };

  const handleDeleteCollection = async (collectionId) => {
    setActionBanner(null);
    const res = await api.delete(`/user/collections/${collectionId}`);
    if (res.success) {
      setCollections((prev) => prev.filter((c) => c._id !== collectionId));
      setBookmarks((prev) =>
        prev.map((b) =>
          b.collectionId === collectionId
            ? { ...b, collectionId: null, collectionName: null, collectionColor: null }
            : b
        )
      );
      if (selectedCollectionId === collectionId) {
        setSelectedCollectionId('all');
      }
      setConfirmDeleteCollectionId(null);
      setActionBanner({ type: 'success', message: 'Collection deleted. Its bookmarks remain saved under Uncategorized.' });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not delete collection.') });
    }
  };

  const handleMoveBookmarkToCollection = async (bookmarkId, nextCollectionId) => {
    setBusyBookmarkId(bookmarkId);
    setActionBanner(null);

    const res = await api.patch(`/user/bookmarks/${bookmarkId}`, {
      collectionId: nextCollectionId || null,
    });

    if (res.success && res.data?.bookmark) {
      const formatted = formatBookmarkItem(res.data.bookmark);
      setBookmarks((prev) => prev.map((b) => (b._id === bookmarkId ? formatted : b)));
      setActionBanner({ type: 'success', message: 'Bookmark collection updated.' });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not update bookmark collection.') });
    }

    setBusyBookmarkId(null);
  };

  const handleRemoveBookmark = async (bookmark) => {
    if (!bookmark?.passageId) return;
    setBusyBookmarkId(bookmark._id);
    setActionBanner(null);

    const res = await api.post('/user/bookmarks', { passageId: bookmark.passageId });
    if (res.success && res.data?.bookmarked === false) {
      setBookmarks((prev) => prev.filter((b) => b._id !== bookmark._id));
      setActionBanner({ type: 'success', message: `Removed bookmark for ${bookmark.displayReference}.` });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not remove bookmark.') });
    }

    setBusyBookmarkId(null);
  };

  const handleCreateNote = async (e) => {
    e.preventDefault();
    const trimmedText = newNoteText.trim();
    if (!newNotePassageId) {
      setActionBanner({ type: 'error', message: 'Please choose a verse for your note.' });
      return;
    }
    if (!trimmedText) {
      setActionBanner({ type: 'error', message: 'Note content cannot be empty.' });
      return;
    }

    setSavingNewNote(true);
    setActionBanner(null);

    const res = await api.post('/user/notes', {
      passageId: newNotePassageId,
      noteText: trimmedText,
      isPrivate: newNotePrivate,
      tags: parseTagInput(newNoteTags),
    });

    if (res.success && res.data?.note) {
      const formatted = formatNoteItem(res.data.note);
      setNotes((prev) => upsertFormattedNote(prev, formatted));
      setNewNoteText('');
      setNewNoteTags('');
      setNewNotePrivate(true);
      setShowNewNoteForm(false);
      setActionBanner({ type: 'success', message: `Saved note for ${formatted.reference}.` });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not save personal note.') });
    }

    setSavingNewNote(false);
  };

  const startEditingNote = (note) => {
    setEditingNoteId(note._id);
    setEditNoteText(note.noteText);
    setEditNoteTags(note.tags.join(', '));
    setEditNotePrivate(note.isPrivate);
    setConfirmDeleteNoteId(null);
  };

  const cancelEditingNote = () => {
    setEditingNoteId(null);
    setEditNoteText('');
    setEditNoteTags('');
    setEditNotePrivate(true);
  };

  const handleUpdateNote = async (noteId) => {
    const trimmedText = editNoteText.trim();
    if (!trimmedText) {
      setActionBanner({ type: 'error', message: 'Note content cannot be empty.' });
      return;
    }

    setSavingEditNote(true);
    setActionBanner(null);

    const res = await api.put(`/user/notes/${noteId}`, {
      noteText: trimmedText,
      isPrivate: editNotePrivate,
      tags: parseTagInput(editNoteTags),
    });

    if (res.success && res.data?.note) {
      const formatted = formatNoteItem(res.data.note);
      setNotes((prev) => upsertFormattedNote(prev, formatted));
      cancelEditingNote();
      setActionBanner({ type: 'success', message: 'Personal note updated.' });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not update note.') });
    }

    setSavingEditNote(false);
  };

  const handleDeleteNote = async (noteId) => {
    setDeletingNoteId(noteId);
    setActionBanner(null);

    const res = await api.delete(`/user/notes/${noteId}`);
    if (res.success) {
      setNotes((prev) => prev.filter((n) => n._id !== noteId));
      if (editingNoteId === noteId) cancelEditingNote();
      setConfirmDeleteNoteId(null);
      setActionBanner({ type: 'success', message: 'Personal note deleted.' });
    } else {
      setActionBanner({ type: 'error', message: extractApiError(res, 'Could not delete note.') });
    }

    setDeletingNoteId(null);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const trimmedName = profileName.trim();
    if (trimmedName.length < 2) {
      setActionBanner({ type: 'error', message: 'Name must be at least 2 characters.' });
      return;
    }

    setSavingProfile(true);
    setActionBanner(null);

    const payload = {
      name: trimmedName,
      preferences: {
        preferredLanguage: profileLang,
        scriptPreference: profileScript,
      },
    };

    const res =
      typeof updateProfile === 'function'
        ? await updateProfile(payload)
        : await api.put('/auth/profile', payload);

    if (res.success) {
      if (typeof updateProfile !== 'function' && typeof refreshUser === 'function') {
        await refreshUser();
      }
      const langMeta = INDIAN_LANGUAGE_OPTIONS.find((l) => l.code === profileLang);
      setActionBanner({
        type: 'success',
        message: `Profile saved! Chapters will now translate automatically into ${langMeta ? `${langMeta.name} (${langMeta.nativeName})` : profileLang}.`,
      });
    } else {
      setActionBanner({
        type: 'error',
        message: extractApiError(res, 'Could not update profile preferences.'),
      });
    }

    setSavingProfile(false);
  };

  if (authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 flex flex-col items-center justify-center text-stone-500 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-amber-600" />
        <p className="text-sm font-medium">Loading your personal study sanctuary...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center shadow-card space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
            <LogIn className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
              Sign in to Access Your Study Dashboard
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
              Your saved scripture bookmarks, collections, personal study notes, and daily reading streak are stored securely in your account.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </Link>
            <Link
              href="/auth/register"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-xs font-semibold hover:border-amber-600 transition-colors"
            >
              <span>Create Account</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const streakDaysLabel = streak.currentStreak === 1 ? '1 Day' : `${streak.currentStreak} Days`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* User Welcome & Stats Header */}
      <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-8 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
              Namaste, {user.name}
            </h1>
            {isPremium ? (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-600 text-white font-bold text-[10px] tracking-wider uppercase">
                PRO Member
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-semibold text-[10px]">
                Free Tier
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500">
            {user.email} • Personal Scripture Sanctuary
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>
              Study Language:{' '}
              {INDIAN_LANGUAGE_OPTIONS.find((l) => l.code === (user.preferences?.preferredLanguage || 'en'))?.name ||
                'English'}{' '}
              • Change in Profile
            </span>
          </button>
        </div>

        {/* Reading Streak Counter */}
        <div className="flex items-center gap-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl px-5 py-3">
          <div className="w-10 h-10 rounded-full bg-amber-500 flex items-center justify-center text-white shadow-sm">
            <Flame className="w-5 h-5 fill-white" />
          </div>
          <div>
            <div className="text-xl font-bold text-amber-900 dark:text-amber-200 font-mono">
              {streakDaysLabel}
            </div>
            <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
              Daily Streak • Best: {streak.longestStreak} {streak.longestStreak === 1 ? 'Day' : 'Days'}
            </p>
          </div>
        </div>
      </div>

      {/* Global Error / Action Status Banners */}
      {loadError && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-800 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            onClick={fetchDashboardData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {actionBanner && (
        <div
          className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-xs ${
            actionBanner.type === 'error'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <span>{actionBanner.message}</span>
          <button
            onClick={() => setActionBanner(null)}
            aria-label="Dismiss message"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800">
        <div className="flex items-center space-x-2 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('overview')}
            className={`pb-3 px-4 border-b-2 transition-colors ${
              activeTab === 'overview'
                ? 'border-amber-600 text-amber-600'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            Overview &amp; Reading
          </button>
          <button
            onClick={() => setActiveTab('bookmarks')}
            className={`pb-3 px-4 border-b-2 transition-colors ${
              activeTab === 'bookmarks'
                ? 'border-amber-600 text-amber-600'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            Saved Bookmarks ({bookmarks.length})
          </button>
          <button
            onClick={() => setActiveTab('notes')}
            className={`pb-3 px-4 border-b-2 transition-colors ${
              activeTab === 'notes'
                ? 'border-amber-600 text-amber-600'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            Personal Notes ({notes.length})
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`pb-3 px-4 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'profile'
                ? 'border-amber-600 text-amber-600'
                : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Profile &amp; Language</span>
          </button>
        </div>

        <button
          onClick={fetchDashboardData}
          disabled={loadingData}
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-amber-600 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
          <span>{loadingData ? 'Syncing...' : 'Refresh'}</span>
        </button>
      </div>

      {loadingData && bookmarks.length === 0 && notes.length === 0 && progressList.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center text-stone-500 space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
          <p className="text-xs">Loading bookmarks, notes, and reading checkpoints...</p>
        </div>
      ) : (
        <>
          {/* Overview Tab Content */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* Continue Reading Card */}
              {primaryProgress ? (
                <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 shadow-subtle space-y-4">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4" /> Continue Reading
                    </span>
                    <span>
                      Chapter {primaryProgress.chapterNumber} • {primaryProgress.percentCompleted}% Completed
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100">
                      {primaryProgress.scriptureTitle} — Chapter {primaryProgress.chapterNumber}
                      {primaryProgress.chapterTitle ? `: ${primaryProgress.chapterTitle}` : ''}
                    </h3>
                    <p className="text-xs text-stone-500">
                      {primaryProgress.passageReference
                        ? `Last verse read: ${primaryProgress.passageReference}`
                        : `Completed passages logged: ${primaryProgress.completedCount}`}
                      {primaryProgress.lastReadAt
                        ? ` • Updated ${new Date(primaryProgress.lastReadAt).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>

                  <div className="w-full bg-stone-100 dark:bg-stone-800 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-600 h-full transition-all duration-300"
                      style={{ width: `${primaryProgress.percentCompleted}%` }}
                    />
                  </div>

                  <div className="pt-2">
                    <Link
                      href={
                        primaryProgress.scriptureSlug
                          ? `/scriptures/${primaryProgress.scriptureSlug}/chapter/${primaryProgress.chapterNumber}`
                          : '/scriptures'
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>Resume Reading</span>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 shadow-subtle space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                    <Clock className="w-4 h-4" /> Continue Reading
                  </div>
                  <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
                    No reading checkpoints recorded yet
                  </h3>
                  <p className="text-xs text-stone-500">
                    Open a scripture chapter and mark verses read to track your completion progress and daily streak.
                  </p>
                  <div className="pt-1">
                    <Link
                      href="/scriptures"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>Explore Scriptures</span>
                    </Link>
                  </div>
                </div>
              )}

              {secondaryProgress.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
                    Other Scriptures in Progress
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {secondaryProgress.map((item) => (
                      <div
                        key={item._id}
                        className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs font-bold text-amber-700 dark:text-amber-400">
                            {item.scriptureTitle}
                          </div>
                          <div className="text-xs text-stone-500 truncate">
                            Ch. {item.chapterNumber} {item.passageReference ? `• ${item.passageReference}` : ''} • {item.percentCompleted}%
                          </div>
                        </div>
                        <Link
                          href={
                            item.scriptureSlug
                              ? `/scriptures/${item.scriptureSlug}/chapter/${item.chapterNumber}`
                              : '/scriptures'
                          }
                          className="p-2 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:text-amber-600 shrink-0"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Reading Plans from Backend */}
              <div className="space-y-4">
                <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100">
                  Available Reading Plans
                </h2>
                {readingPlans.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                    No active reading plans are published right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {readingPlans.map((plan) => {
                      const planScriptureId = plan.scriptureId?._id || plan.scriptureId;
                      const matchedProgress = progressList.find((p) => p.scriptureId === planScriptureId);
                      const firstPortion = Array.isArray(plan.dailyPortions) ? plan.dailyPortions[0] : null;
                      const targetSlug = plan.scriptureId?.slug;
                      const targetChapter = firstPortion?.chapterNumber || matchedProgress?.chapterNumber || 1;

                      return (
                        <div
                          key={plan._id}
                          className="p-6 rounded-2xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase">
                              {plan.durationDays}-Day Plan • {plan.difficulty}
                            </span>
                            <span className="text-xs text-stone-500">
                              {matchedProgress
                                ? `${matchedProgress.percentCompleted}% Scripture Progress`
                                : 'Ready to Begin'}
                            </span>
                          </div>
                          <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
                            {plan.title}
                          </h3>
                          <p className="text-xs text-stone-600 dark:text-stone-400">
                            {firstPortion
                              ? `Day ${firstPortion.day}: ${firstPortion.title || plan.description} (Ch. ${firstPortion.chapterNumber}, Verses ${firstPortion.fromPassageNumber}–${firstPortion.toPassageNumber})`
                              : plan.description}
                          </p>
                          <div className="pt-1">
                            <Link
                              href={targetSlug ? `/scriptures/${targetSlug}/chapter/${targetChapter}` : '/scriptures'}
                              className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                            >
                              <span>Open {plan.scriptureId?.title || 'Scripture'} Chapter {targetChapter}</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bookmarks & Collections Tab Content */}
          {activeTab === 'bookmarks' && (
            <div className="space-y-6">
              {/* Collections Filter & Creation Bar */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
                    <Bookmark className="w-4 h-4 text-amber-600" />
                    <span>Bookmark Collections</span>
                  </div>
                  <button
                    onClick={() => setShowNewCollectionForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-xs font-semibold hover:bg-amber-100 transition-colors"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>{showNewCollectionForm ? 'Close Form' : 'New Collection'}</span>
                  </button>
                </div>

                {showNewCollectionForm && (
                  <form
                    onSubmit={handleCreateCollection}
                    className="p-4 rounded-xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                          Collection Name
                        </label>
                        <input
                          type="text"
                          value={newCollectionName}
                          onChange={(e) => setNewCollectionName(e.target.value)}
                          placeholder="e.g., Karma Yoga Verses"
                          maxLength={80}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                          Description (optional)
                        </label>
                        <input
                          type="text"
                          value={newCollectionDescription}
                          onChange={(e) => setNewCollectionDescription(e.target.value)}
                          placeholder="Short theme or study focus"
                          maxLength={240}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-stone-500">Tag Color:</span>
                        {COLLECTION_COLORS.map((preset) => (
                          <button
                            key={preset.value}
                            type="button"
                            onClick={() => setNewCollectionColor(preset.value)}
                            title={preset.label}
                            aria-label={`Select ${preset.label}`}
                            className={`w-5 h-5 rounded-full border-2 transition-transform ${
                              newCollectionColor === preset.value ? 'border-stone-900 dark:border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: preset.value }}
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowNewCollectionForm(false)}
                          className="px-3 py-1.5 rounded-lg text-xs text-stone-600 hover:bg-stone-200/60 dark:text-stone-300"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingCollection}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60"
                        >
                          {savingCollection && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Create Collection</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setSelectedCollectionId('all')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      selectedCollectionId === 'all'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
                    }`}
                  >
                    All ({bookmarks.length})
                  </button>
                  <button
                    onClick={() => setSelectedCollectionId('uncategorized')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      selectedCollectionId === 'uncategorized'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
                    }`}
                  >
                    Uncategorized ({uncategorizedCount})
                  </button>

                  {collections.map((col) => (
                    <div key={col._id} className="inline-flex items-center gap-1">
                      <button
                        onClick={() => setSelectedCollectionId(col._id)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          selectedCollectionId === col._id
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: col.color || '#8B1E24' }}
                        />
                        <span>
                          {col.name} ({collectionBookmarkCounts[col._id] || 0})
                        </span>
                      </button>

                      {confirmDeleteCollectionId === col._id ? (
                        <div className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-full px-2 py-0.5 text-[11px]">
                          <button
                            onClick={() => handleDeleteCollection(col._id)}
                            className="text-red-700 dark:text-red-300 font-bold hover:underline"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmDeleteCollectionId(null)}
                            className="text-stone-500 hover:text-stone-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteCollectionId(col._id)}
                          aria-label={`Delete collection ${col.name}`}
                          className="p-1 text-stone-400 hover:text-red-600 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Bookmarks List */}
              {filteredBookmarks.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 text-center space-y-3">
                  <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                    {bookmarks.length === 0
                      ? 'You have not bookmarked any verses yet.'
                      : 'No bookmarks belong to this collection filter.'}
                  </p>
                  <p className="text-xs text-stone-500">
                    Browse any scripture chapter and click the Bookmark icon on a verse to save it here.
                  </p>
                  <Link
                    href="/scriptures"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Browse Scriptures</span>
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredBookmarks.map((b) => (
                    <div
                      key={b._id}
                      className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-subtle"
                    >
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2 py-0.5 rounded">
                            {b.displayReference}
                          </span>
                          {b.scriptureTitle && (
                            <span className="text-xs text-stone-500">{b.scriptureTitle}</span>
                          )}
                          {b.collectionName && (
                            <span
                              className="text-[11px] font-semibold px-2 py-0.5 rounded-full text-white"
                              style={{ backgroundColor: b.collectionColor || '#8B1E24' }}
                            >
                              {b.collectionName}
                            </span>
                          )}
                        </div>
                        {b.sanskritText && (
                          <p className="font-sanskrit text-base font-medium text-stone-900 dark:text-stone-100 pt-1">
                            {b.sanskritText}
                          </p>
                        )}
                        {b.transliteration && (
                          <p className="text-xs italic text-stone-500 dark:text-stone-400">
                            {b.transliteration}
                          </p>
                        )}
                        <p className="text-xs text-stone-600 dark:text-stone-400">
                          Label: {b.label}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {collections.length > 0 && (
                          <select
                            aria-label={`Collection for ${b.displayReference}`}
                            value={b.collectionId || ''}
                            disabled={busyBookmarkId === b._id}
                            onChange={(e) => handleMoveBookmarkToCollection(b._id, e.target.value)}
                            className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 text-xs text-stone-700 dark:text-stone-200"
                          >
                            <option value="">Uncategorized</option>
                            {collections.map((c) => (
                              <option key={c._id} value={c._id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}

                        {b.scriptureSlug && (
                          <Link
                            href={`/scriptures/${b.scriptureSlug}/chapter/${b.chapterNum}#verse-${b.passageNumber}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-amber-600"
                          >
                            <span>Open</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </Link>
                        )}

                        <button
                          onClick={() => handleRemoveBookmark(b)}
                          disabled={busyBookmarkId === b._id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Personal Notes Tab Content */}
          {activeTab === 'notes' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                  <MessageSquare className="w-4 h-4 text-amber-600" />
                  <span>Personal study reflections linked directly to verified verses</span>
                </div>
                <button
                  onClick={() => setShowNewNoteForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>{showNewNoteForm ? 'Close Composer' : 'New Personal Note'}</span>
                </button>
              </div>

              {showNewNoteForm && (
                <form
                  onSubmit={handleCreateNote}
                  className="p-6 rounded-2xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 space-y-4"
                >
                  <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
                    Add or Update a Verse Note
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                        Scripture
                      </label>
                      <select
                        value={selectedScriptureSlug}
                        onChange={(e) => setSelectedScriptureSlug(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                      >
                        {scriptureCatalog.map((s) => (
                          <option key={s._id} value={s.slug}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                        Verse / Passage
                      </label>
                      <select
                        value={newNotePassageId}
                        disabled={loadingPassages || passageOptions.length === 0}
                        onChange={(e) => setNewNotePassageId(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs disabled:opacity-60"
                      >
                        {loadingPassages ? (
                          <option value="">Loading verses...</option>
                        ) : passageOptions.length === 0 ? (
                          <option value="">No passages available</option>
                        ) : (
                          passageOptions.map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.displayReference} — {p.sanskritText.slice(0, 48)}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                      Note Content
                    </label>
                    <textarea
                      rows={4}
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                      placeholder="Write your reflection, grammatical insight, or cross-reference..."
                      maxLength={5000}
                      className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex-1">
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1">
                        Tags (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={newNoteTags}
                        onChange={(e) => setNewNoteTags(e.target.value)}
                        placeholder="karma, dharma, meditation"
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                      />
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 pt-4 sm:pt-5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newNotePrivate}
                        onChange={(e) => setNewNotePrivate(e.target.checked)}
                        className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                      />
                      <span>Keep note private</span>
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowNewNoteForm(false)}
                      className="px-4 py-2 rounded-xl text-xs text-stone-600 dark:text-stone-300 hover:bg-stone-200/60"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingNewNote || loadingPassages || !newNotePassageId}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60"
                    >
                      {savingNewNote && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Note</span>
                    </button>
                  </div>
                </form>
              )}

              {notes.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 text-center space-y-3">
                  <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                    You have not written any personal study notes yet.
                  </p>
                  <p className="text-xs text-stone-500">
                    Click &ldquo;New Personal Note&rdquo; above or write notes directly while reading a scripture chapter.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {notes.map((n) => {
                    const isEditing = editingNoteId === n._id;
                    const isConfirmingDelete = confirmDeleteNoteId === n._id;

                    return (
                      <div
                        key={n._id}
                        className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-3 shadow-subtle"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2 py-0.5 rounded">
                              {n.reference}
                            </span>
                            {n.scriptureTitle && (
                              <span className="text-stone-500">{n.scriptureTitle}</span>
                            )}
                            <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                              {n.isPrivate ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                              <span>{n.isPrivate ? 'Private' : 'Shared'}</span>
                            </span>
                          </div>

                          <span className="text-stone-400">
                            {n.updatedAt ? `Updated ${new Date(n.updatedAt).toLocaleDateString()}` : ''}
                          </span>
                        </div>

                        {n.sanskritText && (
                          <p className="font-sanskrit text-sm text-stone-500 dark:text-stone-400 truncate">
                            {n.sanskritText}
                          </p>
                        )}

                        {isEditing ? (
                          <div className="space-y-3 pt-1">
                            <textarea
                              rows={4}
                              value={editNoteText}
                              onChange={(e) => setEditNoteText(e.target.value)}
                              maxLength={5000}
                              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <input
                                type="text"
                                value={editNoteTags}
                                onChange={(e) => setEditNoteTags(e.target.value)}
                                placeholder="Tags (comma-separated)"
                                className="flex-1 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-1.5 text-xs"
                              />
                              <label className="inline-flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editNotePrivate}
                                  onChange={(e) => setEditNotePrivate(e.target.checked)}
                                  className="rounded border-stone-300 text-amber-600"
                                />
                                <span>Private</span>
                              </label>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={cancelEditingNote}
                                disabled={savingEditNote}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                              <button
                                onClick={() => handleUpdateNote(n._id)}
                                disabled={savingEditNote}
                                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60"
                              >
                                {savingEditNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                <span>Save Changes</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-xs text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-wrap">
                              {n.noteText}
                            </p>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 dark:border-stone-800/70">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {n.tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-[11px] text-stone-600 dark:text-stone-300"
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>

                              <div className="flex items-center gap-2">
                                {n.scriptureSlug && (
                                  <Link
                                    href={`/scriptures/${n.scriptureSlug}/chapter/${n.chapterNum}#verse-${n.passageNumber}`}
                                    className="text-xs text-stone-500 hover:text-amber-600 px-2 py-1"
                                  >
                                    Open Verse
                                  </Link>
                                )}

                                <button
                                  onClick={() => startEditingNote(n)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>

                                {isConfirmingDelete ? (
                                  <div className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg px-2 py-1 text-xs">
                                    <button
                                      onClick={() => handleDeleteNote(n._id)}
                                      disabled={deletingNoteId === n._id}
                                      className="font-semibold text-red-700 dark:text-red-300 hover:underline disabled:opacity-50"
                                    >
                                      {deletingNoteId === n._id ? 'Deleting...' : 'Confirm'}
                                    </button>
                                    <button
                                      onClick={() => setConfirmDeleteNoteId(null)}
                                      className="text-stone-500 hover:text-stone-700"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setConfirmDeleteNoteId(n._id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Profile & Language Preferences Tab Content */}
          {activeTab === 'profile' && (
            <div className="max-w-2xl bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-6 sm:p-8 shadow-subtle space-y-6">
              <div className="space-y-1">
                <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Languages className="w-5 h-5 text-amber-600" />
                  <span>Profile &amp; Reading Language Preferences</span>
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Chapters and daily shlokas automatically show Clear Meaning and Simple Explanation in your chosen language while you study — no need to click Translate on every verse.
                </p>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
                <div>
                  <label htmlFor="profile-name" className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
                    Full Name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    required
                    minLength={2}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label htmlFor="profile-language" className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
                    Preferred Reading &amp; Explanation Language
                  </label>
                  <select
                    id="profile-language"
                    value={profileLang}
                    onChange={(e) => setProfileLang(e.target.value)}
                    className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {INDIAN_LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.name} ({lang.nativeName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="profile-script" className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
                    Preferred Shloka Reading Script (Lipi)
                  </label>
                  <select
                    id="profile-script"
                    value={profileScript}
                    onChange={(e) => setProfileScript(e.target.value)}
                    className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {SCRIPT_OPTIONS.map((script) => (
                      <option key={script.id} value={script.id}>
                        {script.label} ({script.nativeName})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold transition-colors disabled:opacity-50"
                  >
                    {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{savingProfile ? 'Saving Preferences...' : 'Save Profile & Preferences'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
