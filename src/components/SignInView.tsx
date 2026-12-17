import { Cloud, FolderLock, Play } from 'lucide-react';

interface SignInViewProps {
  oauthConfigured: boolean;
  authError: string | null;
  onStartDemo: () => void;
}

export function SignInView({ oauthConfigured, authError, onStartDemo }: SignInViewProps) {
  return (
    <div className="min-h-screen surface-canvas flex flex-col items-center justify-center px-5 py-12">
      <div className="w-full max-w-md hairline-border rounded-2xl surface-canvas p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <img
            src="/icon.svg"
            alt=""
            className="w-10 h-10 rounded-xl shrink-0 dark:ring-1 dark:ring-white/15"
          />
          <div>
            <h1 className="font-heading text-xl font-bold tracking-[-0.02em] text-ink">
              ClipChef
            </h1>
            <p className="text-xs text-muted">Personal Recipe Vault</p>
          </div>
        </div>

        <h2 className="font-heading text-2xl font-bold tracking-[-0.02em] text-ink mb-2">
          Your recipes, as portable Markdown.
        </h2>
        <p className="text-sm text-muted leading-relaxed mb-6">
          Store scalable recipes directly in your own Google Drive{' '}
          <code className="px-1.5 py-0.5 rounded surface-subtle hairline-border text-xs text-ink">
            clipchef/
          </code>{' '}
          Recipe Vault. Adjust servings on the fly without modifying your files.
        </p>

        {authError && (
          <div className="mb-5 p-3 rounded-lg hairline-border surface-subtle text-xs text-red-600 dark:text-red-400">
            Sign-in could not be completed ({authError}). You can retry or explore Local Demo Mode.
          </div>
        )}

        <div className="space-y-3">
          {oauthConfigured ? (
            <a
              href="/api/auth/google"
              className="w-full h-11 px-4 rounded-lg btn-primary font-medium text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
            >
              <Cloud className="w-4 h-4" />
              Connect Google Drive
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="w-full h-11 px-4 rounded-lg btn-secondary font-medium text-sm flex items-center justify-center gap-2 opacity-50 cursor-not-allowed"
              title="Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and COOKIE_SECRET in .env to enable Drive OAuth"
            >
              <Cloud className="w-4 h-4" />
              Connect Google Drive (OAuth not configured)
            </button>
          )}

          <button
            type="button"
            onClick={onStartDemo}
            className="w-full h-11 px-4 rounded-lg btn-secondary font-medium text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Play className="w-4 h-4" />
            Try Local Demo Mode
          </button>
        </div>

        <div className="mt-6 pt-5 border-t border-[var(--border-hairline)] flex items-start gap-2.5 text-xs text-muted">
          <FolderLock className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            Uses Google&apos;s non-sensitive <code className="text-ink">drive.file</code> scope —
            ClipChef can only access files and folders it creates inside your Recipe Vault.
          </p>
        </div>
      </div>
    </div>
  );
}
