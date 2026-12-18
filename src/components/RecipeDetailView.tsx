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
  RefreshCw,
  RotateCcw,
  Save,
  Star,
  Timer
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { bakeScaledRecipe, parseStepSegments, scaleIngredientLine } from '../domain/scaler.ts';
import { deriveTimerName } from '../domain/timers.ts';
import type { DraftReviewMeta, Recipe, RecipeStatus, VaultRecipeRecord } from '../domain/types.ts';
import { isSafeHttpUrl } from '../domain/url.ts';
import { MAX_VIDEO_UPLOAD_BYTES } from '../domain/videoImport.ts';
import { PLATFORM_LABELS, PlatformIcon, STATUS_STYLES } from './PlatformIcon.tsx';

interface RecipeDetailViewProps {
  record: VaultRecipeRecord;
  isOffline: boolean;
  reviewMeta?: DraftReviewMeta;
  reanalyzing?: boolean;
  apifyConfigured?: boolean;
  checkedItems?: Record<string, boolean>;
  onCheckedItemsChange?: (next: Record<string, boolean>) => void;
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
  checkedItems: controlledCheckedItems,
  onCheckedItemsChange,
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
  const [localCheckedItems, setLocalCheckedItems] = useState<Record<string, boolean>>({});
  const checkedItems = controlledCheckedItems ?? localCheckedItems;
  const setCheckedItems = onCheckedItemsChange ?? setLocalCheckedItems;
  const [confirmDiscardNotes, setConfirmDiscardNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(recipe.personalNotes);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingScale, setSavingScale] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const reanalyzeFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!controlledCheckedItems) {
      setLocalCheckedItems({});
    }
  }, [record.id, controlledCheckedItems]);

  useEffect(() => {
    setTargetServings(recipe.servings);
  }, [record.id, recipe.servings]);

  useEffect(() => {
    setNotesDraft(recipe.personalNotes);
  }, [record.id, recipe.personalNotes]);

  const isScaled = targetServings !== recipe.servings;
  const totalMin = recipe.prep_time_min + recipe.cook_time_min;

  const showNotice = (msg: string, isError = false) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(msg);
    if (!isError) {
      noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
    }
  };

  const handleToggleItem = (key: string) => {
    setCheckedItems({ ...checkedItems, [key]: !checkedItems[key] });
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
        showNotice('Recipe updated. Personal notes kept.');
      } catch (err) {
        showNotice((err as Error).message || 'Re-analysis failed.', true);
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
      showNotice('Video file exceeds the 30 MB upload limit.', true);
      return;
    }
    try {
      await onReanalyzeFile(record, file);
      showNotice('Recipe updated from video. Personal notes kept.');
    } catch (err) {
      showNotice((err as Error).message || 'Re-analysis failed.', true);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (notesDirty && !confirmDiscardNotes) {
              setConfirmDiscardNotes(true);
              window.setTimeout(() => setConfirmDiscardNotes(false), 4000);
              return;
            }
            onBack();
          }}
          className={`inline-flex items-center gap-1.5 text-sm font-medium transition-colors shrink-0 whitespace-nowrap ${
            confirmDiscardNotes
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-muted hover:text-ink'
          }`}
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          {confirmDiscardNotes ? (
            <span>Discard unsaved notes?</span>
          ) : (
            <>
              <span className="sm:hidden">Back</span>
              <span className="hidden sm:inline">Back to Library</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onStartCookMode(targetServings, checkedItems)}
            className="hidden sm:inline-flex h-10 px-3.5 rounded-lg btn-primary text-xs font-medium items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Flame className="w-3.5 h-3.5 shrink-0" />
            <span>Start Cook Mode</span>
          </button>
          <button
            type="button"
            onClick={onEdit}
            disabled={mutationsDisabled}
            className="h-10 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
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
            aria-label={reanalyzing ? 'Re-importing recipe' : 'Re-import recipe'}
            title={
              recipe.source_platform === 'paste'
                ? 'Re-import is available for video recipes'
                : 'Re-import from video (keeps personal notes)'
            }
            className="h-10 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap disabled:opacity-50"
          >
            {reanalyzing ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {reanalyzing ? 'Re-importing...' : 'Re-import'}
            </span>
          </button>
        </div>
      </div>

      {/* Toast / Notice */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="hairline-border rounded-xl surface-card px-4 py-2.5 text-xs font-medium text-ink flex items-center justify-between gap-2 animate-stage-fade"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="w-7 h-7 flex items-center justify-center rounded-md text-muted hover:text-ink shrink-0"
          >
            ×
          </button>
        </div>
      )}

      {/* Draft Review Banner */}
      {recipe.status === 'draft' && (
        <div className="border rounded-2xl status-draft p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-ink">Draft Recipe</p>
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
                Check the ingredients and steps, or mark it ready to try.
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
                    Re-import from video
                  </button>
                )}
              <button
                type="button"
                disabled={mutationsDisabled}
                onClick={() => handleStatusChange('to_try')}
                className="h-9 px-3.5 rounded-lg btn-primary text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                Mark as To Try
              </button>
            </div>
          </div>

          {reviewMeta && reviewMeta.warnings.length > 0 && (
            <div className="pt-2.5 border-t border-amber-200/70 dark:border-amber-800/40 space-y-1">
              <p className="text-[11px] font-semibold text-ink">Things to check:</p>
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
      <header className="hairline-border rounded-2xl surface-card p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <h1 className="font-heading text-[28px] sm:text-[36px] leading-[34px] sm:leading-[44px] font-bold tracking-[-0.02em] text-ink">
              {recipe.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <PlatformIcon platform={recipe.source_platform} />
                <span>{PLATFORM_LABELS[recipe.source_platform]}</span>
              </span>
              {recipe.source_url && isSafeHttpUrl(recipe.source_url) && (
                <a
                  href={recipe.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-ink underline underline-offset-2"
                >
                  {recipe.source_platform === 'paste' ? 'Source link' : 'Source video'}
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
            aria-pressed={recipe.favorite}
            className={`w-11 h-11 flex items-center justify-center rounded-full border border-[var(--border-control)] surface-card hover-pill-glow text-muted shrink-0 disabled:opacity-50 ${
              recipe.favorite ? 'card-favorite' : ''
            }`}
          >
            <Star
              key={String(recipe.favorite)}
              className={`w-5 h-5 ${
                recipe.favorite ? 'fill-amber-400 text-amber-500 animate-pop-subtle' : ''
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-center gap-1.5">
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
            {(['draft', 'to_try', 'cooked'] as RecipeStatus[]).map((st) => {
              const active = recipe.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  disabled={mutationsDisabled}
                  onClick={() => {
                    if (!active) handleStatusChange(st);
                  }}
                  className={`min-h-[36px] px-3 rounded-full text-xs font-medium border transition-all ${
                    active
                      ? STATUS_STYLES[st]
                      : 'surface-subtle border-[var(--border-hairline)] text-muted hover-pill-glow disabled:opacity-50'
                  }`}
                >
                  {st === 'draft' ? 'Draft' : st === 'to_try' ? 'To Try' : 'Cooked'}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main 2-Column Content (Desktop) / Stacked (Mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-20 sm:pb-0">
        {/* Ingredients Column */}
        <section className="lg:col-span-5 hairline-border rounded-2xl surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-ink">
                  Ingredients
                </h2>
                {Object.values(checkedItems).some(Boolean) && (
                  <button
                    type="button"
                    onClick={() => setCheckedItems({})}
                    className="text-xs font-medium text-muted hover:text-ink underline underline-offset-2"
                  >
                    Uncheck all
                  </button>
                )}
              </div>
              <p className="text-xs text-muted tabular-nums">
                Base Servings: {recipe.servings}
                {isScaled && ' • Scaled View'}
              </p>
            </div>

            {/* Servings Stepper */}
            <div className="inline-flex items-center hairline-border rounded-xl surface-subtle p-0.5 shrink-0">
              <button
                type="button"
                aria-label="Decrease servings"
                onClick={() => setTargetServings((s) => Math.max(1, s - 1))}
                className="w-10 h-10 flex items-center justify-center rounded-lg text-ink hover:bg-[var(--bg-surface)] transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 text-sm font-semibold text-ink tabular-nums whitespace-nowrap shrink-0 text-center">
                {targetServings} {targetServings === 1 ? 'serving' : 'servings'}
              </span>
              <button
                type="button"
                aria-label="Increase servings"
                onClick={() => setTargetServings((s) => s + 1)}
                className="w-10 h-10 flex items-center justify-center rounded-lg text-ink hover:bg-[var(--bg-surface)] transition-colors"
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
                {savingScale ? 'Saving...' : 'Save as Base Servings'}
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
                            className="peer sr-only"
                          />
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-[4px] shrink-0 flex items-center justify-center transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-primary)] ${
                              checked
                                ? 'btn-primary'
                                : 'surface-card border-[1.5px] border-[var(--border-control)]'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[2.5] animate-check-draw" />}
                          </span>
                          <span
                            key={`${key}-${targetServings}`}
                            className={`text-[15px] leading-[22px] rounded px-1 -mx-1 tabular-nums transition-opacity duration-200 ${
                              checked ? 'line-through text-muted opacity-60' : 'text-ink'
                            } ${isScaled && !checked ? 'animate-scale-flash' : ''}`}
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
          <section className="hairline-border rounded-2xl surface-card p-5 space-y-4">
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
                        const nextSeg = segments[sIdx + 1];
                        const nextText = nextSeg?.type === 'text' ? nextSeg.text : '';
                        const tightRight = /^[.,;:!?]/.test(nextText);
                        if (seg.type === 'quantity') {
                          return (
                            <span
                              key={`${sIdx}-${targetServings}`}
                              className={`inline-block px-1.5 py-0.5 ml-0.5 ${tightRight ? 'mr-0' : 'mr-0.5'} rounded text-[14px] font-medium tabular-nums ${
                                seg.isScaled
                                  ? 'qty-scaled animate-scale-flash'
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
                              className={`inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2.5 py-0.5 ml-0.5 ${tightRight ? 'mr-0' : 'mr-0.5'} rounded-full text-[13px] font-medium timer-pill tabular-nums`}
                            >
                              <Timer className="w-3.5 h-3.5" />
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
          <section className="hairline-border rounded-2xl surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-ink">
                  Personal Notes
                </h2>
                <p className="text-xs text-muted">
                  Kept separate from serving changes and re-imports.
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
              className="w-full p-3 rounded-lg surface-subtle hairline-border text-sm text-ink placeholder:text-muted focus:border-[var(--accent-primary)] resize-y disabled:opacity-60"
            />
          </section>
        </div>
      </div>

      {/* Sticky Mobile Cook Mode Bar */}
      <div
        className="sm:hidden fixed inset-x-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
        style={{ bottom: 'var(--timer-bar-height, 0px)' }}
      >
        <button
          type="button"
          onClick={() => onStartCookMode(targetServings, checkedItems)}
          className="w-full h-11 rounded-xl btn-primary text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm"
        >
          <Flame className="w-4 h-4" />
          Start Cook Mode
        </button>
      </div>
    </div>
  );
}
