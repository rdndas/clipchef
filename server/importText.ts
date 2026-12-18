import { GoogleGenAI } from '@google/genai';
import { Hono } from 'hono';
import { requireImportAuth } from './auth.js';
import {
  type GeminiParsedRecipe,
  TEXT_RESPONSE_SCHEMA,
  buildTextSystemInstruction,
  getTextModel,
  normalizeGeminiRecipeOutput,
  resolveGeminiApiKey
} from './geminiRecipe.js';
import { createRateLimiter, sanitizeSourceUrl } from './security.js';

export const importTextRoutes = new Hono();

const textRateLimit = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 30 });

importTextRoutes.post('/text', requireImportAuth, textRateLimit, async (c) => {
  let body: { text?: unknown; sourceUrl?: unknown; language?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    return c.json({ error: 'Recipe text is required.' }, 400);
  }
  if (rawText.length > 30_000) {
    return c.json({ error: 'Recipe text is too long (max 30,000 characters).' }, 400);
  }

  const apiKey = resolveGeminiApiKey(c.req.header('x-gemini-api-key'));
  if (!apiKey) {
    return c.json({ error: 'GEMINI_NOT_CONFIGURED', fallback: true }, 503);
  }

  const sourceUrl = sanitizeSourceUrl(typeof body.sourceUrl === 'string' ? body.sourceUrl : '');
  const language =
    typeof body.language === 'string' && body.language.trim() ? body.language.trim() : 'en';
  const model = getTextModel();

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: rawText,
      config: {
        systemInstruction: buildTextSystemInstruction(language),
        responseMimeType: 'application/json',
        responseSchema: TEXT_RESPONSE_SCHEMA,
        temperature: 0.1
      }
    });

    const jsonText = response.text?.trim();
    if (!jsonText) {
      return c.json({ error: 'GEMINI_FAILED', fallback: true }, 502);
    }

    const parsed = JSON.parse(jsonText) as GeminiParsedRecipe;
    const { recipe, missingFields } = normalizeGeminiRecipeOutput(parsed, {
      sourceUrl,
      sourcePlatform: 'paste',
      status: 'to_try',
      language
    });

    return c.json({
      recipe,
      engine: 'gemini' as const,
      missingFields
    });
  } catch (err) {
    console.error('Gemini text import failed:', err);
    return c.json({ error: 'GEMINI_FAILED', fallback: true }, 502);
  }
});
