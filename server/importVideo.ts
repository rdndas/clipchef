import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { Hono } from 'hono';
import { requireImportAuth } from './auth.js';
import {
  type SourcePlatform,
  type GeminiParsedRecipe,
  TEXT_RESPONSE_SCHEMA,
  VIDEO_RESPONSE_SCHEMA,
  buildTextSystemInstruction,
  buildVideoSystemInstruction,
  classifyGeminiError,
  getTextModel,
  getVideoModel,
  normalizeGeminiRecipeOutput,
  resolveGeminiApiKey
} from './geminiRecipe.js';
import {
  downloadVideoToTempFile,
  fetchInstagramViaApify,
  isApifyConfigured
} from './instagram.js';
import { createRateLimiter, isSafeHttpUrl } from './security.js';
import {
  assessDescriptionCompleteness,
  canonicalizeYouTubeUrl,
  extractYouTubeVideoId,
  fetchYouTubeMetadata
} from './youtube.js';

export const MAX_VIDEO_UPLOAD_BYTES = 30 * 1024 * 1024; // 30 MB Cloud Run guard

const SUPPORTED_VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpg',
  '.3gp': 'video/3gpp'
};

const MIME_TO_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'video/mpeg': '.mpeg',
  'video/mpg': '.mpg',
  'video/3gpp': '.3gp'
};

function resolveVideoMimeType(file: File): string | null {
  const mime = file.type?.trim().toLowerCase();
  if (mime && mime.startsWith('video/')) {
    return mime;
  }
  const ext = extname(file.name || '').toLowerCase();
  return SUPPORTED_VIDEO_MIME[ext] ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function detectUrlPlatform(rawUrl: string): 'youtube' | 'instagram' | 'other' {
  const lower = rawUrl.trim().toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'instagram';
  return 'other';
}

function normalizeUploadedSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'instagram.com' || host === 'm.instagram.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'reel' || parts[0] === 'reels' || parts[0] === 'p') && parts[1]) {
        const kind = parts[0] === 'reels' ? 'reel' : parts[0];
        return `https://www.instagram.com/${kind}/${parts[1]}/`;
      }
    }
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

async function runGeminiFileExtraction(opts: {
  ai: GoogleGenAI;
  tmpPath: string;
  mimeType: string;
  language: string;
  sourceUrl: string;
  sourcePlatform: SourcePlatform;
  groundingDescription?: string;
  extractionSource: 'gemini_video' | 'gemini_upload';
}): Promise<
  | {
      ok: true;
      payload: {
        recipe: ReturnType<typeof normalizeGeminiRecipeOutput>['recipe'];
        warnings: string[];
        missingFields: ReturnType<typeof normalizeGeminiRecipeOutput>['missingFields'];
        extractionSource: 'gemini_video' | 'gemini_upload';
        model: string;
      };
    }
  | { ok: false; status: 422 | 429 | 502; code: string; error: string }
> {
  const { ai, tmpPath, mimeType, language, sourceUrl, sourcePlatform, groundingDescription } = opts;
  let uploadedFileName: string | undefined;

  try {
    const uploaded = await ai.files.upload({
      file: tmpPath,
      config: { mimeType }
    });

    uploadedFileName = uploaded.name;
    if (!uploadedFileName) {
      throw new Error('Gemini File API did not return a file name.');
    }

    let activeFile = uploaded;
    const deadline = Date.now() + 90_000;
    while (activeFile.state === 'PROCESSING') {
      if (Date.now() > deadline) {
        throw new Error('Timed out waiting for Gemini to process the uploaded video.');
      }
      await sleep(2000);
      activeFile = await ai.files.get({ name: uploadedFileName });
    }

    if (activeFile.state === 'FAILED' || !activeFile.uri) {
      throw new Error('Gemini failed to process the uploaded video file.');
    }

    const videoModel = getVideoModel();
    const response = await ai.models.generateContent({
      model: videoModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              fileData: {
                fileUri: activeFile.uri,
                mimeType: activeFile.mimeType || mimeType
              }
            },
            {
              text: 'Extract the recipe from this cooking video following the system instructions.'
            }
          ]
        }
      ],
      config: {
        systemInstruction: buildVideoSystemInstruction(language, groundingDescription),
        responseMimeType: 'application/json',
        responseSchema: VIDEO_RESPONSE_SCHEMA,
        temperature: 0.1
      }
    });

    const jsonText = response.text?.trim();
    if (!jsonText) {
      return {
        ok: false,
        status: 502,
        code: 'GEMINI_FAILED',
        error: 'Gemini returned an empty response for this video. Please try again.'
      };
    }

    const parsed = JSON.parse(jsonText) as GeminiParsedRecipe;
    if (parsed.isRecipe === false) {
      return {
        ok: false,
        status: 422,
        code: 'NOT_A_RECIPE',
        error:
          parsed.notRecipeReason?.trim() ||
          'This video does not appear to contain a cooking recipe.'
      };
    }

    const normalized = normalizeGeminiRecipeOutput(parsed, {
      sourceUrl,
      sourcePlatform,
      status: 'draft',
      language
    });

    return {
      ok: true,
      payload: {
        recipe: normalized.recipe,
        warnings: normalized.warnings,
        missingFields: normalized.missingFields,
        extractionSource: opts.extractionSource,
        model: videoModel
      }
    };
  } catch (err) {
    console.error('Gemini File API extraction failed:', err);
    const classified = classifyGeminiError(err);
    return { ok: false, ...classified };
  } finally {
    await rm(tmpPath, { force: true }).catch(() => {});
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}

