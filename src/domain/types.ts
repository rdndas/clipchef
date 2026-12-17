export type SourcePlatform = 'youtube' | 'instagram' | 'upload' | 'paste';

export type RecipeStatus = 'draft' | 'to_try' | 'cooked';

export interface IngredientGroup {
  name: string;
  items: string[];
}

export interface Recipe {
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
  ingredientGroups: IngredientGroup[];
  steps: string[];
  personalNotes: string;
}

export interface VaultRecipeRecord {
  id: string;
  fileName: string;
  md5Checksum: string;
  modifiedTime: string;
  rawMarkdown: string;
  recipe: Recipe;
  source: 'drive' | 'demo';
}

export type StepSegment =
  | { type: 'text'; text: string }
  | { type: 'quantity'; original: string; scaled: string; isScaled: boolean }
  | { type: 'timer'; raw: string; label: string; durationSeconds: number };

export interface PasteMissingFields {
  servingsDefaulted: boolean;
  prepTimeMissing: boolean;
  cookTimeMissing: boolean;
  unmeasuredIngredientCount: number;
  totalIngredientCount: number;
}

export interface PasteConversionResult {
  recipe: Recipe;
  engine: 'gemini' | 'local';
  missingFields: PasteMissingFields;
}

export type ExtractionSource =
  | 'gemini_video'
  | 'gemini_upload'
  | 'youtube_description'
  | 'instagram_caption';

export interface VideoImportResult {
  recipe: Recipe;
  warnings: string[];
  missingFields: PasteMissingFields;
  extractionSource: ExtractionSource;
  model?: string;
}

export interface DraftReviewMeta {
  warnings: string[];
  extractionSource: ExtractionSource;
  model?: string;
}

export interface ImportJob {
  id: string;
  kind: 'url' | 'file';
  label: string;
  sourceUrl?: string;
  sourcePlatform?: SourcePlatform;
  status: 'running' | 'completed' | 'failed';
  stageText: string;
  recipeId?: string;
  recipeTitle?: string;
  extractionSource?: ExtractionSource;
  error?: string;
  errorCode?: string;
}

export interface ImportServiceStatus {
  geminiConfigured: boolean;
  youtubeApiConfigured: boolean;
  apifyConfigured: boolean;
  textModel: string;
  videoModel: string;
}
