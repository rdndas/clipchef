import {
  Cloud,
  LogOut,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  WifiOff
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AddRecipeSheet } from './components/AddRecipeSheet.tsx';
import { CookModeView } from './components/CookModeView.tsx';
import { LibraryView, type LibraryFilter } from './components/LibraryView.tsx';
import { MultiTimerBar } from './components/MultiTimerBar.tsx';
import { RecipeDetailView } from './components/RecipeDetailView.tsx';
import { RecipeEditorView } from './components/RecipeEditorView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SignInView } from './components/SignInView.tsx';
import { consumeSharedVideoFile, extractSharedUrl } from './domain/shareTarget.ts';
import {
  type KitchenTimer,
  playTimerChime,
  unlockAudioContext
} from './domain/timers.ts';
import type {
  DraftReviewMeta,
  ImportJob,
  ImportServiceStatus,
  PasteConversionResult,
  Recipe,
  RecipeStatus,
  VaultRecipeRecord
} from './domain/types.ts';
import { detectSourcePlatform, normalizeSourceUrl } from './domain/url.ts';
import {
  VideoImportError,
  fetchImportServiceStatus,
  importFromVideoFile,
  importFromVideoUrl,
  reanalyzePreservingUserFields
} from './domain/videoImport.ts';
import {
  type AppMode,
  type ThemePreference,
  clearRecipes,
  getAllRecipes,
  getMeta,
  setMeta
} from './storage/db.ts';
import {
  deleteRecipeFromVault,
  saveRecipeToVault,
  seedDemoRecipes,
  syncDriveVault
} from './storage/vaultService.ts';

const ALLOW_DEMO_MODE = import.meta.env.DEV;

type ViewRoute =
  | { name: 'library' }
  | { name: 'detail'; id: string }
  | { name: 'editor'; id?: string; prefill?: PasteConversionResult }
  | { name: 'settings' };

interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
  user: { email: string; name: string; picture?: string } | null;
}

function applyThemeClass(pref: ThemePreference) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useDark = pref === 'dark' || (pref === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', useDark);
  localStorage.setItem('clipchef-theme', pref);
  const color = useDark ? '#100F0D' : '#F5F0E8';
  const themeMetas = document.querySelectorAll('meta[name="theme-color"]');
  themeMetas.forEach((meta) => {
    (meta as HTMLMetaElement).content = color;
  });
}