async function tryInstagramCaptionExtraction(opts: {
  ai: GoogleGenAI;
  caption: string;
  canonicalUrl: string;
  language: string;
  warnings?: string[];
  requireCompleteShape?: boolean;
}) {
  const { ai, caption, canonicalUrl, language, warnings = [], requireCompleteShape = true } = opts;
  const textModel = getTextModel();
  const textResp = await ai.models.generateContent({
    model: textModel,
    contents: caption.slice(0, 25_000),
    config: {
      systemInstruction: buildTextSystemInstruction(language),
      responseMimeType: 'application/json',
      responseSchema: TEXT_RESPONSE_SCHEMA,
      temperature: 0.1
    }
  });
  const textJson = textResp.text?.trim();
  if (!textJson) return null;
  const parsedText = JSON.parse(textJson) as GeminiParsedRecipe;
  const normalized = normalizeGeminiRecipeOutput(parsedText, {
    sourceUrl: canonicalUrl,
    sourcePlatform: 'instagram',
    status: 'draft',
    language
  });
  const ingredientCount = normalized.recipe.ingredientGroups.reduce(
    (sum, g) => sum + g.items.length,
    0
  );
  if (requireCompleteShape && (ingredientCount < 2 || normalized.recipe.steps.length < 2)) {
    return null;
  }
  return {
    recipe: normalized.recipe,
    warnings,
    missingFields: normalized.missingFields,
    extractionSource: 'instagram_caption' as const,
    model: textModel
  };
}

export const importVideoRoutes = new Hono();

const videoRateLimit = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 30 });

importVideoRoutes.get('/status', requireImportAuth, (c) => {
  return c.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    youtubeApiConfigured: Boolean(process.env.YOUTUBE_API_KEY?.trim()),
    apifyConfigured: isApifyConfigured(),
    textModel: getTextModel(),
    videoModel: getVideoModel()
  });
});

