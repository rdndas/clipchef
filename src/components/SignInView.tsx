import { Check, FolderLock, Minus, Play, Plus, Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { scaleIngredientLine } from '../domain/scaler.ts';
import { GoogleDriveIcon } from './GoogleDriveIcon.tsx';

interface SignInViewProps {
  oauthConfigured: boolean;
  authError: string | null;
  allowDemo: boolean;
  onStartDemo: () => void;
}

function getAuthErrorMessage(authError: string, allowDemo: boolean): string {
  switch (authError) {
    case 'access_denied':
      return 'Google Drive connection was canceled. Please try again.';
    case 'not_allowed':
      return 'This Google account does not have access to this vault. Try another account.';
    case 'invalid_state':
      return 'Your session expired. Please try connecting again.';
    case 'unconfigured':
      return 'Google Drive is not set up on this server yet.';
    default:
      return allowDemo
        ? 'Could not connect to Google Drive. Try again or open the demo.'
        : 'Could not connect to Google Drive. Please try again.';
  }
}

export function SignInView({ oauthConfigured, authError, allowDemo, onStartDemo }: SignInViewProps) {
  const [previewServings, setPreviewServings] = useState(2);
  const [previewTimerLeft, setPreviewTimerLeft] = useState<number | null>(null);

  useEffect(() => {
    if (previewTimerLeft === null || previewTimerLeft <= 0) return;
    const id = window.setInterval(() => {
      setPreviewTimerLeft((prev) => (prev !== null && prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [previewTimerLeft]);

  const soyIngredient = scaleIngredientLine('2 tbsp soy sauce', 2, previewServings).text;
  const oilIngredient = scaleIngredientLine('1.5 tsp toasted sesame oil', 2, previewServings).text;
  const soyAmountOnly = scaleIngredientLine('2 tbsp', 2, previewServings).text;

  const formatMiniTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen surface-canvas signin-atmosphere flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-[420px] lg:max-w-[860px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Auth Card */}
        <div className="lg:col-span-6 hairline-border rounded-2xl surface-card p-7 sm:p-9 shadow-sm dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)]">
          <div className="flex flex-col items-center lg:items-start text-center lg:text-left mb-7">
            <img
              src="/icon.svg"
              alt=""
              className="w-12 h-12 rounded-2xl mb-3.5 shadow-xs dark:ring-1 dark:ring-white/15"
            />
            <h1 className="font-heading text-lg font-bold tracking-[-0.02em] text-ink leading-tight">
              ClipChef
            </h1>
            <p className="text-xs text-muted mt-0.5">Personal Recipe Vault</p>
          </div>

          <div className="text-center lg:text-left mb-7">
            <h2 className="font-heading text-[1.5rem] sm:text-[1.75rem] font-bold tracking-[-0.025em] leading-[1.2] text-ink text-balance mb-2.5">
              Turn cooking videos into clean, scalable recipes.
            </h2>
            <p className="text-sm text-muted leading-relaxed text-balance max-w-[36ch] mx-auto lg:mx-0">
              Saved in your own Google&nbsp;Drive, ready to scale and cook.
            </p>
          </div>

          {authError && (
            <div className="mb-5 p-3 rounded-xl hairline-border surface-subtle text-xs text-center lg:text-left text-balance leading-relaxed text-red-600 dark:text-red-400">
              {getAuthErrorMessage(authError, allowDemo)}
            </div>
          )}

          <div className="space-y-2.5">
            {oauthConfigured ? (
              <a
                href="/api/auth/google"
                className="w-full h-11 px-4 rounded-xl btn-primary font-medium text-sm flex items-center justify-center gap-2.5 transition-opacity hover:opacity-90"
              >
                <GoogleDriveIcon className="w-[18px] h-[18px] shrink-0" />
                Connect Google Drive
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="w-full h-11 px-4 rounded-xl btn-secondary font-medium text-sm flex items-center justify-center gap-2.5 opacity-50 cursor-not-allowed"
              >
                <GoogleDriveIcon className="w-[18px] h-[18px] shrink-0" />
                Google Drive unavailable
              </button>
            )}

            {allowDemo && (
              <button
                type="button"
                onClick={onStartDemo}
                className="w-full h-11 px-4 rounded-xl btn-secondary font-medium text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Play className="w-4 h-4 shrink-0" />
                Try Demo
              </button>
            )}
          </div>

          <div className="mt-7 pt-5 border-t border-[var(--border-hairline)] flex items-start gap-2.5 text-xs text-muted leading-relaxed">
            <FolderLock className="w-4 h-4 shrink-0 mt-0.5 text-muted/80" />
            <p className="text-pretty">
              ClipChef only accesses its own folder in your Google Drive.
            </p>
          </div>
        </div>

        {/* Interactive Culinary Preview (Mobile & Desktop) */}
        <div className="lg:col-span-6 hairline-border rounded-2xl surface-card p-5 sm:p-6 space-y-4 sm:space-y-5 shadow-sm dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border status-to_try mb-2">
                To Try
              </span>
              <h3 className="font-heading text-xl font-bold text-ink leading-snug">
                Crispy Chili Oil Ramen
              </h3>
              <p className="text-xs text-muted mt-0.5 tabular-nums">
                15 min • Try scaling or tap the timer
              </p>
            </div>

            <div className="inline-flex items-center hairline-border rounded-lg surface-subtle p-0.5 shrink-0">
              <button
                type="button"
                aria-label="Decrease preview servings"
                onClick={() => setPreviewServings((s) => Math.max(1, s - 1))}
                className="w-8 h-8 flex items-center justify-center rounded-md text-ink hover:bg-[var(--bg-surface)]"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 text-xs font-semibold text-ink tabular-nums whitespace-nowrap">
                {previewServings} {previewServings === 1 ? 'serving' : 'servings'}
              </span>
              <button
                type="button"
                aria-label="Increase preview servings"
                onClick={() => setPreviewServings((s) => Math.min(8, s + 1))}
                className="w-8 h-8 flex items-center justify-center rounded-md text-ink hover:bg-[var(--bg-surface)]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl surface-subtle hairline-border space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Ingredients
            </p>
            <ul className="space-y-1.5 text-sm text-ink tabular-nums">
              <li key={`soy-${previewServings}`} className="flex items-center gap-2 rounded px-1 -mx-1 animate-scale-flash">
                <span className="w-4 h-4 rounded-[4px] btn-primary inline-flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3 stroke-[2.5]" />
                </span>
                <span>{soyIngredient}</span>
              </li>
              <li key={`oil-${previewServings}`} className="flex items-center gap-2 rounded px-1 -mx-1 animate-scale-flash">
                <span className="w-4 h-4 rounded-[4px] surface-card border-[1.5px] border-[var(--border-control)] shrink-0" />
                <span>{oilIngredient}</span>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Step 1
            </p>
            <p className="text-sm leading-relaxed text-ink">
              Boil noodles for{' '}
              <button
                type="button"
                onClick={() =>
                  setPreviewTimerLeft((prev) => (prev && prev > 0 ? null : 180))
                }
                className="inline-flex items-center gap-1 px-2.5 py-0.5 mx-0.5 rounded-full text-xs font-semibold timer-pill tabular-nums"
              >
                <Timer className="w-3.5 h-3.5" />
                {previewTimerLeft !== null && previewTimerLeft > 0
                  ? formatMiniTimer(previewTimerLeft)
                  : previewTimerLeft === 0
                    ? 'Done!'
                    : '3 min'}
              </button>{' '}
              then toss with{' '}
              <span
                key={`step-soy-${previewServings}`}
                className={`inline-block px-1.5 py-0.5 rounded text-xs font-medium tabular-nums ${previewServings !== 2
                    ? 'qty-scaled animate-scale-flash'
                    : 'surface-subtle hairline-border text-ink'
                  }`}
              >
                {soyAmountOnly}
              </span>{' '}
              soy sauce.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}