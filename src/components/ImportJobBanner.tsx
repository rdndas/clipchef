import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Settings, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ImportJob } from '../domain/types.ts';

interface ImportJobBannerProps {
  jobs: ImportJob[];
  onOpenRecipe: (recipeId: string) => void;
  onRetryJob: (job: ImportJob) => void;
  onDismissJob: (jobId: string) => void;
  onUploadFallback: (job: ImportJob) => void;
  onOpenSettings: () => void;
}

const COOKING_STAGES = [
  'Prepping the ingredients...',
  'Heating up the pan...',
  'Sautéing the details...',
  'Simmering the steps...',
  'Checking the seasoning...',
  'Plating your recipe...'
];

export function ImportJobBanner({
  jobs,
  onOpenRecipe,
  onRetryJob,
  onDismissJob,
  onUploadFallback,
  onOpenSettings
}: ImportJobBannerProps) {
  const [stageIdx, setStageIdx] = useState(0);
  const hasRunning = jobs.some((j) => j.status === 'running');

  useEffect(() => {
    if (!hasRunning) return;
    setStageIdx(0);
    const timer = window.setInterval(() => {
      setStageIdx((prev) => (prev + 1) % COOKING_STAGES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [hasRunning]);

  if (jobs.length === 0) return null;

  return (
    <div className="space-y-2.5 flex flex-col items-center" aria-live="polite">
      {jobs.map((job) => {
        if (job.status === 'running') {
          return (
            <div
              key={job.id}
              className="relative inline-flex items-center p-[1.5px] rounded-full max-w-full"
            >
              <span
                aria-hidden="true"
                className="sync-google-ring pointer-events-none absolute -inset-[2px] rounded-full overflow-hidden blur-[6px] opacity-85"
              />
              <span
                aria-hidden="true"
                className="sync-google-ring pointer-events-none absolute inset-0 rounded-full overflow-hidden"
              />
              <div className="relative z-10 inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-full surface-subtle border border-transparent max-w-full">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-ink shrink-0" />
                <span className="text-xs font-medium text-ink truncate">
                  {COOKING_STAGES[stageIdx]}
                </span>
              </div>
            </div>
          );
        }

        if (job.status === 'completed') {
          return (
            <div
              key={job.id}
              className="w-full max-w-md hairline-border sync-pill-success rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-shadow duration-300"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink truncate">
                    Plated: {job.recipeTitle || 'New Recipe'}
                  </p>
                  <p className="text-[11px] text-muted">Saved to Drafts</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {job.recipeId && (
                  <button
                    type="button"
                    onClick={() => onOpenRecipe(job.recipeId as string)}
                    className="h-7 px-2.5 rounded-lg btn-primary text-xs font-medium"
                  >
                    Open Draft
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDismissJob(job.id)}
                  aria-label="Dismiss import notification"
                  className="p-1 rounded-lg text-muted hover:text-ink"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        }

        const needsUploadFallback =
          job.errorCode === 'INSTAGRAM_UPLOAD_REQUIRED' || job.errorCode === 'VIDEO_UNAVAILABLE';
        const needsKey =
          job.errorCode === 'GEMINI_QUOTA' || job.errorCode === 'GEMINI_NOT_CONFIGURED';
        const canRetry = job.errorCode !== 'NOT_A_RECIPE' && job.errorCode !== 'INSTAGRAM_UPLOAD_REQUIRED';

        return (
          <div
            key={job.id}
            className="w-full max-w-md hairline-border glow-error rounded-xl bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-800/60 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-shadow duration-300"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">Couldn&apos;t finish this dish</p>
                <p className="text-[11px] text-muted leading-relaxed">
                  {job.error || 'Import failed.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {needsUploadFallback && (
                <button
                  type="button"
                  onClick={() => onUploadFallback(job)}
                  className="h-7 px-2.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" />
                  Upload Video
                </button>
              )}
              {needsKey && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="h-7 px-2.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1"
                >
                  <Settings className="w-3 h-3" />
                  Settings
                </button>
              )}
              {canRetry && (
                <button
                  type="button"
                  onClick={() => onRetryJob(job)}
                  className="h-7 px-2.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismissJob(job.id)}
                aria-label="Dismiss error"
                className="p-1 rounded-lg text-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
