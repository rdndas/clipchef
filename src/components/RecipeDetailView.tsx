import {
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Star,
  Timer
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { bakeScaledRecipe, parseStepSegments, scaleIngredientLine } from '../domain/scaler.ts';
import { deriveTimerName } from '../domain/timers.ts';
import type { DraftReviewMeta, Recipe, RecipeStatus, VaultRecipeRecord } from '../domain/types.ts';
import { MAX_VIDEO_UPLOAD_BYTES } from '../domain/videoImport.ts';
import { PlatformIcon, StatusPill } from './PlatformIcon.tsx';

interface RecipeDetailViewProps {
  record: VaultRecipeRecord;
  isOffline: boolean;
  reviewMeta?: DraftReviewMeta;
  reanalyzing?: boolean;
  apifyConfigured?: boolean;
  onBack: () => void;
  onEdit: () => void;
  onSaveRecipe: (updated: Recipe) => Promise<void>;
  onToggleFavorite?: () => void;
  onChangeStatus?: (status: RecipeStatus) => void;
  onStartCookMode: (targetServings: number, checkedItems: Record<string, boolean>) => void;
  onStartTimer: (durationSeconds: number, name: string, stepNumber: number) => void;
  onReanalyzeUrl?: (record: VaultRecipeRecord, opts?: { forceVideo?: boolean }) => Promise<void>;
  onReanalyzeFile?: (record: VaultRecipeRecord, file: File) => Promise<void>;
}

export function RecipeDetailView({
  record,
  isOffline,
  reviewMeta,
  reanalyzing = false,
  apifyConfigured = false,
  onBack,
  onEdit,
  onSaveRecipe,
  onToggleFavorite,
  onChangeStatus,
  onStartCookMode,
  onStartTimer,
  onReanalyzeUrl,
  onReanalyzeFile
}: RecipeDetailViewProps) {
  const { recipe } = record;
  const [targetServings, setTargetServings] = useState(recipe.servings);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [notesDraft, setNotesDraft] = useState(recipe.personalNotes);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingScale, setSavingScale] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const reanalyzeFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTargetServings(recipe.servings);
    setNotesDraft(recipe.personalNotes);
    setCheckedItems({});
  }, [record.id, recipe.servings, recipe.personalNotes]);

  const isScaled = targetServings !== recipe.servings;
  const totalMin = recipe.prep_time_min + recipe.cook_time_min;

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const handleToggleItem = (key: string) => {
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleStatusChange = (newStatus: RecipeStatus) => {
    if (isOffline && record.source === 'drive') return;
    if (onChangeStatus) {
      onChangeStatus(newStatus);
      return;
    }
    void onSaveRecipe({ ...recipe, status: newStatus });
  };

  const handleToggleFavorite = () => {
    if (isOffline && record.source === 'drive') return;
    if (onToggleFavorite) {
      onToggleFavorite();
      return;
    }
    void onSaveRecipe({ ...recipe, favorite: !recipe.favorite });
  };

  const handleSaveDefaultServings = async () => {
    if (!isScaled) return;
    setSavingScale(true);
    try {
      const baked = bakeScaledRecipe(recipe, targetServings);
      await onSaveRecipe(baked);
      showNotice(`Saved ${targetServings} servings as Base Servings.`);
    } finally {
      setSavingScale(false);
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await onSaveRecipe({ ...recipe, personalNotes: notesDraft });
      showNotice('Personal Notes saved.');
    } finally {
      setSavingNotes(false);
    }
  };

  const notesDirty = notesDraft !== recipe.personalNotes;
  const mutationsDisabled = isOffline && record.source === 'drive';
  const canReanalyze =
    !isOffline &&
    !mutationsDisabled &&
    (recipe.source_platform === 'youtube'
      ? Boolean(recipe.source_url)
      : recipe.source_platform === 'instagram' || recipe.source_platform === 'upload');

  const handleReanalyzeClick = async () => {
    if (reanalyzing || isOffline) return;
    if (
      ((recipe.source_platform === 'youtube' && recipe.source_url) ||
        (recipe.source_platform === 'instagram' && apifyConfigured && recipe.source_url)) &&
      onReanalyzeUrl
    ) {
      try {
        await onReanalyzeUrl(record, { forceVideo: true });
        showNotice('Re-analyzed with Gemini (Personal Notes preserved).');
      } catch (err) {
        showNotice((err as Error).message || 'Re-analysis failed.');
      }
      return;
    }
    if (
      (recipe.source_platform === 'instagram' || recipe.source_platform === 'upload') &&
      onReanalyzeFile
    ) {
      reanalyzeFileRef.current?.click();
      return;
    }
    showNotice('Re-analyze is available for YouTube links or uploaded video recipes.');
  };

  const handleReanalyzeFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onReanalyzeFile) return;
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
      showNotice('Video file exceeds the 30 MB upload limit for v1.');
      return;
    }
    try {
      await onReanalyzeFile(record, file);
      showNotice('Re-analyzed video with Gemini (Personal Notes preserved).');
    } catch (err) {
      showNotice((err as Error).message || 'Re-analysis failed.');
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition-colors shrink-0 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">Back</span>
          <span className="hidden sm:inline">Back to Library</span>
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onStartCookMode(targetServings, checkedItems)}
            className="h-9 px-3 sm:px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Cook Mode</span>
            <span className="hidden sm:inline">Start Cook Mode</span>
          </button>
          <button
            type="button"
            onClick={onEdit}
            disabled={mutationsDisabled}
            className="h-9 px-2.5 sm:px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            Edit
          </button>
          <input
            ref={reanalyzeFileRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            onChange={handleReanalyzeFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={!canReanalyze || reanalyzing}
            onClick={handleReanalyzeClick}
            title={
              recipe.source_platform === 'paste'
                ? 'Re-analyze is available for video recipes'
                : 'Re-analyze with Gemini (preserves Personal Notes)'
            }
            className="h-9 px-2.5 sm:px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            {reanalyzing ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {reanalyzing ? 'Re-analyzing...' : 'Re-analyze'}
            </span>
          </button>
        </div>
      </div>

      {/* Toast / Notice */}
      {notice && (
        <div className="hairline-border rounded-xl surface-subtle px-4 py-2.5 text-xs font-medium text-ink">
          {notice}
        </div>
      )}

      {/* Draft Review Banner */}
      {recipe.status === 'draft' && (
        <div className="hairline-border rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-ink">Draft Recipe — Ready for review</p>
                {(reviewMeta?.extractionSource === 'youtube_description' ||
                  reviewMeta?.extractionSource === 'instagram_caption') && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium surface-canvas hairline-border text-muted">
                    {reviewMeta.extractionSource === 'youtube_description'
                      ? 'Extracted from YouTube description'
                      : 'Extracted from Instagram caption'}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted">
                Review the ingredients and steps, or mark this Recipe ready to try.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(reviewMeta?.extractionSource === 'youtube_description' ||
                (reviewMeta?.extractionSource === 'instagram_caption' && apifyConfigured)) &&
                recipe.source_url &&
                onReanalyzeUrl && (
                  <button
                    type="button"
                    disabled={isOffline || reanalyzing}
                    onClick={() => onReanalyzeUrl(record, { forceVideo: true })}
                    className="h-9 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Watch video instead
                  </button>
                )}
              <button
                type="button"
                disabled={mutationsDisabled}
                onClick={() => handleStatusChange('to_try')}
                className="h-9 px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                Mark Ready
              </button>
            </div>
          </div>

          {reviewMeta && reviewMeta.warnings.length > 0 && (
            <div className="pt-2.5 border-t border-amber-200/70 dark:border-amber-800/40 space-y-1">
              <p className="text-[11px] font-semibold text-ink">Gemini notes to double-check:</p>
              <ul className="list-disc list-inside space-y-0.5 text-xs text-muted">
                {reviewMeta.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Recipe Header */}
      <header className="hairline-border rounded-2xl surface-canvas p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <h1 className="font-heading text-[28px] sm:text-[36px] leading-[34px] sm:leading-[44px] font-bold tracking-[-0.02em] text-ink">
              {recipe.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <PlatformIcon platform={recipe.source_platform} />
                <span className="capitalize">{recipe.source_platform}</span>
              </span>
              {recipe.source_url && (
                <a
                  href={recipe.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-ink underline underline-offset-2"
                >
                  Source video
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {totalMin > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Prep {recipe.prep_time_min}m • Cook {recipe.cook_time_min}m ({totalMin}m total)
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleFavorite}
            disabled={mutationsDisabled}
            aria-label={recipe.favorite ? 'Remove from favorites' : 'Add to favorites'}
            className={`p-2 rounded-full hairline-border surface-canvas hover-pill-glow text-muted shrink-0 disabled:opacity-50 ${
              recipe.favorite ? 'glow-favorite' : ''
            }`}
          >
            <Star
              className={`w-5 h-5 ${recipe.favorite ? 'fill-amber-400 text-amber-400' : ''}`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={recipe.status} />
            {recipe.tags.map((tag) => (
              <span
                key={tag}
                className="px-2.5 py-0.5 rounded-full text-xs font-medium surface-subtle hairline-border text-muted"
              >
                #{tag}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {(['draft', 'to_try', 'cooked'] as RecipeStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                disabled={mutationsDisabled || recipe.status === st}
                onClick={() => handleStatusChange(st)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-medium transition-all ${
                  recipe.status === st
                    ? 'btn-primary'
                    : 'surface-subtle text-muted hover-pill-glow disabled:opacity-50'
                }`}
              >
                {st === 'draft' ? 'Draft' : st === 'to_try' ? 'To Try' : 'Cooked'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main 2-Column Content (Desktop) / Stacked (Mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Ingredients Column */}
        <section className="lg:col-span-5 hairline-border rounded-2xl surface-canvas p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-ink">
                Ingredients
              </h2>
              <p className="text-xs text-muted tabular-nums">
                Base Servings: {recipe.servings}
                {isScaled && ' • Scaled View'}
              </p>
            </div>

            {/* Servings Stepper */}
            <div className="inline-flex items-center hairline-border rounded-lg surface-subtle p-0.5">
              <button
                type="button"
                aria-label="Decrease servings"
                onClick={() => setTargetServings((s) => Math.max(1, s - 1))}
                className="w-8 h-8 flex items-center justify-center rounded-md text-ink hover:bg-[var(--bg-canvas)] transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-3 text-sm font-semibold text-ink tabular-nums min-w-[4.5rem] text-center">
                {targetServings} {targetServings === 1 ? 'serv' : 'servs'}
              </span>
              <button
                type="button"
                aria-label="Increase servings"
                onClick={() => setTargetServings((s) => s + 1)}
                className="w-8 h-8 flex items-center justify-center rounded-md text-ink hover:bg-[var(--bg-canvas)] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isScaled && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg surface-subtle hairline-border">
              <button
                type="button"
                onClick={() => setTargetServings(recipe.servings)}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                disabled={mutationsDisabled || savingScale}
                onClick={handleSaveDefaultServings}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingScale ? 'Saving...' : 'Save as new default'}
              </button>
            </div>
          )}

          <div className="space-y-5">
            {recipe.ingredientGroups.map((group, gIdx) => (
              <div key={`${group.name}-${gIdx}`} className="space-y-1">
                {group.name && (
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted pt-1 pb-1">
                    {group.name}
                  </h3>
                )}
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {group.items.map((item, iIdx) => {
                    const key = `${gIdx}-${iIdx}`;
                    const checked = Boolean(checkedItems[key]);
                    const scaled = scaleIngredientLine(item, recipe.servings, targetServings);
                    return (
                      <li key={key} className="py-2.5">
                        <label className="flex items-start gap-3 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleItem(key)}
                            className="sr-only"
                          />
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-[4px] shrink-0 flex items-center justify-center transition-colors ${
                              checked
                                ? 'btn-primary'
                                : 'surface-canvas border-[1.5px] border-[var(--border-hairline)]'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </span>
                          <span
                            className={`text-[15px] leading-[22px] tabular-nums transition-colors ${
                              checked ? 'line-through text-muted' : 'text-ink'
                            }`}
                          >
                            {scaled.text}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Steps & Personal Notes Column */}
        <div className="lg:col-span-7 space-y-6">
          <section className="hairline-border rounded-2xl surface-canvas p-5 space-y-4">
            <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-ink">
              Steps
            </h2>

            <ol className="divide-y divide-[var(--border-hairline)]">
              {recipe.steps.map((step, idx) => {
                const segments = parseStepSegments(step, recipe.servings, targetServings);
                return (
                  <li key={idx} className="py-4 first:pt-1 last:pb-1 flex gap-3.5">
                    <span className="w-6 h-6 rounded-full surface-subtle hairline-border text-xs font-semibold text-muted flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {idx + 1}
                    </span>
                    <p className="text-[16px] leading-[26px] text-ink">
                      {segments.map((seg, sIdx) => {
                        if (seg.type === 'quantity') {
                          return (
                            <span
                              key={sIdx}
                              className={`inline-block px-1.5 py-0.5 mx-0.5 rounded text-[14px] font-medium tabular-nums ${
                                seg.isScaled
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                                  : 'surface-subtle hairline-border text-ink'
                              }`}
                            >
                              {seg.scaled}
                            </span>
                          );
                        }
                        if (seg.type === 'timer') {
                          return (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() =>
                                onStartTimer(
                                  seg.durationSeconds,
                                  deriveTimerName(step, idx + 1, seg.label),
                                  idx + 1
                                )
                              }
                              title="Start named timer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-full text-[13px] font-medium surface-subtle hairline-border text-ink hover:bg-[var(--bg-canvas)] transition-colors tabular-nums"
                            >
                              <Timer className="w-3.5 h-3.5 text-muted" />
                              {seg.label}
                            </button>
                          );
                        }
                        return <span key={sIdx}>{seg.text}</span>;
                      })}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Personal Notes */}
          <section className="hairline-border rounded-2xl surface-canvas p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-ink">
                  Personal Notes
                </h2>
                <p className="text-xs text-muted">
                  Preserved independently of serving scaling and AI re-analysis.
                </p>
              </div>
              {notesDirty && (
                <button
                  type="button"
                  disabled={mutationsDisabled || savingNotes}
                  onClick={handleSaveNotes}
                  className="h-8 px-3 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingNotes ? 'Saving...' : 'Save Notes'}
                </button>
              )}
            </div>
            <textarea
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              rows={3}
              disabled={mutationsDisabled}
              placeholder="Add your own tweaks, spice adjustments, or serving ideas..."
              className="w-full p-3 rounded-lg surface-subtle hairline-border text-sm text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)] resize-y disabled:opacity-60"
            />
          </section>
        </div>
      </div>
    </div>
  );
}
