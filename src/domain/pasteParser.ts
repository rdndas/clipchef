import { hasLeadingQuantity, isStorageDurationSpan } from './scaler.ts';
import type {
  IngredientGroup,
  PasteConversionResult,
  PasteMissingFields,
  Recipe
} from './types.ts';
import { normalizeSourceUrl } from './url.ts';

const BULLET_PREFIX_RE = /^\s*[*•\-–—▪◦·]+\s*/;
const STEP_PREFIX_RE = /^\s*(?:step\s+)?(\d+)\s*[.):\-]\s+(.+)$/i;

const INGREDIENT_HEADERS = new Set([
  'ingredients',
  'what you need',
  'you will need',
  'shopping list'
]);

const STEP_HEADERS = new Set([
  'method',
  'steps',
  'instructions',
  'directions',
  'preparation',
  'how to make',
  'procedure'
]);

const NOTE_HEADERS = new Set([
  'notes',
  'tips',
  'personal notes',
  "chef's notes",
  'chefs notes',
  'serving suggestions'
]);

function stripDecorativeMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|[^\w*])\*([^*\n]+?)\*(?=[^\w*]|$)/g, '$1$2')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeHeaderCandidate(line: string): string {
  return stripDecorativeMarkdown(line)
    .replace(/^#+\s*/, '')
    .replace(/:\s*$/, '')
    .trim()
    .toLowerCase();
}

function stripLeadingBullet(line: string): string {
  return line.replace(BULLET_PREFIX_RE, '').trim();
}

function cleanIngredientLine(rawLine: string): string {
  const withoutBullet = stripLeadingBullet(rawLine);
  const cleaned = stripDecorativeMarkdown(withoutBullet);
  return cleaned.replace(/\s*[-–—]\s*optional\s*$/i, ' (optional)').trim();
}

const INLINE_SPAN_RE =
  /(`[^`]*`)|((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])\s+(?:cups?|tbsp|tablespoons?|tsp|teaspoons?|g|kg|mg|ml|l|oz|lb|lbs|pounds?|cloves?|pinch(?:es)?|dash(?:es)?|sprigs?|leaves?|pieces?|slices?|cans?|packets?|bunches?|onions?|tomatoes?|chillies?|chilies?|eggs?)\b|\b\d+(?:\.\d+)?\s*(?:hr|hrs|hour|hours|min|mins|minute|minutes|sec|secs|second|seconds)\b)/gi;

function wrapInlineStepSpans(step: string): string {
  return step.replace(INLINE_SPAN_RE, (full, existingCode: string | undefined, matchSpan: string | undefined) => {
    if (existingCode) {
      const inner = existingCode.slice(1, -1).trim();
      return inner && isStorageDurationSpan(inner) ? inner : existingCode;
    }
    if (matchSpan) return `\`${matchSpan.trim()}\``;
    return full;
  });
}

function parseMetadataLine(line: string): {
  type: 'servings' | 'prep' | 'cook';
  value: number;
} | null {
  const cleaned = stripDecorativeMarkdown(stripLeadingBullet(line));

  const servingsMatch = cleaned.match(/^(?:servings?|serves|yield)\s*[:\-]?\s*(\d+)/i);
  if (servingsMatch) {
    const val = Number(servingsMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return { type: 'servings', value: Math.round(val) };
    }
  }

  const prepMatch = cleaned.match(/^prep(?:\s*time)?\s*[:\-]?\s*(\d+)\s*(?:min|mins|minutes?)?/i);
  if (prepMatch) {
    const val = Number(prepMatch[1]);
    if (Number.isFinite(val) && val >= 0) {
      return { type: 'prep', value: Math.round(val) };
    }
  }

  const cookMatch = cleaned.match(/^cook(?:\s*time)?\s*[:\-]?\s*(\d+)\s*(?:min|mins|minutes?)?/i);
  if (cookMatch) {
    const val = Number(cookMatch[1]);
    if (Number.isFinite(val) && val >= 0) {
      return { type: 'cook', value: Math.round(val) };
    }
  }

  return null;
}

