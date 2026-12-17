import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Minus,
  Plus,
  Sun,
  Timer,
  X
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { parseStepSegments, scaleIngredientLine } from '../domain/scaler.ts';
import { deriveTimerName } from '../domain/timers.ts';
import type { VaultRecipeRecord } from '../domain/types.ts';
import { useWakeLock } from '../domain/wakeLock.ts';

interface CookModeViewProps {
  record: VaultRecipeRecord;
  targetServings: number;
  checkedItems: Record<string, boolean>;
  isOffline: boolean;
  hasActiveTimers: boolean;
  onTargetServingsChange: (servings: number) => void;
  onToggleIngredient: (key: string) => void;
  onStartTimer: (durationSeconds: number, name: string, stepNumber: number) => void;
  onFinishAndMarkCooked: () => Promise<void>;
  onExit: () => void;
}

export function CookModeView({
  record,
  targetServings,
  checkedItems,
  isOffline,
  hasActiveTimers,
  onTargetServingsChange,
  onToggleIngredient,
  onStartTimer,
  onFinishAndMarkCooked,
  onExit
}: CookModeViewProps) {
  const { recipe } = record;
  const steps = recipe.steps.length > 0 ? recipe.steps : ['No steps listed for this recipe yet.'];
  const [stepIndex, setStepIndex] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [addingTimer, setAddingTimer] = useState(false);
  const [customTimerName, setCustomTimerName] = useState('');
  const [customTimerMins, setCustomTimerMins] = useState('5');
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const wakeLock = useWakeLock(wakeLockEnabled);
  const totalSteps = steps.length;
  const currentStep = steps[stepIndex] ?? '';
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const mutationsDisabled = isOffline && record.source === 'drive';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else onExit();
      } else if (e.key === 'ArrowRight') {
        setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, onExit, totalSteps]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchStartY.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
    const dx = endX - touchStartX.current;
    const dy = endY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0 && !isLast) setStepIndex((i) => i + 1);
      else if (dx > 0 && !isFirst) setStepIndex((i) => i - 1);
    }
  };

  const handleFinish = async () => {
    if (recipe.status !== 'cooked' && !mutationsDisabled) {
      setFinishing(true);
      try {
        await onFinishAndMarkCooked();
      } finally {
        setFinishing(false);
      }
    }
    onExit();
  };

  const handleCreateCustomTimer = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(customTimerMins);
    if (!Number.isFinite(mins) || mins <= 0) return;
    const label = customTimerName.trim() || `Timer (${mins}m)`;
    onStartTimer(Math.round(mins * 60), label, stepIndex + 1);
    setCustomTimerName('');
    setCustomTimerMins('5');
    setAddingTimer(false);
  };

  const segments = parseStepSegments(currentStep, recipe.servings, targetServings);
  const progressPct = Math.round(((stepIndex + 1) / totalSteps) * 100);

  return (
    <div className="fixed inset-0 z-40 surface-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="shrink-0 border-b border-[var(--border-hairline)]">
        <div className="max-w-[960px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Cook Mode"
            className="h-9 px-2.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </button>

          <div className="min-w-0 text-center flex-1">
            <p className="font-heading text-sm font-semibold text-ink truncate">{recipe.title}</p>
            <p className="text-[11px] text-muted tabular-nums whitespace-nowrap">
              Step {stepIndex + 1} of {totalSteps}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWakeLockEnabled((v) => !v)}
              title={
                wakeLock.active
                  ? 'Screen will stay awake while cooking'
                  : 'Tap to keep screen awake'
              }
              className="h-9 px-2.5 rounded-lg surface-subtle hairline-border text-xs font-medium inline-flex items-center gap-1.5 text-ink"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  wakeLockEnabled && wakeLock.active
                    ? 'bg-emerald-500'
                    : wakeLockEnabled
                      ? 'bg-amber-500'
                      : 'bg-zinc-400'
                }`}
              />
              <Sun className="w-3.5 h-3.5 text-muted" />
              <span className="hidden sm:inline">Screen Awake</span>
            </button>

            <button
              type="button"
              onClick={() => setAddingTimer((v) => !v)}
              aria-label="Add custom timer"
              className="h-9 px-2.5 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <Timer className="w-3.5 h-3.5 text-muted" />
              <span className="hidden sm:inline">Timer</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="h-9 px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Ingredients</span>
            </button>
          </div>
        </div>

        {addingTimer && (
          <form
            onSubmit={handleCreateCustomTimer}
            className="max-w-[960px] mx-auto px-4 pb-2.5 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={customTimerName}
              onChange={(e) => setCustomTimerName(e.target.value)}
              placeholder="Timer name (e.g. Boil pasta)"
              autoFocus
              className="w-full sm:w-auto sm:flex-1 sm:min-w-[150px] h-9 px-3 rounded-lg surface-subtle hairline-border text-xs text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)]"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0.5}
                max={720}
                step="any"
                value={customTimerMins}
                onChange={(e) => setCustomTimerMins(e.target.value)}
                aria-label="Minutes"
                className="w-16 h-9 px-2 rounded-lg surface-subtle hairline-border text-xs text-ink tabular-nums focus:outline-none focus:border-[var(--ink-primary)]"
              />
              <span className="text-xs text-muted">min</span>
            </div>
            <button type="submit" className="h-9 px-3.5 rounded-lg btn-primary text-xs font-medium">
              Start
            </button>
            <button
              type="button"
              onClick={() => setAddingTimer(false)}
              aria-label="Cancel custom timer"
              className="h-9 px-2.5 rounded-lg btn-secondary text-xs text-muted hover:text-ink"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        <div className="h-0.5 w-full surface-subtle">
          <div
            className="h-full bg-[var(--ink-primary)] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Step Card */}
      <main
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 overflow-y-auto flex items-center justify-center p-5 sm:p-10"
      >
        <div className="w-full max-w-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full surface-subtle hairline-border text-xs font-semibold text-muted tabular-nums">
            Step {stepIndex + 1} of {totalSteps}
          </div>

          <p className="text-xl sm:text-3xl leading-[1.6] font-normal text-ink">
            {segments.map((seg, sIdx) => {
              if (seg.type === 'quantity') {
                return (
                  <span
                    key={sIdx}
                    className={`inline-block px-2 py-0.5 mx-1 rounded-md text-[0.85em] font-semibold tabular-nums ${
                      seg.isScaled
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60'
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
                        deriveTimerName(currentStep, stepIndex + 1, seg.label),
                        stepIndex + 1
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1 mx-1 rounded-full text-[0.78em] font-semibold btn-primary hover:opacity-90 active:scale-95 transition-transform tabular-nums align-middle"
                  >
                    <Timer className="w-4 h-4" />
                    Start {seg.label}
                  </button>
                );
              }
              return <span key={sIdx}>{seg.text}</span>;
            })}
          </p>
        </div>
      </main>

      {/* Bottom Controls */}
      <footer
        className={`shrink-0 border-t border-[var(--border-hairline)] surface-canvas ${
          hasActiveTimers ? 'pb-24' : 'pb-2'
        }`}
      >
        <div className="max-w-[960px] mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="h-11 px-4 rounded-xl btn-secondary text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            Previous
          </button>

          <div className="hidden sm:flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setStepIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-6 bg-[var(--ink-primary)]'
                    : 'w-2 bg-[var(--border-hairline)] hover:bg-[var(--ink-muted)]'
                }`}
              />
            ))}
          </div>

          {isLast ? (
            <button
              type="button"
              disabled={finishing}
              onClick={handleFinish}
              className="h-11 px-5 rounded-xl btn-primary text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {recipe.status !== 'cooked' && !mutationsDisabled
                ? finishing
                  ? 'Saving...'
                  : 'Finish & Mark as Cooked'
                : 'Done Cooking'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(totalSteps - 1, i + 1))}
              className="h-11 px-5 rounded-xl btn-primary text-sm font-semibold inline-flex items-center gap-1.5"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </footer>

      {/* Collapsible Ingredients Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Ingredients"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm h-full surface-canvas border-l border-[var(--border-hairline)] flex flex-col"
          >
            <div className="p-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-semibold text-ink">Ingredients</h2>
                <p className="text-[11px] text-muted tabular-nums">
                  {targetServings} {targetServings === 1 ? 'serving' : 'servings'}
                  {targetServings !== recipe.servings && ` (Base ${recipe.servings})`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center hairline-border rounded-lg surface-subtle p-0.5">
                  <button
                    type="button"
                    aria-label="Decrease servings"
                    onClick={() => onTargetServingsChange(Math.max(1, targetServings - 1))}
                    className="w-7 h-7 flex items-center justify-center rounded text-ink hover:bg-[var(--bg-canvas)]"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 text-xs font-semibold text-ink tabular-nums">
                    {targetServings}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase servings"
                    onClick={() => onTargetServingsChange(targetServings + 1)}
                    className="w-7 h-7 flex items-center justify-center rounded text-ink hover:bg-[var(--bg-canvas)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close ingredients"
                  className="p-1.5 rounded-lg text-muted hover:text-ink"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {recipe.ingredientGroups.map((group, gIdx) => (
                <div key={`${group.name}-${gIdx}`} className="space-y-1.5">
                  {group.name && (
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {group.name}
                    </h3>
                  )}
                  <ul className="divide-y divide-[var(--border-hairline)]">
                    {group.items.map((item, iIdx) => {
                      const key = `${gIdx}-${iIdx}`;
                      const checked = Boolean(checkedItems[key]);
                      const scaled = scaleIngredientLine(item, recipe.servings, targetServings);
                      return (
                        <li key={key} className="py-2">
                          <label className="flex items-start gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleIngredient(key)}
                              className="sr-only"
                            />
                            <span
                              className={`mt-0.5 w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center ${
                                checked
                                  ? 'btn-primary'
                                  : 'surface-canvas border-[1.5px] border-[var(--border-hairline)]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                            </span>
                            <span
                              className={`text-sm tabular-nums ${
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
          </aside>
        </div>
      )}
    </div>
  );
}
