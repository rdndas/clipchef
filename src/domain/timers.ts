export type KitchenTimerStatus = 'running' | 'paused' | 'done';

export interface KitchenTimer {
  id: string;
  name: string;
  totalSeconds: number;
  remainingSeconds: number;
  status: KitchenTimerStatus;
  endAtMs: number | null;
  recipeId?: string;
  stepNumber?: number;
}

const MAX_ACTION_CHARS = 32;

function truncatePhrase(phrase: string, maxChars = MAX_ACTION_CHARS): string {
  const cleaned = phrase
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\-–—\s]+|[,;:\-–—.\s]+$/g, '')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  const words = cleaned.split(' ');
  let out = '';
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > maxChars) break;
    out = next;
  }
  return out || cleaned.slice(0, maxChars).trim();
}

function capitalizeFirst(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Derive a short, human-readable name for a timer from the step text
 * so parallel timers are easy to tell apart (e.g. "Step 2 · Sear the paneer").
 */
export function deriveTimerName(
  stepText: string,
  stepNumber?: number,
  durationLabel?: string
): string {
  const prefix = stepNumber ? `Step ${stepNumber}` : '';
  const stripped = stepText.replace(/`/g, '').replace(/\s+/g, ' ').trim();

  if (!stripped) {
    if (prefix && durationLabel) return `${prefix} · ${durationLabel}`;
    if (prefix) return prefix;
    return durationLabel ? `Timer (${durationLabel})` : 'Kitchen Timer';
  }

  let candidate = '';

  if (durationLabel) {
    const escaped = durationLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = stripped.match(
      new RegExp(`(?:^|[.;,])\\s*([^.;,]*?)\\b(?:for|about|around)\\s+${escaped}\\b`, 'i')
    );
    if (match && match[1]) {
      // If the clause has "and <verb> ...", prefer the final verb phrase
      const parts = match[1].split(/\band\b|\bthen\b/i);
      const lastClause = parts[parts.length - 1]?.trim() ?? '';
      candidate = truncatePhrase(lastClause || match[1]);
    }
  }

  if (!candidate) {
    const firstClause = stripped.split(/[.;,]/)[0] ?? stripped;
    const withoutFor = firstClause.replace(/\b(?:for|about|around)\s+\d+.*$/i, '').trim();
    candidate = truncatePhrase(withoutFor || firstClause);
  }

  if (!candidate) {
    return prefix || (durationLabel ? `Timer (${durationLabel})` : 'Kitchen Timer');
  }

  const formatted = capitalizeFirst(candidate);
  return prefix ? `${prefix} · ${formatted}` : formatted;
}

/**
 * Format a countdown in seconds as MM:SS (or H:MM:SS for >= 1 hour).
 */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

/**
 * Unlock/resume the Web Audio API context on a user gesture so chimes
 * play reliably when a timer finishes later.
 */
export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * Play a pleasant 3-note ascending chime using the Web Audio API (no external assets)
 * and trigger a short vibration pattern on supported mobile devices.
 */
export function playTimerChime(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([200, 100, 200]);
    } catch {
      // Ignore vibration errors
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
  const now = ctx.currentTime;

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.14;
    const duration = idx === notes.length - 1 ? 0.55 : 0.28;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  });
}