export function App() {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<AppMode>(null);
  const [auth, setAuth] = useState<AuthStatus>({
    configured: false,
    authenticated: false,
    user: null
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const [recipes, setRecipes] = useState<VaultRecipeRecord[]>([]);
  const [route, setRoute] = useState<ViewRoute>({ name: 'library' });
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addInitialUrl, setAddInitialUrl] = useState('');
  const [timers, setTimers] = useState<KitchenTimer[]>([]);
  const [checkedByRecipe, setCheckedByRecipe] = useState<Record<string, Record<string, boolean>>>({});
  const [cookMode, setCookMode] = useState<{
    recipeId: string;
    targetServings: number;
    checkedItems: Record<string, boolean>;
  } | null>(null);
  const shareHandledRef = useRef(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('clipchef-theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
  });
  const [language, setLanguage] = useState('en');
  const [byokKey, setByokKey] = useState('');
  const [importStatus, setImportStatus] = useState<ImportServiceStatus | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const signOutRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!confirmSignOut) return;
    const onPointerDown = (e: MouseEvent) => {
      if (signOutRef.current && !signOutRef.current.contains(e.target as Node)) {
        setConfirmSignOut(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmSignOut(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmSignOut]);
  const [importJobs, setImportJobs] = useState<ImportJob[]>([]);
  const [draftReviewMeta, setDraftReviewMeta] = useState<Record<string, DraftReviewMeta>>({});
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [fallbackUploadJob, setFallbackUploadJob] = useState<ImportJob | null>(null);
  const fallbackFileRef = useRef<HTMLInputElement | null>(null);

  // Online/offline listener
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Theme listener
  useEffect(() => {
    applyThemeClass(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (theme === 'system') applyThemeClass('system');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme]);

  const handleSyncDrive = useCallback(async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const updated = await syncDriveVault();
      setRecipes(updated);
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus('success');
    } catch (err) {
      console.error('Drive sync error:', err);
      setSyncStatus('error');
    } finally {
      setSyncing(false);
    }
  }, []);

  // Timer countdown tick + completion chime
  const hasRunningTimers = timers.some((t) => t.status === 'running');
  useEffect(() => {
    if (!hasRunningTimers) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      let anyFinished = false;
      setTimers((prev) =>
        prev.map((t) => {
          if (t.status !== 'running' || t.endAtMs === null) return t;
          const remaining = Math.max(0, Math.ceil((t.endAtMs - now) / 1000));
          if (remaining === 0) {
            anyFinished = true;
            return { ...t, remainingSeconds: 0, status: 'done', endAtMs: null };
          }
          if (remaining === t.remainingSeconds) return t;
          return { ...t, remainingSeconds: remaining };
        })
      );
      if (anyFinished) {
        playTimerChime();
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [hasRunningTimers]);

  const handleStartTimer = useCallback(
    (durationSeconds: number, name: string, stepNumber?: number, recipeId?: string) => {
      unlockAudioContext();
      const id = `timer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setTimers((prev) => [
        ...prev,
        {
          id,
          name,
          totalSeconds: durationSeconds,
          remainingSeconds: durationSeconds,
          status: 'running',
          endAtMs: Date.now() + durationSeconds * 1000,
          recipeId,
          stepNumber
        }
      ]);
    },
    []
  );

  const handleToggleTimerPause = useCallback((id: string) => {
    unlockAudioContext();
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id || t.status === 'done') return t;
        if (t.status === 'running') {
          return { ...t, status: 'paused', endAtMs: null };
        }
        return {
          ...t,
          status: 'running',
          endAtMs: Date.now() + t.remainingSeconds * 1000
        };
      })
    );
  }, []);

  const handleAddTimerMinute = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) => {
        if (t.id !== id || t.status === 'done') return t;
        const nextRemaining = t.remainingSeconds + 60;
        return {
          ...t,
          totalSeconds: t.totalSeconds + 60,
          remainingSeconds: nextRemaining,
          endAtMs: t.status === 'running' ? Date.now() + nextRemaining * 1000 : null
        };
      })
    );
  }, []);

  const handleRenameTimer = useCallback((id: string, newName: string) => {
    setTimers((prev) => prev.map((t) => (t.id === id ? { ...t, name: newName } : t)));
  }, []);

  const handleDismissTimer = useCallback((id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Bootstrap auth + IndexedDB state
  useEffect(() => {
    async function init() {
      navigator.storage?.persist?.().catch(() => {});

      if (window.location.pathname === '/share') {
        sessionStorage.setItem('clipchef-pending-share', window.location.search);
        window.history.replaceState({}, '', '/');
      }

      const params = new URLSearchParams(window.location.search);
      const errParam = params.get('authError');
      if (errParam) {
        setAuthError(errParam);
        window.history.replaceState({}, '', window.location.pathname);
      }

      const savedLang = await getMeta('language');
      if (savedLang) setLanguage(savedLang);
      const savedByok = await getMeta('byokGeminiKey');
      if (savedByok) setByokKey(savedByok);
      const savedSynced = await getMeta('lastSyncedAt');
      if (savedSynced) setLastSyncedAt(savedSynced);

      let authStatus: AuthStatus = { configured: false, authenticated: false, user: null };
      if (navigator.onLine) {
        try {
          const res = await fetch('/api/auth/status');
          if (res.ok) authStatus = (await res.json()) as AuthStatus;
        } catch {
          // Backend unreachable or offline
        }
        if (authStatus.authenticated) {
          fetchImportServiceStatus().then((status) => {
            if (status) setImportStatus(status);
          });
        }
      }
      setAuth(authStatus);

      const cached = await getAllRecipes();
      const savedMode = await getMeta('appMode');

      if (authStatus.authenticated) {
        setMode('drive');
        setRecipes(cached);
        setLoading(false);
        handleSyncDrive();
        return;
      }

      if (!navigator.onLine && savedMode === 'drive' && cached.length > 0) {
        setMode('drive');
        setRecipes(cached);
        setLoading(false);
        return;
      }

      if (ALLOW_DEMO_MODE && (savedMode === 'demo' || (!navigator.onLine && cached.length > 0))) {
        setMode('demo');
        if (cached.length === 0) {
          setRecipes(await seedDemoRecipes());
        } else {
          setRecipes(cached);
        }
        setLoading(false);
        return;
      }

      setMode(null);
      setLoading(false);
    }
    init();
  }, [handleSyncDrive]);

  const handleStartDemo = async () => {
    if (!ALLOW_DEMO_MODE) return;
    const seeded = await seedDemoRecipes(true);
    setRecipes(seeded);
    setMode('demo');
    setLastSyncedAt(new Date().toISOString());
    setRoute({ name: 'library' });
  };

  const handleResetDemo = async () => {
    const seeded = await seedDemoRecipes(true);
    setRecipes(seeded);
    setLastSyncedAt(new Date().toISOString());
  };

  const handleSignOut = async () => {
    if (mode === 'drive' && navigator.onLine) {
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    }
    await clearRecipes();
    await setMeta('appMode', null);
    await setMeta('startPageToken', '');
    await setMeta('folderId', '');
    setRecipes([]);
    setMode(null);
    setRoute({ name: 'library' });
  };

  const handleSaveRecipe = async (updated: Recipe, existing?: VaultRecipeRecord) => {
    if (!mode) return;
    const allNames = recipes.map((r) => r.fileName);
    const saved = await saveRecipeToVault(updated, mode, existing, allNames);
    setRecipes((prev) => {
      const idx = prev.findIndex((r) => r.id === saved.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [saved, ...prev];
    });
    setRoute({ name: 'detail', id: saved.id });
  };

  const handleDeleteRecipe = async (record: VaultRecipeRecord) => {
    await deleteRecipeFromVault(record);
    setRecipes((prev) => prev.filter((r) => r.id !== record.id));
    setRoute({ name: 'library' });
  };

  const updateExistingRecipeOptimistically = async (
    record: VaultRecipeRecord,
    patch: Partial<Recipe>
  ) => {
    if (!mode || (isOffline && record.source === 'drive')) return;
    const updated: Recipe = { ...record.recipe, ...patch };
    const optimistic: VaultRecipeRecord = { ...record, recipe: updated };
    // Update UI immediately instead of blocking on the Google Drive round-trip
    setRecipes((prev) => prev.map((r) => (r.id === record.id ? optimistic : r)));
    try {
      const saved = await saveRecipeToVault(updated, mode, record);
      setRecipes((prev) =>
        prev.map((r) => {
          if (r.id !== saved.id) return r;
          // If the user made another optimistic edit while saving, keep their newer recipe state
          return r.recipe === updated ? saved : { ...saved, recipe: r.recipe };
        })
      );
    } catch (err) {
      console.error('Failed to persist recipe update:', err);
      setRecipes((prev) => prev.map((r) => (r.id === record.id ? record : r)));
    }
  };

  const handleToggleFavorite = (record: VaultRecipeRecord) =>
    updateExistingRecipeOptimistically(record, { favorite: !record.recipe.favorite });

  const handleStatusChange = (record: VaultRecipeRecord, status: RecipeStatus) =>
    updateExistingRecipeOptimistically(record, { status });

  const persistExtractedDraft = useCallback(
    async (recipe: Recipe): Promise<{ saved: VaultRecipeRecord; driveFallback: boolean }> => {
      const activeMode = mode ?? 'demo';
      const allNames = recipes.map((r) => r.fileName);
      try {
        const saved = await saveRecipeToVault(recipe, activeMode, undefined, allNames);
        return { saved, driveFallback: false };
      } catch (err) {
        if (activeMode === 'drive') {
          // Safety net: keep extracted Draft in local IndexedDB so Gemini work isn't lost
          const localSaved = await saveRecipeToVault(recipe, 'demo', undefined, allNames);
          console.warn('Drive save failed after extraction; saved locally in IndexedDB:', err);
          return { saved: localSaved, driveFallback: true };
        }
        throw err;
      }
    },
    [mode, recipes]
  );

  const handleStartUrlImport = useCallback(
    async (url: string, opts?: { forceVideo?: boolean }) => {
      const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const shortLabel = url.length > 52 ? `${url.slice(0, 49)}...` : url;
      setImportJobs((prev) => [
        {
          id: jobId,
          kind: 'url',
          label: shortLabel,
          sourceUrl: url,
          status: 'running',
          stageText: 'Starting import...'
        },
        ...prev
      ]);

      try {
        const result = await importFromVideoUrl({
          url,
          language,
          byokKey,
          forceVideo: opts?.forceVideo
        });
        const { saved, driveFallback } = await persistExtractedDraft(result.recipe);
        setRecipes((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
        setDraftReviewMeta((prev) => ({
          ...prev,
          [saved.id]: {
            warnings: driveFallback
              ? [
                  'Saved on this device because Google Drive sync failed. Open Edit and Save when back online.',
                  ...result.warnings
                ]
              : result.warnings,
            extractionSource: result.extractionSource,
            model: result.model
          }
        }));
        setImportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  stageText: 'Saved as Draft Recipe',
                  recipeId: saved.id,
                  recipeTitle: saved.recipe.title,
                  extractionSource: result.extractionSource
                }
              : j
          )
        );
      } catch (err) {
        const code = err instanceof VideoImportError ? err.code : 'IMPORT_FAILED';
        const message = err instanceof Error ? err.message : 'Video import failed.';
        setImportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? { ...j, status: 'failed', stageText: 'Failed', error: message, errorCode: code }
              : j
          )
        );
      }
    },
    [byokKey, language, persistExtractedDraft]
  );

  const handleStartFileImport = useCallback(
    async (
      file: File,
      opts?: { sourceUrl?: string; sourcePlatform?: 'instagram' | 'upload' }
    ) => {
      const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setImportJobs((prev) => [
        {
          id: jobId,
          kind: 'file',
          label: file.name || 'Uploaded video',
          sourceUrl: opts?.sourceUrl,
          sourcePlatform: opts?.sourcePlatform ?? 'upload',
          status: 'running',
          stageText: 'Starting import...'
        },
        ...prev
      ]);

      try {
        const result = await importFromVideoFile({
          file,
          language,
          byokKey,
          sourceUrl: opts?.sourceUrl,
          sourcePlatform: opts?.sourcePlatform
        });
        const { saved, driveFallback } = await persistExtractedDraft(result.recipe);
        setRecipes((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
        setDraftReviewMeta((prev) => ({
          ...prev,
          [saved.id]: {
            warnings: driveFallback
              ? [
                  'Saved on this device because Google Drive sync failed. Open Edit and Save when back online.',
                  ...result.warnings
                ]
              : result.warnings,
            extractionSource: result.extractionSource,
            model: result.model
          }
        }));
        setImportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'completed',
                  stageText: 'Saved as Draft Recipe',
                  recipeId: saved.id,
                  recipeTitle: saved.recipe.title,
                  extractionSource: result.extractionSource
                }
              : j
          )
        );
      } catch (err) {
        const code = err instanceof VideoImportError ? err.code : 'IMPORT_FAILED';
        const message = err instanceof Error ? err.message : 'Video upload import failed.';
        setImportJobs((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? { ...j, status: 'failed', stageText: 'Failed', error: message, errorCode: code }
              : j
          )
        );
      }
    },
    [byokKey, language, persistExtractedDraft]
  );

  const handleReanalyzeUrl = useCallback(
    async (record: VaultRecipeRecord, opts?: { forceVideo?: boolean }) => {
      if (!mode || !record.recipe.source_url) return;
      setReanalyzingId(record.id);
      try {
        const result = await importFromVideoUrl({
          url: record.recipe.source_url,
          language,
          byokKey,
          forceVideo: opts?.forceVideo ?? true
        });
        const merged = reanalyzePreservingUserFields(record.recipe, result.recipe);
        const saved = await saveRecipeToVault(merged, mode, record);
        setRecipes((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
        setDraftReviewMeta((prev) => ({
          ...prev,
          [saved.id]: {
            warnings: result.warnings,
            extractionSource: result.extractionSource,
            model: result.model
          }
        }));
      } finally {
        setReanalyzingId(null);
      }
    },
    [byokKey, language, mode]
  );

  const handleReanalyzeFile = useCallback(
    async (record: VaultRecipeRecord, file: File) => {
      if (!mode) return;
      setReanalyzingId(record.id);
      try {
        const result = await importFromVideoFile({
          file,
          language,
          byokKey,
          sourceUrl: record.recipe.source_url || undefined,
          sourcePlatform: record.recipe.source_platform === 'instagram' ? 'instagram' : 'upload'
        });
        const merged = reanalyzePreservingUserFields(record.recipe, result.recipe);
        const saved = await saveRecipeToVault(merged, mode, record);
        setRecipes((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
        setDraftReviewMeta((prev) => ({
          ...prev,
          [saved.id]: {
            warnings: result.warnings,
            extractionSource: result.extractionSource,
            model: result.model
          }
        }));
      } finally {
        setReanalyzingId(null);
      }
    },
    [byokKey, language, mode]
  );

  // Process pending Web Share Target / Apple Shortcut payload once Vault is ready
  useEffect(() => {
    if (loading || !mode || shareHandledRef.current) return;
    const rawSearch = sessionStorage.getItem('clipchef-pending-share');
    if (rawSearch === null) return;
    shareHandledRef.current = true;
    sessionStorage.removeItem('clipchef-pending-share');

    const params = new URLSearchParams(rawSearch);
    if (params.get('sharedFile') === '1') {
      consumeSharedVideoFile().then((shared) => {
        if (!shared) return;
        const isIg = Boolean(shared.sourceUrl?.includes('instagram.com'));
        setRoute({ name: 'library' });
        handleStartFileImport(shared.file, {
          sourceUrl: shared.sourceUrl,
          sourcePlatform: isIg ? 'instagram' : 'upload'
        });
      });
      return;
    }

    const sharedUrl = extractSharedUrl(params);
    if (!sharedUrl) return;

    const norm = normalizeSourceUrl(sharedUrl);
    const existing = norm
      ? recipes.find((r) => normalizeSourceUrl(r.recipe.source_url) === norm)
      : undefined;
    if (existing) {
      setRoute({ name: 'detail', id: existing.id });
      return;
    }

    const platform = detectSourcePlatform(sharedUrl);
    if (platform === 'instagram' && !importStatus?.apifyConfigured) {
      setAddInitialUrl(sharedUrl);
      setAddSheetOpen(true);
      return;
    }

    setRoute({ name: 'library' });
    handleStartUrlImport(sharedUrl);
  }, [loading, mode, recipes, importStatus, handleStartFileImport, handleStartUrlImport]);

  if (loading) {
    return (
      <div className="min-h-screen surface-canvas flex items-center justify-center text-sm text-muted">
        Loading Recipe Vault...
      </div>
    );
  }

  if (!mode) {
    return (
      <SignInView
        oauthConfigured={auth.configured}
        authError={authError}
        allowDemo={ALLOW_DEMO_MODE}
        onStartDemo={handleStartDemo}
      />
    );
  }

  const activeDetailRecord =
    route.name === 'detail' ? recipes.find((r) => r.id === route.id) : undefined;
  const activeCookRecord = cookMode
    ? recipes.find((r) => r.id === cookMode.recipeId)
    : undefined;
  const activeEditorRecord =
    route.name === 'editor' && route.id ? recipes.find((r) => r.id === route.id) : undefined;

  const navigateTab = (tab: 'library' | 'settings') => {
    if (tab === 'settings') {
      setRoute({ name: 'settings' });
      return;
    }
    setRoute({ name: 'library' });
    setLibraryFilter('all');
  };

  const activeTab = route.name === 'settings' ? 'settings' : 'library';

  return (
    <div
      className={`min-h-screen surface-canvas text-ink ${
        timers.length > 0 ? 'pb-28' : 'pb-12'
      }`}
    >
      {/* Top Header */}
      <header
        aria-hidden={Boolean(cookMode && activeCookRecord)}
        className="sticky top-0 z-30 bg-[var(--bg-canvas)]/95 backdrop-blur-sm border-b border-[var(--border-hairline)]"
      >
        <div className="max-w-[960px] mx-auto px-5 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigateTab('library')}
            className="flex items-center gap-2.5 font-heading font-bold text-lg tracking-[-0.02em] text-ink"
          >
            <img
              src="/icon.svg"
              alt=""
              className="w-7 h-7 rounded-lg dark:ring-1 dark:ring-white/15"
            />
            ClipChef
          </button>

          <div className="flex items-center gap-2">
            {isOffline ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium surface-subtle hairline-border text-amber-600 dark:text-amber-400">
                <WifiOff className="w-3 h-3" />
                Offline
              </span>
            ) : mode === 'drive' ? (
              <div
                className={`relative inline-flex items-center p-[1.5px] rounded-full ${
                  syncing ? 'warm-progress-shimmer' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={handleSyncDrive}
                  disabled={syncing}
                  className={`relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium surface-subtle transition-all duration-300 ${
                    syncing
                      ? 'border border-transparent text-ink'
                      : syncStatus === 'success'
                        ? 'hairline-border sync-pill-success text-emerald-700 dark:text-emerald-300'
                        : 'hairline-border text-muted hover:text-ink'
                  }`}
                >
                  {syncing ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <Cloud
                      className={`w-3 h-3 ${
                        syncStatus === 'success' ? 'text-emerald-600 dark:text-emerald-400' : ''
                      }`}
                    />
                  )}
                  <span>{syncing ? 'Syncing' : 'Synced'}</span>
                </button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium surface-subtle hairline-border text-muted">
                Demo Mode
              </span>
            )}

            {route.name === 'library' && !cookMode && !(isOffline && mode === 'drive') && (
              <button
                type="button"
                onClick={() => {
                  setAddInitialUrl('');
                  setAddSheetOpen(true);
                }}
                className="hidden sm:inline-flex h-10 px-3.5 rounded-full btn-primary font-medium text-xs items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Recipe
              </button>
            )}

            <button
              type="button"
              onClick={() => navigateTab('settings')}
              aria-label="Settings"
              aria-current={activeTab === 'settings' ? 'page' : undefined}
              title="Settings"
              className={`inline-flex w-11 h-11 items-center justify-center rounded-full hover-pill-glow ${
                activeTab === 'settings'
                  ? 'surface-card text-ink hairline-border'
                  : 'text-muted'
              }`}
            >
              <SettingsIcon className="w-4 h-4" />
            </button>

            <div ref={signOutRef} className="relative">
              <button
                type="button"
                onClick={() => setConfirmSignOut((v) => !v)}
                aria-label={mode === 'drive' ? 'Sign out' : 'Exit Demo Mode'}
                aria-expanded={confirmSignOut}
                title={mode === 'drive' ? 'Sign out' : 'Exit Demo Mode'}
                className={`inline-flex w-11 h-11 items-center justify-center rounded-full hover-pill-glow ${
                  confirmSignOut ? 'surface-card text-ink hairline-border' : 'text-muted'
                }`}
              >
                <LogOut className="w-4 h-4" />
              </button>

              {confirmSignOut && (
                <div
                  role="dialog"
                  aria-label={mode === 'drive' ? 'Confirm sign out' : 'Confirm exit demo'}
                  className="absolute right-0 top-full mt-2 w-64 p-3.5 rounded-xl surface-card hairline-border shadow-md space-y-3 z-50 animate-stage-fade"
                >
                  <p className="text-xs text-ink leading-relaxed">
                    {mode === 'drive'
                      ? 'Sign out and clear cached recipes on this device?'
                      : 'Exit Demo Mode and clear demo recipes from this browser?'}
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmSignOut(false)}
                      className="h-9 px-3 rounded-lg btn-secondary text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmSignOut(false);
                        handleSignOut();
                      }}
                      className="h-9 px-3 rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-medium"
                    >
                      {mode === 'drive' ? 'Sign Out' : 'Exit Demo'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main
        aria-hidden={Boolean(cookMode && activeCookRecord)}
        inert={Boolean(cookMode && activeCookRecord)}
        className="max-w-[960px] mx-auto px-5 pt-6"
        style={
          timers.length > 0
            ? { paddingBottom: 'calc(var(--timer-bar-height, 0px) + 1.5rem)' }
            : undefined
        }
      >
        {isOffline && mode === 'drive' && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl surface-subtle hairline-border text-xs text-muted flex items-center gap-2">
            <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>You&apos;re offline. You can read your saved recipes, but editing needs a connection.</span>
          </div>
        )}
        {route.name === 'library' && (
          <LibraryView
            recipes={recipes}
            activeFilter={libraryFilter}
            importJobs={importJobs}
            onFilterChange={setLibraryFilter}
            onSelectRecipe={(id) => setRoute({ name: 'detail', id })}
            onToggleFavorite={handleToggleFavorite}
            onRetryImportJob={(job) => {
              setImportJobs((prev) => prev.filter((j) => j.id !== job.id));
              if (job.kind === 'url' && job.sourceUrl) {
                handleStartUrlImport(job.sourceUrl);
              }
            }}
            onDismissImportJob={(jobId) =>
              setImportJobs((prev) => prev.filter((j) => j.id !== jobId))
            }
            onUploadFallbackForJob={(job) => {
              setFallbackUploadJob(job);
              fallbackFileRef.current?.click();
            }}
            onOpenSettings={() => setRoute({ name: 'settings' })}
          />
        )}

        {route.name === 'detail' && activeDetailRecord && (
          <RecipeDetailView
            record={activeDetailRecord}
            isOffline={isOffline}
            reviewMeta={draftReviewMeta[activeDetailRecord.id]}
            reanalyzing={reanalyzingId === activeDetailRecord.id}
            apifyConfigured={Boolean(importStatus?.apifyConfigured)}
            checkedItems={checkedByRecipe[activeDetailRecord.id] ?? {}}
            onCheckedItemsChange={(next) =>
              setCheckedByRecipe((prev) => ({ ...prev, [activeDetailRecord.id]: next }))
            }
            onBack={() => setRoute({ name: 'library' })}
            onEdit={() => setRoute({ name: 'editor', id: activeDetailRecord.id })}
            onSaveRecipe={(updated) => handleSaveRecipe(updated, activeDetailRecord)}
            onToggleFavorite={() => handleToggleFavorite(activeDetailRecord)}
            onChangeStatus={(status) => handleStatusChange(activeDetailRecord, status)}
            onStartCookMode={(targetServings, checkedItems) =>
              setCookMode({
                recipeId: activeDetailRecord.id,
                targetServings,
                checkedItems
              })
            }
            onStartTimer={(durationSeconds, name, stepNumber) =>
              handleStartTimer(durationSeconds, name, stepNumber, activeDetailRecord.id)
            }
            onReanalyzeUrl={handleReanalyzeUrl}
            onReanalyzeFile={handleReanalyzeFile}
          />
        )}

        {route.name === 'editor' && (
          <RecipeEditorView
            existingRecord={activeEditorRecord}
            initialRecipe={route.prefill?.recipe}
            conversionMeta={
              route.prefill
                ? {
                    engine: route.prefill.engine,
                    missingFields: route.prefill.missingFields
                  }
                : undefined
            }
            allRecipes={recipes}
            onCancel={() =>
              activeEditorRecord
                ? setRoute({ name: 'detail', id: activeEditorRecord.id })
                : setRoute({ name: 'library' })
            }
            onSave={(updated) => handleSaveRecipe(updated, activeEditorRecord)}
            onDelete={
              activeEditorRecord ? () => handleDeleteRecipe(activeEditorRecord) : undefined
            }
            onOpenDuplicate={(id) => setRoute({ name: 'detail', id })}
          />
        )}

        {route.name === 'settings' && (
          <SettingsView
            mode={mode}
            oauthConfigured={auth.configured}
            user={auth.user}
            lastSyncedAt={lastSyncedAt}
            isOffline={isOffline}
            syncing={syncing}
            theme={theme}
            language={language}
            byokKey={byokKey}
            importStatus={importStatus}
            onThemeChange={(t) => {
              setTheme(t);
              setMeta('theme', t).catch(() => {});
            }}
            onLanguageChange={(lang) => {
              setLanguage(lang);
              setMeta('language', lang).catch(() => {});
            }}
            onByokKeyChange={(key) => {
              setByokKey(key);
              setMeta('byokGeminiKey', key).catch(() => {});
            }}
            onSyncNow={handleSyncDrive}
            onResetDemo={handleResetDemo}
          />
        )}
      </main>

      {/* Floating + Add Button (Mobile Library only so it stays in thumb reach without detaching on desktop) */}
      {route.name === 'library' && !cookMode && !(isOffline && mode === 'drive') && (
        <button
          type="button"
          onClick={() => {
            setAddInitialUrl('');
            setAddSheetOpen(true);
          }}
          style={{ bottom: 'calc(var(--timer-bar-height, 0px) + 1.25rem)' }}
          className="sm:hidden fixed right-5 z-40 h-12 px-5 rounded-full btn-primary font-medium text-sm inline-flex items-center gap-2 shadow-md transition-all active:scale-95"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      )}

      {/* Full-Screen Cook Mode */}
      {cookMode && activeCookRecord && (
        <CookModeView
          record={activeCookRecord}
          targetServings={cookMode.targetServings}
          checkedItems={cookMode.checkedItems}
          isOffline={isOffline}
          hasActiveTimers={timers.length > 0}
          onTargetServingsChange={(targetServings) =>
            setCookMode((prev) => (prev ? { ...prev, targetServings } : prev))
          }
          onToggleIngredient={(key) => {
            setCookMode((prev) => {
              if (!prev) return prev;
              const nextChecked = { ...prev.checkedItems, [key]: !prev.checkedItems[key] };
              setCheckedByRecipe((byRecipe) => ({
                ...byRecipe,
                [prev.recipeId]: nextChecked
              }));
              return { ...prev, checkedItems: nextChecked };
            });
          }}
          onStartTimer={(durationSeconds, name, stepNumber) =>
            handleStartTimer(durationSeconds, name, stepNumber, activeCookRecord.id)
          }
          onFinishAndMarkCooked={async () => {
            if (activeCookRecord.recipe.status !== 'cooked') {
              await handleSaveRecipe(
                { ...activeCookRecord.recipe, status: 'cooked' },
                activeCookRecord
              );
            }
          }}
          onExit={() => setCookMode(null)}
        />
      )}

      {/* Sticky Bottom Multi-Timer Bar */}
      <MultiTimerBar
        timers={timers}
        offsetForMobileNav={false}
        showAddButton={false}
        onTogglePause={handleToggleTimerPause}
        onAddMinute={handleAddTimerMinute}
        onRename={handleRenameTimer}
        onDismiss={handleDismissTimer}
        onCreateCustom={(name, durationSeconds) =>
          handleStartTimer(durationSeconds, name, undefined, cookMode?.recipeId)
        }
      />

      {/* Hidden fallback file input for failed URL import jobs */}
      <input
        ref={fallbackFileRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          const job = fallbackUploadJob;
          setFallbackUploadJob(null);
          if (!file) return;
          if (job) {
            setImportJobs((prev) => prev.filter((j) => j.id !== job.id));
          }
          const isIg = Boolean(job?.sourceUrl?.includes('instagram.com'));
          handleStartFileImport(file, {
            sourceUrl: job?.sourceUrl,
            sourcePlatform: isIg ? 'instagram' : 'upload'
          });
        }}
      />

      {/* Add / Import Sheet */}
      <AddRecipeSheet
        open={addSheetOpen}
        mode={mode}
        recipes={recipes}
        language={language}
        isOffline={isOffline}
        byokKey={byokKey}
        apifyConfigured={Boolean(importStatus?.apifyConfigured)}
        initialVideoUrl={addInitialUrl}
        onClose={() => {
          setAddSheetOpen(false);
          setAddInitialUrl('');
        }}
        onCreateManual={() => setRoute({ name: 'editor' })}
        onConvertedPaste={(result) => {
          setAddSheetOpen(false);
          setRoute({ name: 'editor', prefill: result });
        }}
        onOpenExisting={(id) => setRoute({ name: 'detail', id })}
        onImportUrl={(url) => handleStartUrlImport(url)}
        onImportFile={(file, opts) => handleStartFileImport(file, opts)}
      />
    </div>
  );
}
