import type { Recipe, StepSegment } from './types.ts';

const UNICODE_FRACTIONS: Record<string, number> = {
  '¼': 0.25,
  '½': 0.5,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875
};

const KITCHEN_FRACTIONS: Array<{ value: number; label: string }> = [
  { value: 0.25, label: '1/4' },
  { value: 1 / 3, label: '1/3' },
  { value: 0.5, label: '1/2' },
  { value: 2 / 3, label: '2/3' },
  { value: 0.75, label: '3/4' }
];

const METRIC_UNITS = new Set(['g', 'kg', 'mg', 'ml', 'l', 'cl', 'dl']);

function normalizeUnicodeFractions(input: string): string {
  let out = input;
  for (const [sym, val] of Object.entries(UNICODE_FRACTIONS)) {
    if (out.includes(sym)) {
      // Replace e.g. "1½" with "1.5" or "½" with "0.5"
      out = out.replace(new RegExp(`(\\d+)\\s*${sym}`, 'g'), (_, whole) =>
        String(Number(whole) + val)
      );
      out = out.replace(new RegExp(sym, 'g'), String(val));
    }
  }
  return out;
}

function parseNumericToken(token: string): number | null {
  const cleaned = normalizeUnicodeFractions(token.trim());
  // Mixed number: "1 1/2"
  const mixed = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    return den !== 0 ? Number(mixed[1]) + Number(mixed[2]) / den : null;
  }
  // Fraction: "1/2"
  const frac = cleaned.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    return den !== 0 ? Number(frac[1]) / den : null;
  }
  // Decimal or integer
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    return Number(cleaned);
  }
  return null;
}

/**
 * Format a numeric quantity using friendly kitchen fractions (`1/4`, `1/3`, `1/2`, `2/3`, `3/4`)
 * for small culinary amounts and clean decimals/integers for larger or metric quantities.
 */
export function formatQuantity(value: number, unitHint?: string): string {
  if (!Number.isFinite(value) || value <= 0) return '0';

  const normalizedUnit = unitHint?.toLowerCase().replace(/[.,]/g, '') ?? '';
  const isMetric = METRIC_UNITS.has(normalizedUnit);

  if (value >= 10 || isMetric) {
    if (value >= 50) return String(Math.round(value));
    const rounded = Math.round(value * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  }

  const whole = Math.floor(value + 1e-6);
  const remainder = value - whole;

  if (remainder < 0.08) {
    return whole === 0 ? '1/4' : String(whole);
  }
  if (remainder > 0.92) {
    return String(whole + 1);
  }

  for (const frac of KITCHEN_FRACTIONS) {
    if (Math.abs(remainder - frac.value) <= 0.07) {
      return whole > 0 ? `${whole} ${frac.label}` : frac.label;
    }
  }

  const clean = Math.round(value * 100) / 100;
  return String(Number(clean.toFixed(1)));
}

const LEADING_QTY_REGEX =
  /^((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞]))(?:\s*([-–])\s*((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])))?(?=\s|$|[a-zA-Z])(.*)$/;

/**
 * Check whether an ingredient line starts with a scalable numeric quantity.
 */
export function hasLeadingQuantity(line: string): boolean {
  return LEADING_QTY_REGEX.test(line.trim());
}

/**
 * Scale a single ingredient line from baseServings to targetServings.
 * Non-numeric lines (e.g., "Salt, to taste") are returned untouched.
 */
export function scaleIngredientLine(
  line: string,
  baseServings: number,
  targetServings: number
): { text: string; scaled: boolean } {
  if (baseServings <= 0 || targetServings <= 0 || baseServings === targetServings) {
    return { text: line, scaled: false };
  }

  const trimmed = line.trim();
  const match = trimmed.match(LEADING_QTY_REGEX);
  if (!match) {
    return { text: line, scaled: false };
  }

  const [, firstRaw, rangeSep, secondRaw, rest] = match;
  const firstVal = parseNumericToken(firstRaw);
  if (firstVal === null) {
    return { text: line, scaled: false };
  }

  const ratio = targetServings / baseServings;
  const unitHint = rest.trim().split(/\s+/)[0];
  const scaledFirst = formatQuantity(firstVal * ratio, unitHint);

  if (rangeSep && secondRaw) {
    const secondVal = parseNumericToken(secondRaw);
    if (secondVal !== null) {
      const scaledSecond = formatQuantity(secondVal * ratio, unitHint);
      return { text: `${scaledFirst}${rangeSep}${scaledSecond}${rest}`, scaled: true };
    }
  }

  return { text: `${scaledFirst}${rest}`, scaled: true };
}

const TIMER_SPAN_REGEX = /^(\d+(?:\.\d+)?)\s*(sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours)$/i;
const PROTECTED_SPAN_REGEX = /(?:°\s*[CF]|(?:\d+(?:\.\d+)?)\s*[CF]\b|inch|inches|cm\b|mm\b|\d+\s*x\s*\d+)/i;
const DURATION_NUMBER_PATTERN =
  '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?(?:\\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])';