importVideoRoutes.post('/url', requireImportAuth, videoRateLimit, async (c) => {
  let body: { url?: unknown; language?: unknown; forceVideo?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ code: 'INVALID_REQUEST', error: 'Invalid JSON request body.' }, 400);
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    return c.json({ code: 'INVALID_REQUEST', error: 'A video URL is required.' }, 400);
  }

  const language =
    typeof body.language === 'string' && body.language.trim() ? body.language.trim() : 'en';
  const forceVideo = body.forceVideo === true;
  const platform = detectUrlPlatform(rawUrl);

  if (platform === 'instagram') {
    if (!isApifyConfigured()) {
      return c.json(
        {
          code: 'INSTAGRAM_UPLOAD_REQUIRED',
          error:
            'Instagram blocks direct downloads. Save the Reel to your device and upload it, or paste the caption text.'
        },
        422
      );
    }

    const apiKey = resolveGeminiApiKey(c.req.header('x-gemini-api-key'));
    if (!apiKey) {
      return c.json(
        {
          code: 'GEMINI_NOT_CONFIGURED',
          error:
            'Gemini API key is not configured. Add GEMINI_API_KEY on the server or enter your own key in Settings.'
        },
        503
      );
    }

    const apifyResult = await fetchInstagramViaApify(rawUrl);
    if (apifyResult.status !== 'ok') {
      return c.json(
        {
          code: 'INSTAGRAM_UPLOAD_REQUIRED',
          error:
            'Could not load this Instagram post (it may be private or blocked). Upload the video file or paste the caption text.'
        },
        422
      );
    }

    const { data } = apifyResult;
    const ai = new GoogleGenAI({ apiKey });
    let groundingDescription: string | undefined;
    let triedCaptionComplete = false;

    if (!forceVideo && data.caption) {
      const completeness = assessDescriptionCompleteness(data.caption);
      if (completeness === 'complete' || (!data.videoUrl && data.caption.length >= 40)) {
        triedCaptionComplete = true;
        try {
          const payload = await tryInstagramCaptionExtraction({
            ai,
            caption: data.caption,
            canonicalUrl: data.canonicalUrl,
            language
          });
          if (payload) {
            return c.json(payload);
          }
        } catch (err) {
          console.warn('Instagram caption-first extraction failed; trying video:', err);
        }
      } else if (completeness === 'partial') {
        groundingDescription = `Instagram caption by @${data.ownerUsername || 'creator'}:\n${data.caption.slice(0, 4000)}`;
      }
    }

    if (data.videoUrl) {
      try {
        const { tmpPath, mimeType } = await downloadVideoToTempFile(
          data.videoUrl,
          MAX_VIDEO_UPLOAD_BYTES
        );
        const result = await runGeminiFileExtraction({
          ai,
          tmpPath,
          mimeType,
          language,
          sourceUrl: data.canonicalUrl,
          sourcePlatform: 'instagram',
          groundingDescription,
          extractionSource: 'gemini_video'
        });
        if (!result.ok) {
          return c.json({ code: result.code, error: result.error }, result.status);
        }
        return c.json(result.payload);
      } catch (err) {
        if (err instanceof Error && err.message === 'FILE_TOO_LARGE') {
          return c.json(
            {
              code: 'FILE_TOO_LARGE',
              error: 'This Instagram video exceeds the 30 MB limit for v1.'
            },
            413
          );
        }
        console.warn('Instagram video download failed:', err);
      }
    }

    if (!triedCaptionComplete && data.caption.length >= 40) {
      try {
        const fallbackPayload = await tryInstagramCaptionExtraction({
          ai,
          caption: data.caption,
          canonicalUrl: data.canonicalUrl,
          language,
          requireCompleteShape: false,
          warnings: [
            'Video download timed out, so this Draft was extracted from the Instagram caption. Review ingredients or upload the video to re-analyze.'
          ]
        });
        if (fallbackPayload) {
          return c.json(fallbackPayload);
        }
      } catch (err) {
        console.warn('Instagram caption fallback extraction failed:', err);
      }
    }

    return c.json(
      {
        code: 'INSTAGRAM_UPLOAD_REQUIRED',
        error:
          'Could not import this Instagram link. Upload the video file or paste the caption text.'
      },
      422
    );
  }

  const videoId = extractYouTubeVideoId(rawUrl);
  const canonicalUrl = canonicalizeYouTubeUrl(rawUrl);
  if (platform !== 'youtube' || !videoId || !canonicalUrl) {
    return c.json(
      {
        code: 'UNSUPPORTED_URL',
        error: 'Paste a public YouTube link, an Instagram Reel link, or upload a video file.'
      },
      400
    );
  }

  const apiKey = resolveGeminiApiKey(c.req.header('x-gemini-api-key'));
  if (!apiKey) {
    return c.json(
      {
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'Gemini API key is not configured. Add GEMINI_API_KEY on the server or enter your own key in Settings.'
      },
      503
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  let groundingDescription: string | undefined;

  if (!forceVideo) {
    const meta = await fetchYouTubeMetadata(videoId);
    if (meta.status === 'unavailable') {
      return c.json(
        {
          code: 'VIDEO_UNAVAILABLE',
          error:
            'This YouTube video is private, deleted, or unavailable. Try uploading the video file instead.'
        },
        422
      );
    }

    if (meta.status === 'ok' && meta.description) {
      const completeness = assessDescriptionCompleteness(meta.description);
      if (completeness === 'complete') {
        try {
          const textModel = getTextModel();
          const textInput = `Title: ${meta.title}\n\n${meta.description.slice(0, 25_000)}`;
          const textResp = await ai.models.generateContent({
            model: textModel,
            contents: textInput,
            config: {
              systemInstruction: buildTextSystemInstruction(language),
              responseMimeType: 'application/json',
              responseSchema: TEXT_RESPONSE_SCHEMA,
              temperature: 0.1
            }
          });
          const textJson = textResp.text?.trim();
          if (textJson) {
            const parsedText = JSON.parse(textJson) as GeminiParsedRecipe;
            const normalized = normalizeGeminiRecipeOutput(parsedText, {
              sourceUrl: canonicalUrl,
              sourcePlatform: 'youtube',
              status: 'draft',
              language
            });
            const ingredientCount = normalized.recipe.ingredientGroups.reduce(
              (sum, g) => sum + g.items.length,
              0
            );
            if (ingredientCount >= 2 && normalized.recipe.steps.length >= 2) {
              return c.json({
                recipe: normalized.recipe,
                warnings: [],
                missingFields: normalized.missingFields,
                extractionSource: 'youtube_description' as const,
                model: textModel
              });
            }
          }
        } catch (err) {
          console.warn('Description-first extraction failed; falling back to video:', err);
        }
      } else if (completeness === 'partial') {
        groundingDescription = `Video title: ${meta.title}\n\nCreator description:\n${meta.description.slice(0, 4000)}`;
      }
    }
  }

  try {
    const videoModel = getVideoModel();
    const response = await ai.models.generateContent({
      model: videoModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              fileData: {
                fileUri: canonicalUrl,
                mimeType: 'video/mp4'
              }
            },
            {
              text: 'Extract the recipe from this cooking video following the system instructions.'
            }
          ]
        }
      ],
      config: {
        systemInstruction: buildVideoSystemInstruction(language, groundingDescription),
        responseMimeType: 'application/json',
        responseSchema: VIDEO_RESPONSE_SCHEMA,
        temperature: 0.1
      }
    });

    const jsonText = response.text?.trim();
    if (!jsonText) {
      return c.json(
        {
          code: 'GEMINI_FAILED',
          error: 'Gemini returned an empty response for this video. Please try again.'
        },
        502
      );
    }

    const parsed = JSON.parse(jsonText) as GeminiParsedRecipe;
    if (parsed.isRecipe === false) {
      return c.json(
        {
          code: 'NOT_A_RECIPE',
          error:
            parsed.notRecipeReason?.trim() ||
            'This video does not appear to contain a cooking recipe.'
        },
        422
      );
    }

    const normalized = normalizeGeminiRecipeOutput(parsed, {
      sourceUrl: canonicalUrl,
      sourcePlatform: 'youtube',
      status: 'draft',
      language
    });

    return c.json({
      recipe: normalized.recipe,
      warnings: normalized.warnings,
      missingFields: normalized.missingFields,
      extractionSource: 'gemini_video' as const,
      model: videoModel
    });
  } catch (err) {
    console.error('Gemini YouTube video import failed:', err);
    const classified = classifyGeminiError(err);
    return c.json({ code: classified.code, error: classified.error }, classified.status);
  }
});

