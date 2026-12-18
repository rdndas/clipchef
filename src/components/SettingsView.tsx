import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ImportServiceStatus } from '../domain/types.ts';
import type { AppMode, ThemePreference } from '../storage/db.ts';
import { GoogleDriveIcon } from './GoogleDriveIcon.tsx';

interface SettingsViewProps {
  mode: AppMode;
  oauthConfigured: boolean;
  user: { email: string; name: string } | null;
  lastSyncedAt: string | null;
  isOffline: boolean;
  syncing: boolean;
  theme: ThemePreference;
  language: string;
  byokKey: string;
  importStatus: ImportServiceStatus | null;
  onThemeChange: (theme: ThemePreference) => void;
  onLanguageChange: (lang: string) => void;
  onByokKeyChange: (key: string) => void;
  onSyncNow: () => void;
  onResetDemo: () => void;
}

export function SettingsView({
  mode,
  oauthConfigured,
  user,
  lastSyncedAt,
  isOffline,
  syncing,
  theme,
  language,
  byokKey,
  importStatus,
  onThemeChange,
  onLanguageChange,
  onByokKeyChange,
  onSyncNow,
  onResetDemo
}: SettingsViewProps) {
  const [keyDraft, setKeyDraft] = useState(byokKey);
  const [showKey, setShowKey] = useState(false);
  const [keySavedNotice, setKeySavedNotice] = useState<string | null>(null);
  const [copiedShortcutUrl, setCopiedShortcutUrl] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const shareUrlTemplate =
    typeof window !== 'undefined' ? `${window.location.origin}/share?url=` : 'https://your-app.run.app/share?url=';

  const handleCopyShortcutUrl = async () => {
    try {
      await navigator.clipboard?.writeText?.(shareUrlTemplate);
      setCopiedShortcutUrl(true);
      window.setTimeout(() => setCopiedShortcutUrl(false), 2500);
    } catch {
      // Ignore clipboard errors
    }
  };

  useEffect(() => {
    setKeyDraft(byokKey);
  }, [byokKey]);

  const handleSaveKey = () => {
    onByokKeyChange(keyDraft.trim());
    setKeySavedNotice(keyDraft.trim() ? 'Personal Gemini key saved locally.' : 'Personal key cleared.');
    window.setTimeout(() => setKeySavedNotice(null), 3000);
  };
  return (
    <div className="space-y-6 pb-8">
      <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-ink">Settings</h1>

      {/* Recipe Vault Sync */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-heading text-base font-semibold text-ink">Recipe Vault Sync</h2>
            <p className="text-xs text-muted mt-0.5">
              {mode === 'drive'
                ? `Connected to Google Drive (${user?.email ?? 'Connected'})`
                : 'Demo mode (saved in this browser)'}
            </p>
            {lastSyncedAt && (
              <p className="text-[11px] text-muted mt-1 tabular-nums">
                Last synced: {new Date(lastSyncedAt).toLocaleString()}
              </p>
            )}
          </div>

          {mode === 'drive' ? (
            <button
              type="button"
              disabled={isOffline || syncing}
              onClick={onSyncNow}
              className="h-10 px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  window.setTimeout(() => setConfirmReset(false), 4000);
                  return;
                }
                setConfirmReset(false);
                onResetDemo();
              }}
              className={`h-10 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                confirmReset
                  ? 'status-draft border'
                  : 'btn-secondary'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              {confirmReset ? 'Tap again to reset' : 'Reset Demo Recipes'}
            </button>
          )}
        </div>

        {mode !== 'drive' && oauthConfigured && (
          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2.5">
            <a
              href="/api/auth/google"
              className="h-10 px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-2 shrink-0 whitespace-nowrap"
            >
              <GoogleDriveIcon className="w-4 h-4 shrink-0" />
              Connect Google Drive
            </a>
          </div>
        )}
      </section>

      {/* Appearance & Language */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-5">
        <div className="space-y-2">
          <h2 className="font-heading text-base font-semibold text-ink">Appearance</h2>
          <div
            role="radiogroup"
            aria-label="Theme preference"
            className="relative grid grid-cols-3 p-1 rounded-xl surface-subtle hairline-border"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-lg surface-card shadow-xs border border-[var(--border-hairline)] transition-transform duration-200 ease-out pointer-events-none"
              style={{
                transform: `translateX(${
                  (['system', 'light', 'dark'].indexOf(theme) === -1
                    ? 0
                    : ['system', 'light', 'dark'].indexOf(theme)) * 100
                }%)`
              }}
            />
            {(
              [
                { id: 'system', label: 'System', icon: Monitor },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'dark', label: 'Dark', icon: Moon }
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onThemeChange(opt.id)}
                  className={`relative z-10 h-11 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    active ? 'text-ink font-semibold' : 'text-muted hover:text-ink'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5 pt-4 border-t border-[var(--border-hairline)]">
          <label htmlFor="language-select" className="block text-xs font-medium text-muted">
            Recipe Language
          </label>
          <select
            id="language-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="w-full sm:w-64 py-2.5 px-3 rounded-lg surface-canvas border border-[var(--border-control)] text-sm text-ink leading-5"
          >
            <option value="en">English</option>
            <option value="es">Spanish</option>
            <option value="fr">French</option>
            <option value="hi">Hindi</option>
          </select>
        </div>
      </section>

      {/* AI Extraction (Gemini) */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-heading text-base font-semibold text-ink">
            Video &amp; Text Import
          </h2>
          <p className="text-xs text-muted leading-relaxed">
            {importStatus?.geminiConfigured
              ? 'Automatic video import is on.'
              : 'Add a personal Gemini key below to import from videos and text.'}
          </p>
          {importStatus && (
            <div className="space-y-0.5 text-[11px] text-muted">
              <p>
                YouTube description &amp; caption import:{' '}
                <span className="font-medium text-ink">
                  {importStatus.youtubeApiConfigured ? 'Active' : 'Watches video directly'}
                </span>
              </p>
              <p>
                Instagram link import:{' '}
                <span className="font-medium text-ink">
                  {importStatus.apifyConfigured ? 'Active' : 'Upload video file'}
                </span>
              </p>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
          <label htmlFor="byok-gemini-key" className="block text-xs font-medium text-muted">
            Personal Gemini key (optional, stored only on this device)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="byok-gemini-key"
                type={showKey ? 'text' : 'password'}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder="AIza..."
                className="w-full h-11 pl-9 pr-11 rounded-lg surface-subtle border border-[var(--border-control)] text-sm text-ink placeholder:text-muted focus:border-[var(--accent-primary)]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-md text-muted hover:text-ink"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveKey}
                className="h-11 px-4 rounded-lg btn-primary text-xs font-medium"
              >
                Save Key
              </button>
              {byokKey && (
                <button
                  type="button"
                  onClick={() => {
                    setKeyDraft('');
                    onByokKeyChange('');
                    setKeySavedNotice('Personal key cleared.');
                    window.setTimeout(() => setKeySavedNotice(null), 3000);
                  }}
                  className="h-11 px-3 rounded-lg btn-secondary text-xs font-medium"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {keySavedNotice && (
            <p role="status" aria-live="polite" className="text-xs text-[var(--sage-ink)]">
              {keySavedNotice}
            </p>
          )}
        </div>
      </section>

      {/* Mobile & Quick Sharing */}
      <section className="hairline-border rounded-2xl surface-card p-5 space-y-3">
        <h2 className="font-heading text-base font-semibold text-ink">
          Mobile &amp; Quick Sharing
        </h2>

        <details className="group rounded-xl surface-subtle hairline-border">
          <summary className="px-4 py-3 text-xs font-semibold text-ink cursor-pointer select-none list-none flex items-center justify-between">
            <span>iOS Apple Shortcut (Link Sharing)</span>
            <span className="text-[11px] font-medium text-muted group-open:hidden">Show steps</span>
            <span className="text-[11px] font-medium text-muted hidden group-open:inline">Hide steps</span>
          </summary>
          <div className="px-4 pb-4 pt-1 space-y-2.5 border-t border-[var(--border-hairline)]">
            <p className="text-xs text-muted leading-relaxed">
              On iPhone or iPad, set up a quick Apple Shortcut to send YouTube or Instagram links
              from the Share Sheet to ClipChef:
            </p>

            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-2 rounded-lg surface-card hairline-border text-[11px] text-ink truncate">
                {shareUrlTemplate}
              </code>
              <button
                type="button"
                onClick={handleCopyShortcutUrl}
                className="h-10 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedShortcutUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--sage-ink)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy URL
                  </>
                )}
              </button>
            </div>

            <ol className="list-decimal list-inside space-y-1 text-xs text-muted leading-relaxed">
              <li>
                Open the <span className="font-medium text-ink">Shortcuts</span> app and tap{' '}
                <span className="font-medium text-ink">+</span> to create a shortcut named{' '}
                <span className="font-medium text-ink">Save to ClipChef</span>.
              </li>
              <li>
                Enable <span className="font-medium text-ink">Show in Share Sheet</span> (accept{' '}
                <span className="font-medium text-ink">URLs</span>).
              </li>
              <li>
                Add action <span className="font-medium text-ink">URL Encode</span> on{' '}
                <span className="font-medium text-ink">Shortcut Input</span>.
              </li>
              <li>
                Add action <span className="font-medium text-ink">Open URLs</span> with the link you
                copied above, followed by <span className="font-medium text-ink">[URL Encoded Text]</span>.
              </li>
            </ol>
          </div>
        </details>

        <details className="group rounded-xl surface-subtle hairline-border">
          <summary className="px-4 py-3 text-xs font-semibold text-ink cursor-pointer select-none list-none flex items-center justify-between">
            <span>Android &amp; Home Screen App Guide</span>
            <span className="text-[11px] font-medium text-muted group-open:hidden">Show guide</span>
            <span className="text-[11px] font-medium text-muted hidden group-open:inline">Hide guide</span>
          </summary>
          <div className="px-4 pb-4 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-muted border-t border-[var(--border-hairline)]">
            <div className="space-y-1">
              <p className="font-semibold text-ink">Sharing on Android</p>
              <p className="leading-relaxed">
                Install ClipChef from Chrome (Add to Home Screen) to share links and downloaded video
                files directly from YouTube, Instagram, or Gallery.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-ink">Direct Link Import &amp; Home Screen App</p>
              <p className="leading-relaxed">
                Tap <span className="font-medium text-ink">Add Recipe</span> in your library to paste any
                YouTube or Instagram link. On iPhone, use Safari&apos;s Share →{' '}
                <span className="font-medium text-ink">Add to Home Screen</span> for full-screen
                cooking.
              </p>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
