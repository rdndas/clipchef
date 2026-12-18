import { Type } from '@google/genai';

export type SourcePlatform = 'youtube' | 'instagram' | 'upload' | 'paste';
export type RecipeStatus = 'draft' | 'to_try' | 'cooked';

export interface GeminiIngredientGroup {
  name: string;
  items: string[];
}

export interface ServerRecipe {
  title: string;
  source_url: string;
  source_platform: SourcePlatform;
  servings: number;
  prep_time_min: number;
  cook_time_min: number;
  status: RecipeStatus;
  favorite: boolean;
  tags: string[];
  language: string;
  created_at: string;
  ingredientGroups: GeminiIngredientGroup[];
  steps: string[];
  personalNotes: string;
}

export interface GeminiParsedRecipe {
  title: string;
  servings: number | null;
  prep_time_min: number | null;
  cook_time_min: number | null;
  tags: string[];
  ingredientGroups: GeminiIngredientGroup[];
  steps: string[];
  personalNotes: string;
  isRecipe?: boolean;
  notRecipeReason?: string;
  warnings?: string[];
}

const LEADING_QTY_RE =
  /^((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞]))(?:\s*([-–])\s*((?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])))?(?=\s|$|[a-zA-Z])(.*)$/;

const DURATION_NUMBER_PATTERN =
  '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?(?:\\s*[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])';
const STORAGE_DURATION_SPAN_RE = new RegExp(
  `^(?:(?:up\\s+to|about|around|approx\\.?|approximately|for)\\s+)?${DURATION_NUMBER_PATTERN}(?:\\s*(?:[-–]|to)\\s*${DURATION_NUMBER_PATTERN})?\\s*(?:day|days|wk|wks|week|weeks|month|months|yr|yrs|year|years)(?=$|[\\s.,;!?\\)\\]])`,
  'i'
);
const NON_SCALABLE_SPAN_RE =
  /(?:°\s*[CF]|(?:\d+(?:\.\d+)?)\s*[CF]\b|inch|inches|cm\b|mm\b|\d+\s*x\s*\d+)/i;