export function computeMissingFields(
  recipe: Recipe,
  flags: {
    servingsDefaulted: boolean;
    prepTimeMissing: boolean;
    cookTimeMissing: boolean;
  }
): PasteMissingFields {
  const allIngredients = recipe.ingredientGroups.flatMap((g) => g.items).filter((i) => i.trim());
  const unmeasuredIngredientCount = allIngredients.filter((item) => !hasLeadingQuantity(item)).length;

  return {
    servingsDefaulted: flags.servingsDefaulted,
    prepTimeMissing: flags.prepTimeMissing,
    cookTimeMissing: flags.cookTimeMissing,
    unmeasuredIngredientCount,
    totalIngredientCount: allIngredients.length
  };
}

/**
 * Deterministic local parser that converts raw pasted recipe text
 * (social captions, messages, blog snippets) into a canonical ClipChef Recipe.
 */
export function parsePastedRecipeText(
  rawText: string,
  options?: { sourceUrl?: string; language?: string }
): PasteConversionResult {
  const rawLines = rawText.replace(/\r\n?/g, '\n').split('\n');

  let servings: number | null = null;
  let prepTime: number | null = null;
  let cookTime: number | null = null;

  // Normalize lines: turn empty bullets (e.g. "* ") into "" so they act as separators
  const bodyLines: string[] = [];
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      bodyLines.push('');
      continue;
    }

    if (BULLET_PREFIX_RE.test(trimmed) && stripLeadingBullet(trimmed) === '') {
      bodyLines.push('');
      continue;
    }

    const meta = parseMetadataLine(trimmed);
    if (meta) {
      if (meta.type === 'servings' && servings === null) servings = meta.value;
      if (meta.type === 'prep' && prepTime === null) prepTime = meta.value;
      if (meta.type === 'cook' && cookTime === null) cookTime = meta.value;
      continue;
    }

    bodyLines.push(trimmed);
  }

  // Locate explicit section headers
  let ingredientsIdx = -1;
  let stepsIdx = -1;
  let notesIdx = -1;

  for (let i = 0; i < bodyLines.length; i++) {
    if (!bodyLines[i]) continue;
    const candidate = normalizeHeaderCandidate(bodyLines[i]);
    if (ingredientsIdx === -1 && INGREDIENT_HEADERS.has(candidate)) {
      ingredientsIdx = i;
    } else if (stepsIdx === -1 && STEP_HEADERS.has(candidate)) {
      stepsIdx = i;
    } else if (notesIdx === -1 && NOTE_HEADERS.has(candidate)) {
      notesIdx = i;
    }
  }

  // Determine title and ingredient slice
  let title = 'Untitled Recipe';
  let ingredientStartIdx = 0;
  const ingredientEndIdx =
    stepsIdx !== -1 ? stepsIdx : notesIdx !== -1 ? notesIdx : bodyLines.length;

  if (ingredientsIdx !== -1) {
    for (let i = 0; i < ingredientsIdx; i++) {
      if (bodyLines[i]) {
        title = stripDecorativeMarkdown(stripLeadingBullet(bodyLines[i]).replace(/^#+\s*/, ''));
        break;
      }
    }
    ingredientStartIdx = ingredientsIdx + 1;
  } else {
    // No explicit "Ingredients" heading: find first non-empty line before steps/notes
    const firstNonEmpty = bodyLines.findIndex((l, idx) => idx < ingredientEndIdx && l !== '');
    if (firstNonEmpty !== -1) {
      const candidateTitle = stripDecorativeMarkdown(
        stripLeadingBullet(bodyLines[firstNonEmpty]).replace(/^#+\s*/, '')
      );
      const hasMoreLinesBeforeSteps = bodyLines
        .slice(firstNonEmpty + 1, ingredientEndIdx)
        .some((l) => l !== '');

      if (hasMoreLinesBeforeSteps && !hasLeadingQuantity(candidateTitle)) {
        title = candidateTitle;
        ingredientStartIdx = firstNonEmpty + 1;
      } else {
        ingredientStartIdx = firstNonEmpty;
      }
    }
  }

  // Parse ingredients & optional sub-groups
  const ingredientGroups: IngredientGroup[] = [];
  let currentGroup: IngredientGroup | null = null;

  for (let i = ingredientStartIdx; i < ingredientEndIdx; i++) {
    const line = bodyLines[i];
    if (!line) continue;

    if (line.startsWith('###')) {
      currentGroup = {
        name: stripDecorativeMarkdown(line.replace(/^#+\s*/, '')),
        items: []
      };
      ingredientGroups.push(currentGroup);
      continue;
    }

    const cleaned = cleanIngredientLine(line);
    if (!cleaned) continue;

    // Short heading ending with ":" and no leading quantity -> ingredient sub-group
    if (cleaned.endsWith(':') && cleaned.length <= 45 && !hasLeadingQuantity(cleaned)) {
      currentGroup = {
        name: cleaned.slice(0, -1).trim(),
        items: []
      };
      ingredientGroups.push(currentGroup);
      continue;
    }

    if (!currentGroup) {
      currentGroup = { name: '', items: [] };
      ingredientGroups.push(currentGroup);
    }
    currentGroup.items.push(cleaned);
  }

  // Parse steps
  const steps: string[] = [];
  if (stepsIdx !== -1) {
    const stepsEndIdx = notesIdx !== -1 && notesIdx > stepsIdx ? notesIdx : bodyLines.length;
    for (let i = stepsIdx + 1; i < stepsEndIdx; i++) {
      const line = bodyLines[i];
      if (!line) continue;

      const numberedMatch = line.match(STEP_PREFIX_RE);
      if (numberedMatch) {
        const cleanedStep = wrapInlineStepSpans(stripDecorativeMarkdown(numberedMatch[2]));
        if (cleanedStep) steps.push(cleanedStep);
        continue;
      }

      const bulletText = BULLET_PREFIX_RE.test(line)
        ? wrapInlineStepSpans(stripDecorativeMarkdown(stripLeadingBullet(line)))
        : wrapInlineStepSpans(stripDecorativeMarkdown(line));

      if (!bulletText) continue;

      if (steps.length === 0 || BULLET_PREFIX_RE.test(line)) {
        steps.push(bulletText);
      } else {
        const prev = steps[steps.length - 1];
        const prevEndsSentence = /[.!?]$/.test(prev);
        const startsUppercase = /^[A-Z]/.test(bulletText);
        if (prevEndsSentence && startsUppercase) {
          steps.push(bulletText);
        } else {
          steps[steps.length - 1] = `${prev} ${bulletText}`;
        }
      }
    }
  }

  // Parse notes
  const noteLines: string[] = [];
  if (notesIdx !== -1) {
    for (let i = notesIdx + 1; i < bodyLines.length; i++) {
      const line = bodyLines[i];
      if (line) {
        noteLines.push(stripDecorativeMarkdown(stripLeadingBullet(line)));
      }
    }
  }

  const recipe: Recipe = {
    title: title || 'Untitled Recipe',
    source_url: normalizeSourceUrl(options?.sourceUrl ?? ''),
    source_platform: 'paste',
    servings: servings ?? 2,
    prep_time_min: prepTime ?? 0,
    cook_time_min: cookTime ?? 0,
    status: 'to_try',
    favorite: false,
    tags: [],
    language: options?.language || 'en',
    created_at: new Date().toISOString(),
    ingredientGroups: ingredientGroups.filter((g) => g.items.length > 0),
    steps,
    personalNotes: noteLines.join('\n').trim()
  };

  const missingFields = computeMissingFields(recipe, {
    servingsDefaulted: servings === null,
    prepTimeMissing: prepTime === null,
    cookTimeMissing: cookTime === null
  });

  return {
    recipe,
    engine: 'local',
    missingFields
  };
}
