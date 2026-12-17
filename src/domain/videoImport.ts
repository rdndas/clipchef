import type { ImportServiceStatus, Recipe, VideoImportResult } from './types.ts';

export const MAX_VIDEO_UPLOAD_BYTES = 30 * 1024 * 1024;

export class VideoImportError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'IMPORT_FAILED', status = 500) {
    super(message);
    this.name = 'VideoImportError';
    this.code = code;
    this.status = status;
  }
}

async function parseErrorResponse(res: Response): Promise<VideoImportError> {
  try {
    const data = (await res.json()) as { code?: string; error?: string };
    return new VideoImportError(
      data.error || `Import failed (${res.status}).`,
      data.code || 'IMPORT_FAILED',
      res.status
    );
  } catch {
    return new VideoImportError(`Import failed (${res.status}).`, 'IMPORT_FAILED', res.status);
  }
}

export async function importFromVideoUrl(opts: {
  url: string;
  language?: string;
  byokKey?: string;
  forceVideo?: boolean;
}): Promise<VideoImportResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.byokKey?.trim()) {
    headers['X-Gemini-Api-Key'] = opts.byokKey.trim();
  }

  const res = await fetch('/api/import/url', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      url: opts.url,
      language: opts.language ?? 'en',
      forceVideo: Boolean(opts.forceVideo)
    })
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as VideoImportResult;
}

export async function importFromVideoFile(opts: {
  file: File;
  language?: string;
  byokKey?: string;
  sourceUrl?: string;
  sourcePlatform?: 'instagram' | 'upload';
}): Promise<VideoImportResult> {
  if (opts.file.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new VideoImportError(
      'Video file exceeds the 30 MB upload limit for v1.',
      'FILE_TOO_LARGE',
      413
    );
  }

  const formData = new FormData();
  formData.append('file', opts.file);
  formData.append('language', opts.language ?? 'en');
  if (opts.sourceUrl) formData.append('sourceUrl', opts.sourceUrl);
  if (opts.sourcePlatform) formData.append('sourcePlatform', opts.sourcePlatform);

  const headers: Record<string, string> = {};
  if (opts.byokKey?.trim()) {
    headers['X-Gemini-Api-Key'] = opts.byokKey.trim();
  }

  const res = await fetch('/api/import/video', {
    method: 'POST',
    headers,
    body: formData
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as VideoImportResult;
}

export async function fetchImportServiceStatus(): Promise<ImportServiceStatus | null> {
  try {
    const res = await fetch('/api/import/status');
    if (!res.ok) return null;
    return (await res.json()) as ImportServiceStatus;
  } catch {
    return null;
  }
}

/**
 * Merge newly AI-extracted recipe fields into an existing Recipe while
 * strictly preserving user-owned state: Personal Notes, status, favorite,
 * created_at, source_url, and source_platform.
 */
export function reanalyzePreservingUserFields(existing: Recipe, extracted: Recipe): Recipe {
  return {
    title: extracted.title,
    source_url: existing.source_url,
    source_platform: existing.source_platform,
    servings: extracted.servings,
    prep_time_min: extracted.prep_time_min,
    cook_time_min: extracted.cook_time_min,
    status: existing.status,
    favorite: existing.favorite,
    tags: extracted.tags,
    language: extracted.language,
    created_at: existing.created_at,
    ingredientGroups: extracted.ingredientGroups,
    steps: extracted.steps,
    personalNotes: existing.personalNotes
  };
}