const DURATION_SPAN_REGEX = new RegExp(
  `^${DURATION_NUMBER_PATTERN}(?:\\s*(?:[-–]|to)\\s*${DURATION_NUMBER_PATTERN})?\\s*(?:sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours|day|days|wk|wks|week|weeks|month|months|yr|yrs|year|years)\\.?$`,
  'i'
);
const STORAGE_DURATION_PREFIX_REGEX = new RegExp(
  `^(?:(?:up\\s+to|about|around|approx\\.?|approximately|for)\\s+)?${DURATION_NUMBER_PATTERN}(?:\\s*(?:[-–]|to)\\s*${DURATION_NUMBER_PATTERN})?\\s*(?:day|days|wk|wks|week|weeks|month|months|yr|yrs|year|years)(?=$|[\\s.,;!?\\)\\]])`,
  'i'
);

export function isStorageDurationSpan(raw: string): boolean {
  return STORAGE_DURATION_PREFIX_REGEX.test(raw.trim());
}

/**
 * Strip backticks from storage/calendar durations (e.g. `` `3 days` ``, `` `3-5 days in the refrigerator` ``)
 * when writing recipes so they are never treated as scalable quantities.
 */
export function unwrapStorageBackticks(step: string): string {
  return step.replace(/`([^`]+)`/g, (full, inner: string) => {
    const trimmed = inner.trim();
    if (!trimmed) return full;
    return isStorageDurationSpan(trimmed) ? trimmed : full;
  });
}

function isProtectedSpan(raw: string): boolean {
  return (
    PROTECTED_SPAN_REGEX.test(raw) ||
    DURATION_SPAN_REGEX.test(raw) ||
    STORAGE_DURATION_PREFIX_REGEX.test(raw)
  );
}

function parseTimerSeconds(raw: string): number | null {
  const m = raw.trim().match(TIMER_SPAN_REGEX);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = m[2].toLowerCase();
  if (unit.startsWith('sec')) return Math.round(num);
  if (unit.startsWith('min')) return Math.round(num * 60);
  if (unit.startsWith('hr') || unit.startsWith('hour')) return Math.round(num * 3600);
  return null;
}

/**
 * Parse a step string into text, scaled inline quantity, and timer segments.
 * Backtick-wrapped spans like `` `1.5 tbsp` `` are scaled, `` `6 min` `` becomes a timer pill,
 * and temperatures/pan sizes (`` `180°C` ``, `` `10-inch` ``) as well as storage/calendar durations
 * and duration ranges (`` `3 days` ``, `` `5-7 min` ``, `` `1-2 hours` ``) remain untouched.
 */
export function parseStepSegments(
  step: string,
  baseServings: number,
  targetServings: number
): StepSegment[] {
  const segments: StepSegment[] = [];
  const regex = /`([^`]+)`/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(step)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: step.slice(lastIndex, match.index) });
    }

    const inner = match[1].trim();
    const timerSeconds = parseTimerSeconds(inner);

    if (timerSeconds !== null) {
      segments.push({
        type: 'timer',
        raw: inner,
        label: inner,
        durationSeconds: timerSeconds
      });
    } else if (isProtectedSpan(inner)) {
      segments.push({ type: 'text', text: inner });
    } else {
      const scaled = scaleIngredientLine(inner, baseServings, targetServings);
      if (scaled.scaled || /^\d/.test(inner)) {
        segments.push({
          type: 'quantity',
          original: inner,
          scaled: scaled.text,
          isScaled: scaled.scaled
        });
      } else {
        segments.push({ type: 'text', text: inner });
      }
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < step.length) {
    segments.push({ type: 'text', text: step.slice(lastIndex) });
  }

  return segments;
}

/**
 * Permanently bake a Scaled View into a new Recipe with updated Base Servings.
 * Personal Notes are always preserved untouched.
 */
export function bakeScaledRecipe(recipe: Recipe, newBaseServings: number): Recipe {
  const safeTarget = Math.max(1, Math.round(newBaseServings));
  if (safeTarget === recipe.servings) {
    return recipe;
  }

  const ingredientGroups = recipe.ingredientGroups.map((group) => ({
    name: group.name,
    items: group.items.map((item) => scaleIngredientLine(item, recipe.servings, safeTarget).text)
  }));

  const steps = recipe.steps.map((step) =>
    step.replace(/`([^`]+)`/g, (full, inner: string) => {
      const trimmed = inner.trim();
      if (parseTimerSeconds(trimmed) !== null || isProtectedSpan(trimmed)) {
        return full;
      }
      const scaled = scaleIngredientLine(trimmed, recipe.servings, safeTarget);
      return scaled.scaled ? `\`${scaled.text}\`` : full;
    })
  );

  return {
    ...recipe,
    servings: safeTarget,
    ingredientGroups,
    steps
  };
}
