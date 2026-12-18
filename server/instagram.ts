import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateInstagramVideoUrl } from './security.js';

export interface InstagramPostData {
  caption: string;
  videoUrl: string | null;
  ownerUsername: string;
  type: string;
  canonicalUrl: string;
}

export type ApifyInstagramResult =
  | { status: 'not_configured' }
  | { status: 'unavailable'; reason: string }
  | { status: 'ok'; data: InstagramPostData };

export function isApifyConfigured(): boolean {
  return Boolean(process.env.APIFY_API_TOKEN?.trim());
}

export function canonicalizeInstagramUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'instagram.com' && host !== 'm.instagram.com') {
    return null;
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  if ((parts[0] === 'reel' || parts[0] === 'reels' || parts[0] === 'p') && parts[1]) {
    const kind = parts[0] === 'reels' ? 'reel' : parts[0];
    return `https://www.instagram.com/${kind}/${parts[1]}/`;
  }

  return null;
}

interface ApifyDatasetItem {
  caption?: string;
  videoUrl?: string;
  ownerUsername?: string;
  type?: string;
  error?: string;
  errorDescription?: string;
  childPosts?: Array<{ videoUrl?: string }>;
}

export async function fetchInstagramViaApify(rawUrl: string): Promise<ApifyInstagramResult> {
  const token = process.env.APIFY_API_TOKEN?.trim();
  if (!token) {
    return { status: 'not_configured' };
  }

  const canonicalUrl = canonicalizeInstagramUrl(rawUrl);
  if (!canonicalUrl) {
    return { status: 'unavailable', reason: 'Invalid Instagram post or Reel URL.' };
  }

  const actor = process.env.APIFY_INSTAGRAM_ACTOR?.trim() || 'apify~instagram-scraper';
  const endpoint = `https://api.apify.com/v2/actors/${actor}/run-sync-get-dataset-items?timeout=60`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        directUrls: [canonicalUrl],
        resultsType: 'posts',
        resultsLimit: 1
      }),
      signal: AbortSignal.timeout(65_000)
    });

    if (!res.ok) {
      return {
        status: 'unavailable',
        reason: `Apify returned HTTP ${res.status}.`
      };
    }

    const items = (await res.json()) as ApifyDatasetItem[];
    if (!Array.isArray(items) || items.length === 0) {
      return {
        status: 'unavailable',
        reason: 'No post data returned (the post may be private or deleted).'
      };
    }

    const item = items[0];
    if (item.error || item.errorDescription) {
      return {
        status: 'unavailable',
        reason: item.errorDescription || item.error || 'Post unavailable.'
      };
    }

    const directVideoUrl =
      item.videoUrl?.trim() ||
      item.childPosts?.find((child) => typeof child?.videoUrl === 'string' && child.videoUrl.trim())
        ?.videoUrl?.trim() ||
      null;

    return {
      status: 'ok',
      data: {
        caption: typeof item.caption === 'string' ? item.caption.trim() : '',
        videoUrl: directVideoUrl,
        ownerUsername: typeof item.ownerUsername === 'string' ? item.ownerUsername.trim() : '',
        type: typeof item.type === 'string' ? item.type.trim() : '',
        canonicalUrl
      }
    };
  } catch (err) {
    console.warn('Apify Instagram fetch failed:', err);
    return {
      status: 'unavailable',
      reason: 'Could not reach Apify to fetch this Instagram post.'
    };
  }
}

export async function downloadVideoToTempFile(
  videoUrl: string,
  maxBytes: number
): Promise<{ tmpPath: string; mimeType: string }> {
  let currentUrl = validateInstagramVideoUrl(videoUrl).toString();
  let res: Response | null = null;

  for (let redirects = 0; redirects <= 3; redirects += 1) {
    res = await fetch(currentUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://www.instagram.com/',
        Accept: 'video/mp4,video/*;q=0.9,*/*;q=0.8'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(90_000)
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      if (!location || redirects === 3) {
        throw new Error('Too many or invalid redirects while downloading Instagram video.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateInstagramVideoUrl(nextUrl).toString();
      continue;
    }
    break;
  }

  if (!res || !res.ok) {
    throw new Error(`Failed to download Instagram video (${res?.status ?? 'unknown'}).`);
  }

  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error('FILE_TOO_LARGE');
    }
  }

  let buffer: Buffer;
  if (res.body) {
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const reader = res.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new Error('FILE_TOO_LARGE');
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    buffer = Buffer.concat(chunks, totalBytes);
  } else {
    buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > maxBytes) {
      throw new Error('FILE_TOO_LARGE');
    }
  }

  const rawContentType = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || '';
  const mimeType = rawContentType.startsWith('video/') ? rawContentType : 'video/mp4';
  const tmpPath = join(tmpdir(), `clipchef-ig-${randomUUID()}.mp4`);
  await writeFile(tmpPath, buffer);

  return { tmpPath, mimeType };
}
