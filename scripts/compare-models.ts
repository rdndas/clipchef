import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  type GeminiParsedRecipe,
  VIDEO_RESPONSE_SCHEMA,
  buildVideoSystemInstruction
} from '../server/geminiRecipe.js';
import { canonicalizeYouTubeUrl } from '../server/youtube.js';

function loadDotEnv() {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  loadDotEnv();
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--'));
  const modelsArg = args.find((a) => a.startsWith('--models='));

  if (!target) {
    console.error(
      'Usage: npm run compare-models -- <youtube-url-or-local-video> [--models=gemini-3.8-flash,gemini-3.5-flash-lite]'
    );
    process.exit(1);
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Missing GEMINI_API_KEY in environment or .env file.');
    process.exit(1);
  }

  const models = modelsArg
    ? modelsArg
        .slice('--models='.length)
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
    : ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

  const ai = new GoogleGenAI({ apiKey });
  const youtubeUrl = canonicalizeYouTubeUrl(target);
  let fileUri: string;
  let mimeType = 'video/mp4';
  let uploadedName: string | undefined;

  if (youtubeUrl) {
    fileUri = youtubeUrl;
    console.log(`Testing YouTube URL: ${youtubeUrl}`);
  } else {
    const resolvedPath = resolve(process.cwd(), target);
    if (!existsSync(resolvedPath)) {
      console.error(`File not found: ${resolvedPath}`);
      process.exit(1);
    }
    const ext = extname(resolvedPath).toLowerCase();
    if (ext === '.mov') mimeType = 'video/quicktime';
    else if (ext === '.webm') mimeType = 'video/webm';

    console.log(`Uploading local video to Gemini File API: ${resolvedPath}`);
    const uploaded = await ai.files.upload({ file: resolvedPath, config: { mimeType } });
    uploadedName = uploaded.name;
    let active = uploaded;
    while (active.state === 'PROCESSING') {
      await sleep(2000);
      active = await ai.files.get({ name: uploadedName as string });
    }
    if (active.state === 'FAILED' || !active.uri) {
      console.error('Gemini failed to process the uploaded video.');
      process.exit(1);
    }
    fileUri = active.uri;
    mimeType = active.mimeType || mimeType;
  }

  console.log(`Models: ${models.join(', ')}\n`);

  const rows: Array<Record<string, string | number | boolean>> = [];

  try {
    for (const model of models) {
      const start = Date.now();
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { fileData: { fileUri, mimeType } },
                { text: 'Extract the recipe from this cooking video following the system instructions.' }
              ]
            }
          ],
          config: {
            systemInstruction: buildVideoSystemInstruction('en'),
            responseMimeType: 'application/json',
            responseSchema: VIDEO_RESPONSE_SCHEMA,
            temperature: 0.1
          }
        });

        const latencySec = ((Date.now() - start) / 1000).toFixed(2);
        const parsed = JSON.parse(res.text || '{}') as GeminiParsedRecipe;
        const ingCount = Array.isArray(parsed.ingredientGroups)
          ? parsed.ingredientGroups.reduce((s, g) => s + (g.items?.length ?? 0), 0)
          : 0;
        const stepsCount = Array.isArray(parsed.steps) ? parsed.steps.length : 0;
        const warningsCount = Array.isArray(parsed.warnings) ? parsed.warnings.length : 0;

        rows.push({
          Model: model,
          'Latency (s)': latencySec,
          'In Tokens': res.usageMetadata?.promptTokenCount ?? '-',
          'Out Tokens': res.usageMetadata?.candidatesTokenCount ?? '-',
          isRecipe: parsed.isRecipe ?? true,
          Ingredients: ingCount,
          Steps: stepsCount,
          Warnings: warningsCount,
          Title: (parsed.title || '').slice(0, 36)
        });
      } catch (err) {
        const latencySec = ((Date.now() - start) / 1000).toFixed(2);
        rows.push({
          Model: model,
          'Latency (s)': latencySec,
          'In Tokens': '-',
          'Out Tokens': '-',
          isRecipe: false,
          Ingredients: 0,
          Steps: 0,
          Warnings: 0,
          Title: `ERROR: ${(err as Error).message.slice(0, 40)}`
        });
      }
    }
  } finally {
    if (uploadedName) {
      await ai.files.delete({ name: uploadedName }).catch(() => {});
    }
  }

  console.table(rows);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
