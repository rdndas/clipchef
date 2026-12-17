import {
  Check,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Share2,
  Sun
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ImportServiceStatus } from '../domain/types.ts';
import type { AppMode, ThemePreference } from '../storage/db.ts';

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
  onSignOut: () => void;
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
  onResetDemo,
  onSignOut
}: SettingsViewProps) {
  const [keyDraft, setKeyDraft] = useState(byokKey);
  const [showKey, setShowKey] = useState(false);
  const [keySavedNotice, setKeySavedNotice] = useState<string | null>(null);
  const [copiedShortcutUrl, setCopiedShortcutUrl] = useState(false);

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
      <section className="hairline-border rounded-2xl surface-canvas p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-heading text-base font-semibold text-ink">Recipe Vault Sync</h2>
            <p className="text-xs text-muted mt-0.5">
              {mode === 'drive'
                ? `Connected to Google Drive (${user?.email ?? 'Signed in'})`
                : 'Running in Local Demo Mode (IndexedDB)'}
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
              className="h-9 px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onResetDemo}
              className="h-9 px-3.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              Reset Demo Recipes
            </button>
          )}
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2.5">
          {mode !== 'drive' && oauthConfigured && (
            <a
              href="/api/auth/google"
              className="h-9 px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              Connect Google Drive
            </a>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="h-9 px-3.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            {mode === 'drive' ? 'Sign Out' : 'Exit Demo Mode'}
          </button>
        </div>
      </section>

      {/* Appearance & Language */}
      <section className="hairline-border rounded-2xl surface-canvas p-5 space-y-5">
        <div className="space-y-2">
          <h2 className="font-heading text-base font-semibold text-ink">Appearance</h2>
          <div className="grid grid-cols-3 gap-2">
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
                  onClick={() => onThemeChange(opt.id)}
                  className={`h-10 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    active ? 'btn-primary' : 'btn-secondary'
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
            Output Language
          </label>
          <select
            id="language-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="w-full sm:w-64 h-11 px-3 rounded-lg surface-canvas hairline-border text-sm text-ink"
          >
            <option value="en">English (en)</option>
            <option value="es">Spanish (es)</option>
            <option value="fr">French (fr)</option>
            <option value="hi">Hindi (hi)</option>
          </select>
        </div>
      </section>

      {/* AI Extraction (Gemini) */}
      <section className="hairline-border rounded-2xl surface-canvas p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-heading text-base font-semibold text-ink">
            AI Extraction (Gemini)
          </h2>
          <p className="text-xs text-muted leading-relaxed">
            {importStatus?.geminiConfigured
              ? `App-managed Gemini key is active (${importStatus.videoModel} for video, ${importStatus.textModel} for text).`
              : 'No server Gemini key is configured. Add your own Gemini API key below to enable video & AI text extraction.'}
          </p>
          {importStatus && (
            <div className="space-y-0.5 text-[11px] text-muted">
              <p>
                YouTube Data API v3 (description-first):{' '}
                <span className="font-medium text-ink">
                  {importStatus.youtubeApiConfigured ? 'Enabled' : 'Not configured (video-only)'}
                </span>
              </p>
              <p>
                Apify Instagram Extractor:{' '}
                <span className="font-medium text-ink">
                  {importStatus.apifyConfigured ? 'Enabled' : 'Not configured (upload fallback)'}
                </span>
              </p>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
          <label htmlFor="byok-gemini-key" className="block text-xs font-medium text-muted">
            Bring Your Own Gemini API Key (Optional, stored locally on this device)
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
                className="w-full h-10 pl-9 pr-10 rounded-lg surface-subtle hairline-border text-sm text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveKey}
                className="h-10 px-4 rounded-lg btn-primary text-xs font-medium"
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
                  className="h-10 px-3 rounded-lg btn-secondary text-xs font-medium"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {keySavedNotice && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">{keySavedNotice}</p>
          )}
        </div>
      </section>

      {/* Mobile & Quick Sharing */}
      <section className="hairline-border rounded-2xl surface-canvas p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-muted" />
          <h2 className="font-heading text-base font-semibold text-ink">
            Mobile &amp; Quick Sharing
          </h2>
        </div>

        <div className="space-y-3">
          <div className="p-3.5 rounded-xl surface-subtle hairline-border space-y-2.5">
            <p className="text-xs font-semibold text-ink">iOS Apple Shortcut (Link Sharing)</p>
            <p className="text-xs text-muted leading-relaxed">
              iOS does not support native PWA Share Targets, so a 3-action Apple Shortcut lets you
              send YouTube or Instagram links straight from the iOS Share Sheet into ClipChef:
            </p>

            <div className="flex items-center gap-2">
              <code className="flex-1 px-2.5 py-1.5 rounded-lg surface-canvas hairline-border text-[11px] text-ink truncate">
                {shareUrlTemplate}
              </code>
              <button
                type="button"
                onClick={handleCopyShortcutUrl}
                className="h-8 px-2.5 rounded-lg btn-secondary text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
              >
                {copiedShortcutUrl ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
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
                Add action <span className="font-medium text-ink">Open URLs</span> with the copied
                prefix followed by <span className="font-medium text-ink">[URL Encoded Text]</span>.
              </li>
            </ol>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-muted">
            <div className="p-3.5 rounded-xl surface-subtle hairline-border space-y-1">
              <p className="font-semibold text-ink">Android PWA Share Sheet</p>
              <p className="leading-relaxed">
                Install ClipChef from Chrome (Add to Home Screen) to share links and downloaded video
                files directly from YouTube, Instagram, or Gallery.
              </p>
            </div>
            <div className="p-3.5 rounded-xl surface-subtle hairline-border space-y-1">
              <p className="font-semibold text-ink">Direct Link Import (All Platforms)</p>
              <p className="leading-relaxed">
                Paste any YouTube or Instagram URL directly into the Quick Import bar on the
                Library screen or via <span className="font-medium text-ink">+ Add</span>.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