importVideoRoutes.post('/video', requireImportAuth, videoRateLimit, async (c) => {
  const apiKey = resolveGeminiApiKey(c.req.header('x-gemini-api-key'));
  if (!apiKey) {
    return c.json(
      {
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'Gemini API key is not configured. Add GEMINI_API_KEY on the server or enter your own key in Settings.'
      },
      503
    );
  }

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ code: 'INVALID_REQUEST', error: 'Invalid multipart upload request.' }, 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return c.json({ code: 'INVALID_REQUEST', error: 'A video file is required.' }, 400);
  }

  if (file.size === 0) {
    return c.json({ code: 'INVALID_REQUEST', error: 'The uploaded video file is empty.' }, 400);
  }

  if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
    return c.json(
      {
        code: 'FILE_TOO_LARGE',
        error: 'Video file exceeds the 30 MB upload limit for v1.'
      },
      413
    );
  }

  const mimeType = resolveVideoMimeType(file);
  if (!mimeType) {
    return c.json(
      {
        code: 'UNSUPPORTED_FILE',
        error: 'Unsupported video format. Please upload an .mp4, .mov, or .webm file.'
      },
      400
    );
  }

  const rawLanguage = formData.get('language');
  const language =
    typeof rawLanguage === 'string' && rawLanguage.trim() ? rawLanguage.trim() : 'en';
  const rawSourceUrl = formData.get('sourceUrl');
  const normalizedSourceUrl =
    typeof rawSourceUrl === 'string' && rawSourceUrl.trim()
      ? normalizeUploadedSourceUrl(rawSourceUrl.trim())
      : '';
  const rawPlatform = formData.get('sourcePlatform');
  const sourcePlatform =
    rawPlatform === 'instagram' || normalizedSourceUrl.includes('instagram.com')
      ? ('instagram' as const)
      : ('upload' as const);

  const ext = MIME_TO_EXT[mimeType] ?? '.mp4';
  const tmpPath = join(tmpdir(), `clipchef-upload-${randomUUID()}${ext}`);
  const ai = new GoogleGenAI({ apiKey });

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(tmpPath, buffer);
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => {});
    console.error('Failed to buffer uploaded video:', err);
    return c.json({ code: 'UPLOAD_FAILED', error: 'Could not read uploaded video file.' }, 500);
  }

  const result = await runGeminiFileExtraction({
    ai,
    tmpPath,
    mimeType,
    language,
    sourceUrl: normalizedSourceUrl,
    sourcePlatform,
    extractionSource: 'gemini_upload'
  });

  if (!result.ok) {
    return c.json({ code: result.code, error: result.error }, result.status);
  }
  return c.json(result.payload);
});
