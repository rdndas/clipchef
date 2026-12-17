export type DescriptionCompleteness = 'complete' | 'partial' | 'none';

export type YouTubeMetadataResult =
  | { status: 'ok'; title: string; description: string; channelTitle: string }
  | { status: 'unavailable' }
  | { status: 'skipped' };

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    return parts[0] || null;
  }

  if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (parts[0] === 'shorts' && parts[1]) {
      return parts[1];
    }
    if (parts[0] === 'watch') {
      const v = parsed.searchParams.get('v')?.trim();
      return v || null;
    }
    if (parts[0] === 'embed' && parts[1]) {
      return parts[1];
    }
  }

  return null;
}

export function canonicalizeYouTubeUrl(rawUrl: string): string | null {
  const id = extractYouTubeVideoId(rawUrl);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

const INGREDIENTS_HEADING_RE =
  /^(?:#{1,4}\s*)?(?:ingredients?(?:\s+(?:used|needed|required))?(?:\s+are)?|what you(?:'ll)? need|for the\s+[^:]+)\s*[:-]?$/i;
const STEPS_HEADING_RE = /^(?:#{1,4}\s*)?(?:instructions?|method|directions?|steps?|how to make|preparation|procedure)\s*[:-]?$/i;
const MEASUREMENT_LINE_RE =
  /(?:^|[\s:-])(?:\d+(?:\s*[-–]\s*\d+)?(?:\.\d+)?|\d+\/\d+|[¼½¾⅓⅔⅛⅜⅝⅞])\s*(?:g|gm|gms|grams?|kg|ml|l|oz|lb|lbs|cup|cups|tbsp|tsp|cloves?|pieces?|pcs|pinch|slices?|cans?|bunch|handful|inch|medium|small|large)\b/i;
const NUMBERED_STEP_RE = /^\d+[.)]\s+\S/;
const TIMESTAMP_LINE_RE = /^\d{1,2}:\d{2}(?::\d{2})?\s+/;
const PROMO_LINE_RE = /^(?:subscribe|follow me|business inquiries|music:|gear:|camera:|my cookbook|shop|affiliate)/i;

function cleanDescriptionLines(description: string): string[] {
  return description
    .split(/\r?\n/)
    .map((line) => line.replace(/https?:\/\/\S+/g, '').trim())
    .filter((line) => {
      if (!line) return false;
      if (line.startsWith('#')) return false;
      if (TIMESTAMP_LINE_RE.test(line)) return false;
      if (PROMO_LINE_RE.test(line)) return false;
      return true;
    });
}

/**
 * Assess whether a YouTube video's description contains a complete recipe,
 * partial recipe context (e.g. ingredients only), or no recipe info.
 */
export function assessDescriptionCompleteness(description: string): DescriptionCompleteness {
  const lines = cleanDescriptionLines(description);
  if (lines.length === 0) return 'none';

  let hasIngredientsHeading = false;
  let hasStepsHeading = false;
  let ingredientLikeLines = 0;
  let numberedStepLines = 0;

  for (const line of lines) {
    if (INGREDIENTS_HEADING_RE.test(line)) hasIngredientsHeading = true;
    if (STEPS_HEADING_RE.test(line)) hasStepsHeading = true;
    if (MEASUREMENT_LINE_RE.test(line) || /^[-•*]\s+\S/.test(line)) {
      ingredientLikeLines += 1;
    }
    if (NUMBERED_STEP_RE.test(line)) {
      numberedStepLines += 1;
    }
  }

  const hasIngredients = hasIngredientsHeading ? ingredientLikeLines >= 2 : ingredientLikeLines >= 3;
  const hasSteps = hasStepsHeading
    ? numberedStepLines >= 2 || lines.length >= ingredientLikeLines + 4
    : numberedStepLines >= 2;

  if (hasIngredients && hasSteps) {
    return 'complete';
  }

  const totalChars = lines.join(' ').length;
  if (totalChars >= 25) {
    return 'partial';
  }

  return 'none';
}

export async function fetchYouTubeMetadata(videoId: string): Promise<YouTubeMetadataResult> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    return { status: 'skipped' };
  }

  try {
    const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(
      videoId
    )}&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) {
      console.warn(`YouTube Data API returned HTTP ${res.status}; falling back to video.`);
      return { status: 'skipped' };
    }

    const data = (await res.json()) as {
      items?: Array<{
        snippet?: {
          title?: string;
          description?: string;
          channelTitle?: string;
        };
      }>;
    };

    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) {
      return { status: 'unavailable' };
    }

    const snippet = items[0]?.snippet;
    return {
      status: 'ok',
      title: snippet?.title?.trim() || '',
      description: snippet?.description?.trim() || '',
      channelTitle: snippet?.channelTitle?.trim() || ''
    };
  } catch (err) {
    console.warn('YouTube Data API lookup failed; falling back to video:', err);
    return { status: 'skipped' };
  }
}
