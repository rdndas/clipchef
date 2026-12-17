import { describe, expect, it } from 'vitest';
import { deriveTimerName, formatCountdown } from '../timers.ts';

describe('deriveTimerName', () => {
  it('extracts the action clause before the duration with step number', () => {
    const step =
      'Melt `1.5 tbsp` salted butter in a skillet and sear the paneer on medium heat for `6 min` until golden.';
    expect(deriveTimerName(step, 2, '6 min')).toBe('Step 2 · Sear the paneer on medium heat');
  });

  it('handles simple steps with "and rest for ..."', () => {
    const step = 'Toss the paneer with the marinade ingredients and rest for `15 min`.';
    expect(deriveTimerName(step, 1, '15 min')).toBe('Step 1 · Rest');
  });

  it('works without stepNumber or durationLabel', () => {
    expect(deriveTimerName('Simmer covered until thickened.')).toBe(
      'Simmer covered until thickened'
    );
  });

  it('falls back cleanly when step text is empty', () => {
    expect(deriveTimerName('', 3, '5 min')).toBe('Step 3 · 5 min');
    expect(deriveTimerName('', undefined, '5 min')).toBe('Timer (5 min)');
  });
});

describe('formatCountdown', () => {
  it('formats 0, seconds, minutes, and hours cleanly', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-5)).toBe('00:00');
    expect(formatCountdown(65)).toBe('01:05');
    expect(formatCountdown(600)).toBe('10:00');
    expect(formatCountdown(3661)).toBe('1:01:01');
  });
});
