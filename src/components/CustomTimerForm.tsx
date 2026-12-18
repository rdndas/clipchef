import { X } from 'lucide-react';
import { useState } from 'react';

interface CustomTimerFormProps {
  onSubmit: (name: string, durationSeconds: number) => void;
  onCancel: () => void;
  variant?: 'header' | 'bar';
  className?: string;
}

function formatDefaultTimerLabel(mins: number, secs: number): string {
  if (mins > 0 && secs > 0) return `Timer (${mins}m ${secs}s)`;
  if (mins > 0) return `Timer (${mins}m)`;
  return `Timer (${secs}s)`;
}

export function CustomTimerForm({
  onSubmit,
  onCancel,
  variant = 'header',
  className = ''
}: CustomTimerFormProps) {
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('5');
  const [seconds, setSeconds] = useState('0');

  const isHeader = variant === 'header';
  const controlHeight = isHeader ? 'h-9' : 'h-8';
  const inputSurface = isHeader ? 'surface-subtle' : 'surface-canvas';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(0, Math.floor(Number(minutes) || 0));
    const secs = Math.max(0, Math.floor(Number(seconds) || 0));
    const totalSeconds = mins * 60 + secs;
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return;

    const label = name.trim() || formatDefaultTimerLabel(mins, secs);
    onSubmit(label, totalSeconds);
    setName('');
    setMinutes('5');
    setSeconds('0');
  };

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
      className={`flex flex-wrap items-center gap-2 ${className}`}
    >
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Timer name (e.g. Boil pasta)"
        autoFocus
        className={`w-full sm:w-auto sm:flex-1 sm:min-w-[150px] ${controlHeight} px-3 rounded-lg ${inputSurface} hairline-border text-xs text-ink placeholder:text-muted focus:border-[var(--accent-primary)]`}
      />
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          max={720}
          step={1}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          aria-label="Minutes"
          className={`w-14 ${controlHeight} px-2 rounded-lg ${inputSurface} hairline-border text-xs text-ink tabular-nums focus:border-[var(--accent-primary)]`}
        />
        <span className="text-xs text-muted">min</span>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          max={59}
          step={1}
          value={seconds}
          onChange={(e) => setSeconds(e.target.value)}
          aria-label="Seconds"
          className={`w-14 ${controlHeight} px-2 rounded-lg ${inputSurface} hairline-border text-xs text-ink tabular-nums focus:border-[var(--accent-primary)]`}
        />
        <span className="text-xs text-muted">sec</span>
      </div>
      <button
        type="submit"
        className={`${controlHeight} px-3 rounded-lg btn-primary text-xs font-medium shrink-0`}
      >
        Start
      </button>
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel custom timer"
        className={`${controlHeight} px-2.5 rounded-lg btn-secondary text-xs text-muted hover:text-ink shrink-0`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </form>
  );
}
