export const SHARE_CACHE_NAME = 'clipchef-share-target-v1';
export const SHARE_VIDEO_CACHE_KEY = '/__shared-video__';

/**
 * Extract the first HTTP/HTTPS URL from Web Share Target / Apple Shortcut query parameters.
 * Checks `url` first, then scans `text` and `title` (since Android Share often puts the link inside `text`).
 */
export function extractSharedUrl(params: URLSearchParams): string | null {
  const candidates = [params.get('url'), params.get('text'), params.get('title')];
  for (const raw of candidates) {
    if (!raw) continue;
    const match = raw.match(/https?:\/\/[^\s"'<>]+/i);
    if (match) {
      return match[0].replace(/[),.;!?]+$/, '');
    }
  }
  return null;
}

/**
 * Retrieve and delete a video file temporarily cached by the Service Worker during a POST /share.
 */
export async function consumeSharedVideoFile(): Promise<{
  file: File;
  sourceUrl?: string;
} | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const response = await cache.match(SHARE_VIDEO_CACHE_KEY);
    if (!response) return null;

    const blob = await response.blob();
    const fileName = response.headers.get('X-Share-Filename') || 'shared-recipe.mp4';
    const contentType = response.headers.get('Content-Type') || blob.type || 'video/mp4';
    const sourceUrl = response.headers.get('X-Share-Source-Url') || undefined;

    await cache.delete(SHARE_VIDEO_CACHE_KEY);

    if (blob.size === 0) return null;
    const file = new File([blob], fileName, { type: contentType });
    return { file, sourceUrl };
  } catch {
    return null;
  }
}