export function sanitizeStepBackticks(step: string): string {
  return step.replace(/`([^`]+)`/g, (full, inner: string) => {
    const trimmed = inner.trim();
    if (!trimmed) return full;
    if (STORAGE_DURATION_SPAN_RE.test(trimmed) || NON_SCALABLE_SPAN_RE.test(trimmed)) {
      return trimmed;
    }
    return full;
  });
}

const BASE_RECIPE_PROPERTIES = {
  title: { type: Type.STRING },
  servings: { type: Type.INTEGER, nullable: true },
  prep_time_min: { type: Type.INTEGER, nullable: true },
  cook_time_min: { type: Type.INTEGER, nullable: true },
  tags: {
    type: Type.ARRAY,
    items: { type: Type.STRING }
  },
  ingredientGroups: {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        items: {
          type: Type.ARRAY,
          items: { type: Type.STRING }
        }
      },
      required: ['name', 'items']
    }
  },
  steps: {
    type: Type.ARRAY,
    items: { type: Type.STRING }
  },
  personalNotes: { type: Type.STRING }
};

const BASE_REQUIRED = [
  'title',
  'servings',
  'prep_time_min',
  'cook_time_min',
  'tags',
  'ingredientGroups',
  'steps',
  'personalNotes'
];

export const TEXT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: BASE_RECIPE_PROPERTIES,
  required: BASE_REQUIRED
};

export const VIDEO_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isRecipe: { type: Type.BOOLEAN },
    notRecipeReason: { type: Type.STRING },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING }
    },
    ...BASE_RECIPE_PROPERTIES
  },
  required: ['isRecipe', 'notRecipeReason', 'warnings', ...BASE_REQUIRED]
};

export function resolveGeminiApiKey(headerValue?: string | null): string | undefined {
  const byok = headerValue?.trim();
  if (byok) return byok;
  const envKey = process.env.GEMINI_API_KEY?.trim();
  return envKey || undefined;
}

export function getTextModel(): string {
  return process.env.GEMINI_TEXT_MODEL?.trim() || 'gemini-3.5-flash-lite';
}

export function getVideoModel(): string {
  return process.env.GEMINI_VIDEO_MODEL?.trim() || 'gemini-3.8-flash';
}

export function buildTextSystemInstruction(language: string): string {
  return [
    'You convert messy pasted recipe posts into clean, structured ClipChef recipe JSON.',
    'Follow these strict rules:',
    '1. NEVER invent ingredient quantities. Keep unmeasured ingredients faithful (e.g., "Black peppercorns", "Chilli powder (optional)").',
    '2. Return null for servings, prep_time_min, and cook_time_min if they are NOT explicitly stated in the text.',
    '3. Clean formatting noise: strip bullet symbols, remove empty lines, fix reset/broken step numbering into a single sequential list, merge stray continuation lines cleanly, and strip decorative *italics* or **bold**.',
    '4. In steps, wrap inline ingredient quantities (e.g., `1/2 onion`, `2 tbsp`, `3 cloves`) and cooking durations (e.g., `5 min`, `15 min`) in backticks. Leave temperatures (e.g., 180°C), pan sizes (e.g., 10-inch), and storage/shelf-life durations (e.g., 3 days, 1 week) plain without backticks.',
    '5. If ingredients have no named sub-groups, use a single group with name "".',
    '6. Suggest 3 to 5 short lowercase tags (e.g., ["indian", "seafood", "quick"]).',
    `7. Output in language "${language}", preserving authentic dish and ingredient names.`
  ].join('\n');
}

export function buildVideoSystemInstruction(
  language: string,
  groundingDescription?: string
): string {
  const lines = [
    'You extract structured cooking recipes from videos into ClipChef recipe JSON.',
    'Follow these strict rules:',
    '1. Non-recipe gate: First determine if the video actually teaches how to prepare a food or drink recipe. If it is a vlog, skit, product review, or unrelated clip, set isRecipe to false, write a short plain-English explanation in notRecipeReason, and leave ingredients/steps empty.',
    '2. NEVER invent ingredient quantities: Combine spoken audio, on-screen text overlays, and visual cues, prioritizing on-screen text and spoken measurements. If an amount is never stated, keep it faithful without guessing (e.g., "Salt, to taste", "Oil, as needed").',
    '3. Explicit uncertainty warnings: In warnings, list short plain-English notes for anything unclear or estimated (e.g., "Audio was unclear for marinade rest time" or "2 ingredients had no stated quantity"). Return [] if everything was clear.',
    '4. Backtick syntax in steps: Wrap scalable inline ingredient quantities (e.g., `1.5 tbsp`, `2 cloves`) and step cooking durations (e.g., `6 min`, `15 min`) in backticks. Leave temperatures (e.g., 180°C), pan sizes (e.g., 10-inch), and storage/shelf-life durations (e.g., 3 days, 1 week) plain without backticks.',
    `5. Language & structure: Output in language "${language}", preserving authentic dish and ingredient names. If ingredients have no named sub-groups, use a single group with name "". Suggest 3 to 5 short lowercase tags. Return null for servings, prep_time_min, or cook_time_min if not stated in the video.`
  ];

  if (groundingDescription?.trim()) {
    lines.push(
      '',
      'Creator caption/description (AUTHORITATIVE reference for exact ingredient names and quantities — always use any quantities stated here, and do NOT warn that quantities are missing if they are present below; watch the video for steps, timings, and any unstated details):',
      groundingDescription.trim()
    );
  }

  return lines.join('\n');
}

export function normalizeGeminiRecipeOutput(
  parsed: GeminiParsedRecipe,
  opts: {
    sourceUrl: string;
    sourcePlatform: SourcePlatform;
    status: RecipeStatus;
    language: string;
  }
) {
  const servingsMissing =
    typeof parsed.servings !== 'number' || !Number.isFinite(parsed.servings) || parsed.servings < 1;
  const prepTimeMissing =
    typeof parsed.prep_time_min !== 'number' ||
    !Number.isFinite(parsed.prep_time_min) ||
    parsed.prep_time_min < 0;
  const cookTimeMissing =
    typeof parsed.cook_time_min !== 'number' ||
    !Number.isFinite(parsed.cook_time_min) ||
    parsed.cook_time_min < 0;

  const ingredientGroups = Array.isArray(parsed.ingredientGroups)
    ? parsed.ingredientGroups
        .map((g) => ({
          name: typeof g?.name === 'string' ? g.name.trim() : '',
          items: Array.isArray(g?.items)
            ? g.items.map((item) => String(item).trim()).filter(Boolean)
            : []
        }))
        .filter((g) => g.items.length > 0)
    : [];

  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s) => sanitizeStepBackticks(String(s).trim())).filter(Boolean)
    : [];

  const tags = Array.isArray(parsed.tags)
    ? parsed.tags
        .map((t) => String(t).trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 6)
    : [];

  const warnings = Array.isArray(parsed.warnings)
    ? parsed.warnings.map((w) => String(w).trim()).filter(Boolean).slice(0, 8)
    : [];

  const allIngredients = ingredientGroups.flatMap((g) => g.items);
  const unmeasuredIngredientCount = allIngredients.filter(
    (item) => !LEADING_QTY_RE.test(item.trim())
  ).length;

  const recipe: ServerRecipe = {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : 'Untitled Recipe',
    source_url: opts.sourceUrl,
    source_platform: opts.sourcePlatform,
    servings: servingsMissing ? 2 : Math.round(parsed.servings as number),
    prep_time_min: prepTimeMissing ? 0 : Math.round(parsed.prep_time_min as number),
    cook_time_min: cookTimeMissing ? 0 : Math.round(parsed.cook_time_min as number),
    status: opts.status,
    favorite: false,
    tags,
    language: opts.language,
    created_at: new Date().toISOString(),
    ingredientGroups,
    steps,
    personalNotes: typeof parsed.personalNotes === 'string' ? parsed.personalNotes.trim() : ''
  };

  return {
    recipe,
    warnings,
    missingFields: {
      servingsDefaulted: servingsMissing,
      prepTimeMissing,
      cookTimeMissing,
      unmeasuredIngredientCount,
      totalIngredientCount: allIngredients.length
    }
  };
}

export function classifyGeminiError(err: unknown): {
  status: 422 | 429 | 502;
  code: string;
  error: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted')
  ) {
    return {
      status: 429,
      code: 'GEMINI_QUOTA',
      error: 'Gemini API rate limit or quota reached. Wait a moment to retry, or add your own Gemini API key in Settings.'
    };
  }

  if (
    lower.includes('unavailable') ||
    lower.includes('private') ||
    lower.includes('permission') ||
    lower.includes('not found') ||
    lower.includes('invalid argument') ||
    lower.includes('cannot access')
  ) {
    return {
      status: 422,
      code: 'VIDEO_UNAVAILABLE',
      error: 'This video could not be accessed (it may be private, age-restricted, or deleted). Try downloading and uploading the video file instead.'
    };
  }

  return {
    status: 502,
    code: 'GEMINI_FAILED',
    error: 'Gemini could not extract a recipe from this video right now. Please try again.'
  };
}
