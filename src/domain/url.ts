import type { SourcePlatform } from './types.ts';

const TRACKING_PARAMS = new Set([
  'igsh',
  'igshid',
  'si',
  'fbclid',
  'feature',
  'pp',
  'ref',
  's'
]);

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Normalize a video source URL for reliable duplicate detection:
 * - Strips tracking params (utm_*, igsh, si, fbclid, etc.)
 * - Canonicalizes YouTube shorts / youtu.be / mobile links to youtube.com/watch?v=<id>
 * - Canonicalizes Instagram reel/post URLs
 */
export function normalizeSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return '';
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

  // Canonicalize YouTube
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    if (id) return `https://www.youtube.com/watch?v=${id}`;
  }

  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts[0] === 'shorts' && parts[1]) {
      return `https://www.youtube.com/watch?v=${parts[1]}`;
    }
    if (parts[0] === 'watch') {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/watch?v=${v}`;
    }
  }

  // Canonicalize Instagram
  if (host === 'instagram.com' || host === 'm.instagram.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'reel' || parts[0] === 'reels' || parts[0] === 'p') && parts[1]) {
      const kind = parts[0] === 'reels' ? 'reel' : parts[0];
      return `https://www.instagram.com/${kind}/${parts[1]}/`;
    }
  }

  // Strip tracking params for any other URL
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (key.startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hash = '';

  return parsed.toString();
}

export function detectSourcePlatform(rawUrl: string): SourcePlatform {
  const trimmed = rawUrl.trim().toLowerCase();
  if (!trimmed) return 'upload';
  if (trimmed.includes('youtube.com') || trimmed.includes('youtu.be')) return 'youtube';
  if (trimmed.includes('instagram.com') || trimmed.includes('instagr.am')) return 'instagram';
  return 'upload';
}

export function slugifyRecipeFilename(title: string, existingFileNames: string[] = []): string {
  const baseSlug =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled-recipe';

  const existingSet = new Set(existingFileNames.map((f) => f.toLowerCase()));
  let candidate = `${baseSlug}.md`;
  let counter = 2;

  while (existingSet.has(candidate.toLowerCase())) {
    candidate = `${baseSlug}-${counter}.md`;
    counter += 1;
  }

  return candidate;
}
