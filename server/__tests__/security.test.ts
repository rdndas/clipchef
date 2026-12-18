import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeSourceUrl } from '../../src/domain/url.js';
import { isEmailAllowed } from '../auth.js';
import { encryptSession } from '../crypto.js';
import { createApp } from '../index.js';
import {
  createRateLimiter,
  isCookieSecretStrong,
  isSafeHttpUrl,
  isValidDriveId,
  sanitizeSourceUrl,
  validateInstagramVideoUrl
} from '../security.js';

const TEST_COOKIE_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('security helpers', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('isSafeHttpUrl and sanitizeSourceUrl block dangerous protocols and allow http/https', () => {
    expect(isSafeHttpUrl('https://youtube.com/watch?v=123')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:8080/recipe')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);

    expect(sanitizeSourceUrl('  https://example.com/recipe  ')).toBe('https://example.com/recipe');
    expect(sanitizeSourceUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSourceUrl('data:text/html,hi')).toBe('');
  });

  it('normalizeSourceUrl strips/rejects javascript: and data: URLs', () => {
    expect(normalizeSourceUrl('javascript:alert(1)')).toBe('');
    expect(normalizeSourceUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(normalizeSourceUrl('https://youtu.be/abc123?si=track')).toBe(
      'https://www.youtube.com/watch?v=abc123'
    );
  });

  it('isValidDriveId accepts valid Drive IDs and rejects query injection payloads', () => {
    expect(isValidDriveId('1aBcD_eFgHiJkLmNoPqRsTuVwXyZ012345')).toBe(true);
    expect(isValidDriveId("' or 1=1 --")).toBe(false);
    expect(isValidDriveId('short')).toBe(false);
    expect(isValidDriveId('../etc/passwd')).toBe(false);
  });

  it('validateInstagramVideoUrl blocks SSRF targets and non-HTTPS URLs, and allows Meta CDNs', () => {
    expect(() => validateInstagramVideoUrl('http://169.254.169.254/computeMetadata/v1/')).toThrow();
    expect(() => validateInstagramVideoUrl('https://metadata.google.internal/')).toThrow();
    expect(() => validateInstagramVideoUrl('https://localhost/video.mp4')).toThrow();
    expect(() => validateInstagramVideoUrl('http://scontent.cdninstagram.com/v.mp4')).toThrow();
    expect(() => validateInstagramVideoUrl('https://evil.com/video.mp4')).toThrow();

    const valid = validateInstagramVideoUrl(
      'https://scontent-iad3-1.cdninstagram.com/v/t50/video.mp4'
    );
    expect(valid.hostname).toBe('scontent-iad3-1.cdninstagram.com');
  });

  it('isCookieSecretStrong rejects placeholder and short secrets', () => {
    expect(isCookieSecretStrong('')).toBe(false);
    expect(isCookieSecretStrong('short-secret')).toBe(false);
    expect(isCookieSecretStrong('replace-with-a-random-32-char-secret')).toBe(false);
    expect(isCookieSecretStrong(TEST_COOKIE_SECRET)).toBe(true);
  });

  it('isEmailAllowed enforces ALLOWED_EMAILS case-insensitively and allows all when unset', () => {
    delete process.env.ALLOWED_EMAILS;
    expect(isEmailAllowed('anyone@example.com')).toBe(true);

    process.env.ALLOWED_EMAILS = 'Alice@Example.com, bob@example.com ';
    expect(isEmailAllowed('alice@example.com')).toBe(true);
    expect(isEmailAllowed('BOB@EXAMPLE.COM')).toBe(true);
    expect(isEmailAllowed('intruder@example.com')).toBe(false);
    expect(isEmailAllowed(null)).toBe(false);
  });
});

describe('app security middleware & routes', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    process.env.COOKIE_SECRET = TEST_COOKIE_SECRET;
    process.env.GOOGLE_REDIRECT_URI = 'https://clipchef.example.com/api/auth/callback';
    process.env.ALLOWED_EMAILS = 'chef@example.com';
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('returns security headers on /api/health', async () => {
    const app = createApp();
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('blocks unauthenticated requests to /api/import/* with 401 when OAuth is configured', async () => {
    const app = createApp();

    const statusRes = await app.request('/api/import/status');
    expect(statusRes.status).toBe(401);

    const textRes = await app.request('/api/import/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '1 cup flour' })
    });
    expect(textRes.status).toBe(401);

    const urlRes = await app.request('/api/import/url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })
    });
    expect(urlRes.status).toBe(401);

    const videoRes = await app.request('/api/import/video', {
      method: 'POST',
      body: new FormData()
    });
    expect(videoRes.status).toBe(401);
  });

  it('blocks unauthenticated requests to /api/import/* with 401 in production even when OAuth is unconfigured', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.COOKIE_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;

    const app = createApp();

    const statusRes = await app.request('/api/import/status');
    expect(statusRes.status).toBe(401);

    const textRes = await app.request('/api/import/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '1 cup flour' })
    });
    expect(textRes.status).toBe(401);
  });

  it('returns 413 for oversized JSON payload (> 1 MB) on /api/import/text', async () => {
    const app = createApp();
    const cookie = encryptSession(
      { refreshToken: 'refresh-tok', email: 'chef@example.com', name: 'Chef' },
      TEST_COOKIE_SECRET
    );
    const oversizedBody = JSON.stringify({ text: 'a'.repeat(1_100_000) });

    const res = await app.request('/api/import/text', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `clipchef_session=${cookie}`
      },
      body: oversizedBody
    });
    expect(res.status).toBe(413);
  });

  it('returns 400 for invalid folderId or fileId on /api/vault/* before calling Drive', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );

    const app = createApp();
    const cookie = encryptSession(
      { refreshToken: 'refresh-tok-drive-test', email: 'chef@example.com', name: 'Chef' },
      TEST_COOKIE_SECRET
    );

    const syncRes = await app.request("/api/vault/sync?folderId='or%201=1--", {
      headers: { Cookie: `clipchef_session=${cookie}` }
    });
    expect(syncRes.status).toBe(400);

    const fileRes = await app.request('/api/vault/files/bad!id', {
      headers: { Cookie: `clipchef_session=${cookie}` }
    });
    expect(fileRes.status).toBe(400);

    // Only token exchange should have been called, never Drive API
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://oauth2.googleapis.com/token');
  });

  it('rate limiter returns 429 once threshold is exceeded', async () => {
    const testApp = new Hono();
    testApp.post('/limited', createRateLimiter({ windowMs: 60_000, maxRequests: 2 }), (c) =>
      c.json({ ok: true })
    );

    const reqInit = { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.10' } };
    expect((await testApp.request('/limited', reqInit)).status).toBe(200);
    expect((await testApp.request('/limited', reqInit)).status).toBe(200);

    const blocked = await testApp.request('/limited', reqInit);
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as { code?: string };
    expect(body.code).toBe('RATE_LIMITED');
  });
});
