import { Check, Pause, Pencil, Play, Plus, Timer, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCountdown, type KitchenTimer } from '../domain/timers.ts';
import { CustomTimerForm } from './CustomTimerForm.tsx';

interface MultiTimerBarProps {
  timers: KitchenTimer[];
  offsetForMobileNav?: boolean;
  showAddButton?: boolean;
  onTogglePause: (id: string) => void;
  onAddMinute: (id: string) => void;
  onRename: (id: string, newName: string) => void;
  onDismiss: (id: string) => void;
  onCreateCustom: (name: string, durationSeconds: number) => void;
}

export function MultiTimerBar({
  timers,
  offsetForMobileNav = false,
  showAddButton = false,
  onTogglePause,
  onAddMinute,
  onRename,
  onDismiss,
  onCreateCustom
}: MultiTimerBarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  const isVisible = timers.length > 0 || showAddButton;

  useEffect(() => {
    const root = document.documentElement;
    if (!isVisible || !barRef.current) {
      root.style.setProperty('--timer-bar-height', '0px');
      return;
    }
    const el = barRef.current;
    const updateHeight = () => {
      root.style.setProperty('--timer-bar-height', `${el.offsetHeight}px`);
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(el);
      return () => observer.disconnect();
    }
    return undefined;
  }, [isVisible, timers.length, addingCustom]);

  if (!isVisible) {
    return null;
  }

  const startEditing = (timer: KitchenTimer) => {
    setEditingId(timer.id);
    setNameDraft(timer.name);
  };

  const commitEdit = (id: string) => {
    const trimmed = nameDraft.trim();
    if (trimmed) {
      onRename(id, trimmed);
    }
    setEditingId(null);
  };

  const bottomClass = offsetForMobileNav ? 'bottom-16 md:bottom-0' : 'bottom-0';

  return (
    <div
      ref={barRef}
      className={`fixed inset-x-0 ${bottomClass} z-[60] bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] animate-sheet-up pb-[max(0.625rem,env(safe-area-inset-bottom))]`}
      role="region"
      aria-label="Active timers"
    >
      <div className="max-w-[960px] mx-auto px-4 pt-2.5 space-y-2">
        {addingCustom && (
          <CustomTimerForm
            variant="bar"
            className="p-2.5 rounded-xl surface-subtle hairline-border"
            onSubmit={(label, durationSeconds) => {
              onCreateCustom(label, durationSeconds);
              setAddingCustom(false);
            }}
            onCancel={() => setAddingCustom(false)}
          />
        )}

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 max-h-[30vh] overflow-y-auto">
          {timers.map((timer) => {
            const isDone = timer.status === 'done';
            const isPaused = timer.status === 'paused';
            const isUrgent = !isDone && !isPaused && timer.remainingSeconds <= 10;
            const isEditing = editingId === timer.id;
            const elapsedPct = isDone
              ? 100
              : timer.totalSeconds > 0
                ? Math.min(
                    100,
                    Math.max(0, ((timer.totalSeconds - timer.remainingSeconds) / timer.totalSeconds) * 100)
                  )
                : 0;

            return (
              <div
                key={timer.id}
                className={`relative overflow-hidden w-full sm:w-auto flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-colors ${
                  isDone
                    ? 'status-cooked animate-timer-done'
                    : isUrgent
                      ? 'surface-subtle border-[var(--saffron-border)]'
                      : 'surface-subtle border-[var(--border-hairline)]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 transition-[width,background-color] duration-400 ease-linear pointer-events-none"
                  style={{
                    width: `${elapsedPct}%`,
                    backgroundColor: isUrgent ? 'var(--saffron-fill)' : 'var(--sage-fill)'
                  }}
                />

                <div className="relative z-10 min-w-0 flex-1 sm:min-w-[110px] sm:max-w-[180px]">
                  {isEditing ? (
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={() => commitEdit(timer.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitEdit(timer.id);
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      autoFocus
                      className="w-full h-6 px-1.5 rounded surface-canvas hairline-border text-[11px] font-medium text-ink"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEditing(timer)}
                      title="Click to rename timer"
                      className="group flex items-center gap-1 max-w-full text-left"
                    >
                      <span className="text-[11px] font-medium text-muted group-hover:text-ink truncate">
                        {timer.name}
                      </span>
                      <Pencil className="w-2.5 h-2.5 text-muted opacity-0 group-hover:opacity-100 shrink-0" />
                    </button>
                  )}

                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`text-base font-bold tabular-nums leading-none transition-colors ${
                        isDone
                          ? 'text-[var(--sage-ink)]'
                          : isUrgent
                            ? 'text-[var(--saffron-ink)]'
                            : isPaused
                              ? 'text-muted'
                              : 'text-ink'
                      }`}
                    >
                      {formatCountdown(timer.remainingSeconds)}
                    </span>
                    {isDone && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-600 text-white">
                        Done
                      </span>
                    )}
                    {isPaused && (
                      <span className="text-[10px] font-medium text-muted">Paused</span>
                    )}
                  </div>
                </div>

                <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                  {!isDone && (
                    <>
                      <button
                        type="button"
                        onClick={() => onTogglePause(timer.id)}
                        aria-label={isPaused ? `Resume ${timer.name}` : `Pause ${timer.name}`}
                        className="w-11 h-11 rounded-lg surface-card border border-[var(--border-control)] flex items-center justify-center text-ink hover:bg-[var(--bg-subtle)]"
                      >
                        {isPaused ? (
                          <Play className="w-4 h-4" />
                        ) : (
                          <Pause className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddMinute(timer.id)}
                        aria-label={`Add 1 minute to ${timer.name}`}
                        className="h-11 min-w-[44px] px-2.5 rounded-lg surface-card border border-[var(--border-control)] text-xs font-medium text-ink hover:bg-[var(--bg-subtle)] tabular-nums"
                      >
                        +1m
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDismiss(timer.id)}
                    aria-label={isDone ? `Dismiss ${timer.name}` : `Cancel ${timer.name}`}
                    className={`h-11 min-w-[44px] px-2.5 rounded-lg flex items-center justify-center text-xs font-medium ${
                      isDone
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'text-muted hover:text-ink hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    {isDone ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            );
          })}

          {showAddButton && !addingCustom && (
            <button
              type="button"
              onClick={() => setAddingCustom(true)}
              className="w-full sm:w-auto shrink-0 h-9 sm:h-11 px-3 rounded-xl btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <Timer className="w-3.5 h-3.5 text-muted shrink-0" />
              <span>Timer</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
