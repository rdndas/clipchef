import type { Context, MiddlewareHandler } from 'hono';

const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,128}$/;
const IPV4_LITERAL_RE = /^\d+\.\d+\.\d+\.\d+$/;
const PLACEHOLDER_COOKIE_SECRET = 'replace-with-a-random-32-char-secret';
const INSTAGRAM_CDN_DOMAINS = ['cdninstagram.com', 'fbcdn.net', 'instagram.com'];

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) {
    return '';
  }
  return trimmed;
}

export function isValidDriveId(id: string): boolean {
  return DRIVE_ID_RE.test(id);
}

export function isCookieSecretStrong(secret: string): boolean {
  if (!secret || secret.length < 32) return false;
  if (secret === PLACEHOLDER_COOKIE_SECRET) return false;
  return true;
}

export function validateInstagramVideoUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('INVALID_VIDEO_URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('INVALID_VIDEO_URL');
  }
  if (parsed.username || parsed.password) {
    throw new Error('INVALID_VIDEO_URL');
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host || IPV4_LITERAL_RE.test(host) || host.includes(':')) {
    throw new Error('INVALID_VIDEO_URL');
  }

  const isAllowedDomain = INSTAGRAM_CDN_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  if (!isAllowedDomain) {
    throw new Error('INVALID_VIDEO_URL');
  }

  return parsed;
}

export function createRateLimiter(opts: {
  windowMs: number;
  maxRequests: number;
}): MiddlewareHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return async (c: Context, next) => {
    const now = Date.now();

    if (hits.size >= 5000) {
      for (const [k, v] of hits.entries()) {
        if (v.resetAt <= now) {
          hits.delete(k);
        }
      }
      if (hits.size >= 5000) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) {
          hits.delete(oldestKey);
        }
      }
    }

    const authEmail = c.get('authEmail') as string | undefined;
    const forwardedFor = c.req.header('x-forwarded-for');
    const ip = forwardedFor ? forwardedFor.split(',')[0]?.trim() : '';
    const key = authEmail || ip || 'local';

    const existing = hits.get(key);
    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + opts.windowMs });
    } else {
      existing.count += 1;
      if (existing.count > opts.maxRequests) {
        return c.json(
          {
            code: 'RATE_LIMITED',
            error: 'Too many requests. Please wait a moment and try again.'
          },
          429
        );
      }
    }

    await next();
  };
}
