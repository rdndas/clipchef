import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Minus,
  Plus,
  Smartphone,
  Timer,
  X
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { parseStepSegments, scaleIngredientLine } from '../domain/scaler.ts';
import { deriveTimerName } from '../domain/timers.ts';
import type { VaultRecipeRecord } from '../domain/types.ts';
import { CustomTimerForm } from './CustomTimerForm.tsx';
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
  const [stepDir, setStepDir] = useState<'next' | 'prev' | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);
  const [addingTimer, setAddingTimer] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);

  const wakeLock = useWakeLock(wakeLockEnabled);
  const totalSteps = steps.length;
  const currentStep = steps[stepIndex] ?? '';
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const mutationsDisabled = isOffline && record.source === 'drive';

  const uncheckedCount = recipe.ingredientGroups.reduce((sum, group, gIdx) => {
    return (
      sum +
      group.items.filter((_, iIdx) => !checkedItems[`${gIdx}-${iIdx}`]).length
    );
  }, 0);

  useEffect(() => {
    if (!drawerOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const drawerEl = drawerRef.current;
    const timer = window.setTimeout(() => {
      const firstFocusable = drawerEl?.querySelector<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    }, 0);

    const onDrawerKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && drawerEl) {
        const focusables = Array.from(
          drawerEl.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener('keydown', onDrawerKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onDrawerKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [drawerOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else onExit();
      } else if (e.key === 'ArrowRight') {
        setStepDir('next');
        setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepDir('prev');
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
      if (dx < 0 && !isLast) {
        setStepDir('next');
        setStepIndex((i) => i + 1);
      } else if (dx > 0 && !isFirst) {
        setStepDir('prev');
        setStepIndex((i) => i - 1);
      }
    }
  };

  const finishTimerRef = useRef<number | null>(null);

  const handleFinish = async () => {
    const willMarkCooked = recipe.status !== 'cooked' && !mutationsDisabled;
    if (willMarkCooked) {
      setFinishing(true);
      try {
        await onFinishAndMarkCooked();
      } finally {
        setFinishing(false);
      }
    }
    setCompletedMessage(willMarkCooked ? 'Marked as cooked' : 'Done cooking');
    finishTimerRef.current = window.setTimeout(() => {
      onExit();
    }, 1300);
  };

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  const segments = parseStepSegments(currentStep, recipe.servings, targetServings);
  const progressPct = Math.round(((stepIndex + 1) / totalSteps) * 100);

  return (
    <div className="fixed inset-0 z-40 surface-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="shrink-0 border-b border-[var(--border-hairline)] pt-[env(safe-area-inset-top)]">
        <div className="max-w-[960px] mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Cook Mode"
            className="h-11 min-w-[44px] px-2.5 sm:px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0"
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

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWakeLockEnabled((v) => !v)}
              aria-label={wakeLockEnabled ? 'Screen awake enabled' : 'Keep screen awake'}
              title={
                wakeLock.active
                  ? 'Screen will stay awake while cooking'
                  : 'Tap to keep screen awake'
              }
              className="h-11 min-w-[44px] px-2.5 sm:px-3 rounded-lg surface-subtle border border-[var(--border-control)] text-xs font-medium inline-flex items-center justify-center gap-1.5 text-ink"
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
              <Smartphone className="w-3.5 h-3.5 text-muted" />
              <span className="hidden sm:inline">Screen Awake</span>
            </button>

            <button
              type="button"
              onClick={() => setAddingTimer((v) => !v)}
              aria-label="Add custom timer"
              className="h-11 min-w-[44px] px-2.5 sm:px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <Timer className="w-3.5 h-3.5 text-muted" />
              <span className="hidden sm:inline">Timer</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Ingredients (${uncheckedCount} left)`}
              className="relative h-11 min-w-[44px] px-2.5 sm:px-3 rounded-lg btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5"
            >
              <ListChecks className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Ingredients</span>
              {uncheckedCount > 0 && (
                <span className="sm:hidden min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] text-white text-[10px] font-semibold inline-flex items-center justify-center tabular-nums">
                  {uncheckedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {addingTimer && (
          <CustomTimerForm
            variant="header"
            className="max-w-[960px] mx-auto px-4 pb-2.5"
            onSubmit={(label, durationSeconds) => {
              onStartTimer(durationSeconds, label, stepIndex + 1);
              setAddingTimer(false);
            }}
            onCancel={() => setAddingTimer(false)}
          />
        )}

        <div className="h-0.5 w-full surface-subtle">
          <div
            className="h-full bg-[var(--accent-primary)] transition-all duration-200"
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
        <div
          key={stepIndex}
          className={`w-full max-w-2xl space-y-6 ${
            stepDir === 'next'
              ? 'animate-step-next'
              : stepDir === 'prev'
                ? 'animate-step-prev'
                : ''
          }`}
        >

          <p className="text-xl sm:text-3xl leading-[1.6] font-normal text-ink">
            {segments.map((seg, sIdx) => {
              const nextSeg = segments[sIdx + 1];
              const nextText = nextSeg?.type === 'text' ? nextSeg.text : '';
              const tightRight = /^[.,;:!?]/.test(nextText);
              if (seg.type === 'quantity') {
                return (
                  <span
                    key={sIdx}
                    className={`inline-block px-2 py-0.5 ml-1 ${tightRight ? 'mr-0' : 'mr-1'} rounded-md text-[0.85em] font-semibold tabular-nums ${
                      seg.isScaled
                        ? 'qty-scaled'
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
                    className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-1 ml-1 ${tightRight ? 'mr-0' : 'mr-1'} rounded-full text-[0.78em] font-semibold timer-pill active:scale-95 tabular-nums align-middle`}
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

      {completedMessage && (
        <div
          role="status"
          aria-live="polite"
          onClick={() => {
            if (finishTimerRef.current !== null) {
              window.clearTimeout(finishTimerRef.current);
            }
            onExit();
          }}
          className="fixed inset-0 z-50 bg-[var(--bg-canvas)]/95 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-6 text-center cursor-pointer animate-cook-complete"
        >
          <span className="w-14 h-14 rounded-full status-cooked border flex items-center justify-center">
            <Check className="w-7 h-7 stroke-[2.5] animate-check-draw" />
          </span>
          <p className="font-heading text-2xl font-bold text-ink">
            {completedMessage}
          </p>
        </div>
      )}

      {/* Bottom Controls */}
      <footer
        className={`shrink-0 border-t border-[var(--border-hairline)] surface-canvas ${
          hasActiveTimers ? '' : 'pb-2'
        }`}
        style={
          hasActiveTimers ? { paddingBottom: 'var(--timer-bar-height, 6rem)' } : undefined
        }
      >
        <div className="max-w-[960px] mx-auto px-4 py-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="justify-self-start">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => {
                setStepDir('prev');
                setStepIndex((i) => Math.max(0, i - 1));
              }}
              className="h-11 px-3 sm:px-4 rounded-xl btn-secondary text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
          </div>

          <div className="flex items-center justify-center gap-0.5 max-w-[160px] sm:max-w-none overflow-x-auto">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => {
                  setStepDir(idx > stepIndex ? 'next' : 'prev');
                  setStepIndex(idx);
                }}
                className="min-h-[32px] px-1 py-2 flex items-center justify-center shrink-0"
              >
                <span
                  className={`block h-2 rounded-full transition-all ${
                    idx === stepIndex
                      ? 'w-6 bg-[var(--accent-primary)]'
                      : 'w-2 bg-[var(--border-control)] hover:bg-[var(--ink-muted)]'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="justify-self-end">
            {isLast ? (
              <button
                type="button"
                disabled={finishing}
                onClick={handleFinish}
                className="h-11 px-3.5 sm:px-5 rounded-xl btn-primary text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Check className="w-4 h-4 shrink-0" />
                {recipe.status !== 'cooked' && !mutationsDisabled
                  ? finishing
                    ? 'Saving...'
                    : 'Mark Cooked'
                  : 'Done Cooking'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStepDir('next');
                  setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
                }}
                className="h-11 px-4 sm:px-5 rounded-xl btn-primary text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Collapsible Ingredients Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-x-0 top-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end animate-fade-in"
          style={{ bottom: hasActiveTimers ? 'var(--timer-bar-height, 0px)' : '0px' }}
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Ingredients"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm h-full surface-card sm:border-l border-[var(--border-hairline)] flex flex-col animate-drawer-in"
          >
            <div className="p-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-base font-semibold text-ink">Ingredients</h2>
                <p className="text-[11px] text-muted tabular-nums">
                  {targetServings} {targetServings === 1 ? 'serving' : 'servings'}
                  {targetServings !== recipe.servings && ` (Base: ${recipe.servings})`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center hairline-border rounded-lg surface-subtle p-0.5">
                  <button
                    type="button"
                    aria-label="Decrease servings"
                    onClick={() => onTargetServingsChange(Math.max(1, targetServings - 1))}
                    className="w-11 h-11 flex items-center justify-center rounded text-ink hover:bg-[var(--bg-surface)]"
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
                    className="w-11 h-11 flex items-center justify-center rounded text-ink hover:bg-[var(--bg-surface)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close ingredients"
                  className="w-11 h-11 flex items-center justify-center rounded-lg text-muted hover:text-ink"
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
                              className="peer sr-only"
                            />
                            <span
                              className={`mt-0.5 w-5 h-5 rounded-[4px] shrink-0 flex items-center justify-center peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-primary)] ${
                                checked
                                  ? 'btn-primary'
                                  : 'surface-card border-[1.5px] border-[var(--border-control)]'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5 stroke-[2.5] animate-check-draw" />}
                            </span>
                            <span
                              className={`text-sm tabular-nums transition-opacity duration-200 ${
                                checked ? 'line-through text-muted opacity-60' : 'text-ink'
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
