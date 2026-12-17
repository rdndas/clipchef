import {
  BookOpen,
  Cloud,
  FileEdit,
  Plus,
  RefreshCw,
  Settings as SettingsIcon,
  Star,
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
  const themeMeta = document.querySelector('meta[name="theme-color"]:not([media])') as HTMLMetaElement | null;
  if (themeMeta) {
    themeMeta.content = useDark ? '#09090B' : '#FFFFFF';
  }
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
        fetchImportServiceStatus().then((status) => {
          if (status) setImportStatus(status);
        });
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

      if (savedMode === 'demo' || (!navigator.onLine && cached.length > 0)) {
        const activeMode: AppMode = savedMode === 'drive' ? 'drive' : 'demo';
        setMode(activeMode);
        if (activeMode === 'demo' && cached.length === 0) {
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
          stageText: 'Prepping the ingredients...'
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
                  'Saved locally because Google Drive sync failed. Open Edit → Save once back online.',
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
          stageText: 'Prepping the ingredients...'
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
                  'Saved locally because Google Drive sync failed. Open Edit → Save once back online.',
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
        onStartDemo={handleStartDemo}
      />
    );
  }

  const draftCount = recipes.filter((r) => r.recipe.status === 'draft').length;
  const activeDetailRecord =
    route.name === 'detail' ? recipes.find((r) => r.id === route.id) : undefined;
  const activeCookRecord = cookMode
    ? recipes.find((r) => r.id === cookMode.recipeId)
    : undefined;
  const activeEditorRecord =
    route.name === 'editor' && route.id ? recipes.find((r) => r.id === route.id) : undefined;

  const navigateTab = (tab: 'library' | 'drafts' | 'favorites' | 'settings') => {
    if (tab === 'settings') {
      setRoute({ name: 'settings' });
      return;
    }
    setRoute({ name: 'library' });
    setLibraryFilter(tab === 'library' ? 'all' : tab === 'drafts' ? 'draft' : 'favorites');
  };

  const activeTab =
    route.name === 'settings'
      ? 'settings'
      : route.name === 'library' && libraryFilter === 'draft'
        ? 'drafts'
        : route.name === 'library' && libraryFilter === 'favorites'
          ? 'favorites'
          : 'library';

  return (
    <div
      className={`min-h-screen surface-canvas text-ink ${
        timers.length > 0 ? 'pb-40 md:pb-28' : 'pb-24 md:pb-12'
      }`}
    >
      {/* Top Header */}
      <header className="sticky top-0 z-30 surface-canvas/95 backdrop-blur-sm border-b border-[var(--border-hairline)]">
        <div className="max-w-[960px] mx-auto px-5 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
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

            <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
              <button
                type="button"
                onClick={() => navigateTab('library')}
                className={`h-8 px-3.5 rounded-full text-xs font-medium hover-pill-glow ${
                  activeTab === 'library'
                    ? 'surface-subtle text-ink'
                    : 'text-muted'
                }`}
              >
                Library
              </button>
              <button
                type="button"
                onClick={() => navigateTab('drafts')}
                className={`h-8 px-3.5 rounded-full text-xs font-medium hover-pill-glow ${
                  activeTab === 'drafts'
                    ? 'surface-subtle text-ink'
                    : 'text-muted'
                }`}
              >
                Drafts{draftCount > 0 ? ` (${draftCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => navigateTab('favorites')}
                className={`h-8 px-3.5 rounded-full text-xs font-medium hover-pill-glow ${
                  activeTab === 'favorites'
                    ? 'surface-subtle text-ink'
                    : 'text-muted'
                }`}
              >
                Favorites
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {isOffline ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium surface-subtle hairline-border text-amber-600 dark:text-amber-400">
                <WifiOff className="w-3 h-3" />
                Offline
              </span>
            ) : mode === 'drive' ? (
              <div className="relative inline-flex items-center p-[1.5px] rounded-full">
                {syncing && (
                  <>
                    <span
                      aria-hidden="true"
                      className="sync-google-ring pointer-events-none absolute -inset-[2px] rounded-full overflow-hidden blur-[6px] opacity-85"
                    />
                    <span
                      aria-hidden="true"
                      className="sync-google-ring pointer-events-none absolute inset-0 rounded-full overflow-hidden"
                    />
                  </>
                )}
                <button
                  type="button"
                  onClick={handleSyncDrive}
                  disabled={syncing}
                  className={`relative z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium surface-subtle transition-all duration-300 ${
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
                Demo Vault
              </span>
            )}

            <button
              type="button"
              onClick={() => navigateTab('settings')}
              aria-label="Settings"
              className="hidden md:inline-flex w-9 h-9 items-center justify-center rounded-full text-muted hover-pill-glow"
            >
              <SettingsIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-[960px] mx-auto px-5 pt-6">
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
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Floating + Add Button */}
      {route.name !== 'editor' && !cookMode && !(isOffline && mode === 'drive') && (
        <button
          type="button"
          onClick={() => {
            setAddInitialUrl('');
            setAddSheetOpen(true);
          }}
          className={`fixed right-5 ${
            timers.length > 0 ? 'bottom-36 md:bottom-20' : 'bottom-20 md:bottom-8'
          } z-40 h-12 px-5 rounded-full btn-primary font-medium text-sm inline-flex items-center gap-2 transition-transform active:scale-95`}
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
          onToggleIngredient={(key) =>
            setCookMode((prev) =>
              prev
                ? {
                    ...prev,
                    checkedItems: { ...prev.checkedItems, [key]: !prev.checkedItems[key] }
                  }
                : prev
            )
          }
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
        offsetForMobileNav={!cookMode}
        showAddButton={timers.length > 0 && Boolean(cookMode)}
        onTogglePause={handleToggleTimerPause}
        onAddMinute={handleAddTimerMinute}
        onRename={handleRenameTimer}
        onDismiss={handleDismissTimer}
        onCreateCustom={(name, durationSeconds) =>
          handleStartTimer(durationSeconds, name, undefined, cookMode?.recipeId)
        }
      />

      {/* Mobile 4-Item Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 surface-canvas/95 backdrop-blur-sm border-t border-[var(--border-hairline)] grid grid-cols-4"
      >
        {(
          [
            { id: 'library', label: 'Library', icon: BookOpen },
            { id: 'drafts', label: 'Drafts', icon: FileEdit },
            { id: 'favorites', label: 'Favorites', icon: Star },
            { id: 'settings', label: 'Settings', icon: SettingsIcon }
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? 'text-ink' : 'text-muted'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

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
