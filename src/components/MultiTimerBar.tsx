import { Check, Pause, Pencil, Play, Plus, Timer, X } from 'lucide-react';
import { useState } from 'react';
import { formatCountdown, type KitchenTimer } from '../domain/timers.ts';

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
  const [customName, setCustomName] = useState('');
  const [customMinutes, setCustomMinutes] = useState('5');

  if (timers.length === 0 && !showAddButton) {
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

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(customMinutes);
    if (!Number.isFinite(mins) || mins <= 0) return;
    const label = customName.trim() || `Timer (${mins}m)`;
    onCreateCustom(label, Math.round(mins * 60));
    setCustomName('');
    setCustomMinutes('5');
    setAddingCustom(false);
  };

  const bottomClass = offsetForMobileNav ? 'bottom-16 md:bottom-0' : 'bottom-0';

  return (
    <div
      className={`fixed inset-x-0 ${bottomClass} z-50 surface-canvas/95 backdrop-blur-md border-t border-[var(--border-hairline)]`}
      role="region"
      aria-label="Active timers"
    >
      <div className="max-w-[960px] mx-auto px-4 py-2.5 space-y-2">
        {addingCustom && (
          <form
            onSubmit={handleCreateCustom}
            className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl surface-subtle hairline-border"
          >
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Timer name (e.g. Boil pasta)"
              autoFocus
              className="w-full sm:w-auto sm:flex-1 sm:min-w-[150px] h-8 px-2.5 rounded-lg surface-canvas hairline-border text-xs text-ink placeholder:text-muted focus:outline-none focus:border-[var(--ink-primary)]"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0.5}
                max={720}
                step="any"
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                aria-label="Minutes"
                className="w-16 h-8 px-2 rounded-lg surface-canvas hairline-border text-xs text-ink tabular-nums focus:outline-none focus:border-[var(--ink-primary)]"
              />
              <span className="text-xs text-muted">min</span>
            </div>
            <button type="submit" className="h-8 px-3 rounded-lg btn-primary text-xs font-medium">
              Start
            </button>
            <button
              type="button"
              onClick={() => setAddingCustom(false)}
              aria-label="Cancel new timer"
              className="h-8 px-2 rounded-lg btn-secondary text-xs text-muted hover:text-ink"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            {timers.map((timer) => {
            const isDone = timer.status === 'done';
            const isPaused = timer.status === 'paused';
            const isEditing = editingId === timer.id;

            return (
              <div
                key={timer.id}
                className={`shrink-0 flex items-center gap-3 px-3 py-2 rounded-xl border transition-colors ${
                  isDone
                    ? 'bg-emerald-50/90 border-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-700'
                    : 'surface-subtle border-[var(--border-hairline)]'
                }`}
              >
                <div className="min-w-[110px] max-w-[180px]">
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
                      className="w-full h-6 px-1.5 rounded surface-canvas hairline-border text-[11px] font-medium text-ink focus:outline-none"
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
                      className={`text-base font-bold tabular-nums leading-none ${
                        isDone
                          ? 'text-emerald-700 dark:text-emerald-300'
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

                <div className="flex items-center gap-1 shrink-0">
                  {!isDone && (
                    <>
                      <button
                        type="button"
                        onClick={() => onTogglePause(timer.id)}
                        aria-label={isPaused ? `Resume ${timer.name}` : `Pause ${timer.name}`}
                        className="w-7 h-7 rounded-lg surface-canvas hairline-border flex items-center justify-center text-ink hover:bg-[var(--bg-subtle)]"
                      >
                        {isPaused ? (
                          <Play className="w-3.5 h-3.5" />
                        ) : (
                          <Pause className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddMinute(timer.id)}
                        aria-label={`Add 1 minute to ${timer.name}`}
                        className="h-7 px-2 rounded-lg surface-canvas hairline-border text-[11px] font-medium text-ink hover:bg-[var(--bg-subtle)] tabular-nums"
                      >
                        +1m
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDismiss(timer.id)}
                    aria-label={isDone ? `Dismiss ${timer.name}` : `Cancel ${timer.name}`}
                    className={`h-7 px-2 rounded-lg flex items-center justify-center text-xs font-medium ${
                      isDone
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'text-muted hover:text-ink hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
          </div>

          {showAddButton && !addingCustom && (
            <button
              type="button"
              onClick={() => setAddingCustom(true)}
              className="shrink-0 h-11 px-3 rounded-xl btn-secondary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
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
