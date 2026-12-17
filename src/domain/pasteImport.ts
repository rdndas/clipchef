import { parsePastedRecipeText } from './pasteParser.ts';
import type { PasteConversionResult } from './types.ts';
import { normalizeSourceUrl } from './url.ts';

/**
 * Convert raw pasted recipe text into a structured Recipe.
 * Calls `/api/import/text` (Gemini) when online, and automatically falls back
 * to the deterministic local parser when offline or unconfigured.
 */
export async function convertPastedRecipe(
  rawText: string,
  options?: { sourceUrl?: string; language?: string; isOffline?: boolean; byokKey?: string }
): Promise<PasteConversionResult> {
  if (options?.isOffline) {
    return parsePastedRecipeText(rawText, options);
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.byokKey?.trim()) {
      headers['X-Gemini-Api-Key'] = options.byokKey.trim();
    }

    const res = await fetch('/api/import/text', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text: rawText,
        sourceUrl: options?.sourceUrl ?? '',
        language: options?.language ?? 'en'
      })
    });

    if (res.ok) {
      const data = (await res.json()) as PasteConversionResult;
      if (data?.recipe) {
        return {
          ...data,
          recipe: {
            ...data.recipe,
            source_platform: 'paste',
            source_url: normalizeSourceUrl(data.recipe.source_url || options?.sourceUrl || '')
          }
        };
      }
    }
  } catch {
    // Network or backend unavailable; fall back to local parser
  }

  return parsePastedRecipeText(rawText, options);
}
