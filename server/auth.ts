import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { decryptSession, encryptSession, hashToken, type SessionPayload } from './crypto.js';
import { isCookieSecretStrong } from './security.js';

const SESSION_COOKIE = 'clipchef_session';
const STATE_COOKIE = 'clipchef_oauth_state';
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const accessTokenCache = new Map<string, { accessToken: string; expiresAt: number }>();

function getAllowedEmails(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS?.trim() ?? '';
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isEmailAllowed(email?: string | null): boolean {
  const allowed = getAllowedEmails();
  if (allowed.size === 0) return true;
  if (!email) return false;
  return allowed.has(email.trim().toLowerCase());
}

function getEnvConfig(c?: Context) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const cookieSecret = process.env.COOKIE_SECRET?.trim() ?? '';
  let redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ?? '';
  if (!redirectUri && c && process.env.NODE_ENV !== 'production') {
    const url = new URL(c.req.url);
    redirectUri = `${url.origin}/api/auth/callback`;
  }
  return { clientId, clientSecret, cookieSecret, redirectUri };
}

export function isOAuthConfigured(): boolean {
  const { clientId, clientSecret, cookieSecret, redirectUri } = getEnvConfig();
  if (!clientId || !clientSecret || !cookieSecret) return false;
  if (process.env.NODE_ENV === 'production') {
    return isCookieSecretStrong(cookieSecret) && Boolean(redirectUri);
  }
  return true;
}

function isSecureCookie(c: Context): boolean {
  const proto = c.req.header('x-forwarded-proto') || new URL(c.req.url).protocol.replace(':', '');
  return process.env.NODE_ENV === 'production' && proto === 'https';
}

export function getAuthenticatedSession(c: Context): SessionPayload | null {
  if (!isOAuthConfigured()) return null;
  const { cookieSecret } = getEnvConfig(c);
  const sessionCookie = getCookie(c, SESSION_COOKIE);
  if (!sessionCookie) return null;
  const session = decryptSession(sessionCookie, cookieSecret);
  if (!session || !isEmailAllowed(session.email)) return null;
  return session;
}

function setCachedAccessToken(cacheKey: string, accessToken: string, expiresIn?: number): void {
  const now = Date.now();
  if (accessTokenCache.size >= 500) {
    for (const [k, v] of accessTokenCache.entries()) {
      if (v.expiresAt <= now) {
        accessTokenCache.delete(k);
      }
    }
    if (accessTokenCache.size >= 500) {
      accessTokenCache.clear();
    }
  }
  accessTokenCache.set(cacheKey, {
    accessToken,
    expiresAt: now + (expiresIn ?? 3600) * 1000
  });
}

export const requireImportAuth: MiddlewareHandler = async (c, next) => {
  if (process.env.NODE_ENV === 'production' || isOAuthConfigured()) {
    const session = getAuthenticatedSession(c);
    if (!session) {
      return c.json(
        {
          code: 'UNAUTHORIZED',
          error: 'Sign in with an authorized Google account to use recipe import.'
        },
        401
      );
    }
    c.set('authEmail', session.email);
  }
  await next();
};

export async function getDriveAccessToken(c: Context): Promise<string | null> {
  const { clientId, clientSecret } = getEnvConfig(c);
  if (!clientId || !clientSecret) return null;

  const session = getAuthenticatedSession(c);
  if (!session) return null;

  const cacheKey = hashToken(session.refreshToken);
  const cached = accessTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.accessToken;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: 'refresh_token'
    })
  });

  if (!res.ok) {
    accessTokenCache.delete(cacheKey);
    return null;
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;

  setCachedAccessToken(cacheKey, data.access_token, data.expires_in);

  return data.access_token;
}

export const authRoutes = new Hono();

authRoutes.get('/status', (c) => {
  const configured = isOAuthConfigured();
  if (!configured) {
    return c.json({ configured: false, authenticated: false, user: null });
  }

  const session = getAuthenticatedSession(c);

  if (!session) {
    return c.json({ configured: true, authenticated: false, user: null });
  }

  return c.json({
    configured: true,
    authenticated: true,
    user: {
      email: session.email,
      name: session.name,
      picture: session.picture
    }
  });
});

authRoutes.get('/google', (c) => {
  const { clientId, clientSecret, cookieSecret, redirectUri } = getEnvConfig(c);
  if (!clientId || !clientSecret || !cookieSecret) {
    return c.json(
      { error: 'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and COOKIE_SECRET.' },
      503
    );
  }

  const state = randomBytes(16).toString('hex');
  setCookie(c, STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecureCookie(c),
    path: '/',
    maxAge: 600
  });

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', `${DRIVE_FILE_SCOPE} openid email profile`);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);

  return c.redirect(authUrl.toString());
});

authRoutes.get('/callback', async (c) => {
  const { clientId, clientSecret, cookieSecret, redirectUri } = getEnvConfig(c);
  if (!clientId || !clientSecret || !cookieSecret) {
    return c.redirect('/?authError=unconfigured');
  }

  const error = c.req.query('error');
  if (error) {
    return c.redirect(`/?authError=${encodeURIComponent(error)}`);
  }

  const code = c.req.query('code');
  const state = c.req.query('state');
  const expectedState = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, { path: '/' });

  const stateBuf = state ? Buffer.from(state, 'utf8') : null;
  const expectedBuf = expectedState ? Buffer.from(expectedState, 'utf8') : null;
  const statesMatch =
    Boolean(stateBuf && expectedBuf && stateBuf.length === expectedBuf.length) &&
    timingSafeEqual(stateBuf!, expectedBuf!);

  if (!code || !statesMatch) {
    return c.redirect('/?authError=invalid_state');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    })
  });

  if (!tokenRes.ok) {
    return c.redirect('/?authError=token_exchange_failed');
  }

  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };

  if (!tokens.access_token || !tokens.refresh_token) {
    return c.redirect('/?authError=missing_refresh_token');
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` }
  });
  const profile = userRes.ok
    ? ((await userRes.json()) as { email?: string; name?: string; picture?: string })
    : {};

  if (!isEmailAllowed(profile.email)) {
    return c.redirect('/?authError=not_allowed');
  }

  const encrypted = encryptSession(
    {
      refreshToken: tokens.refresh_token,
      email: profile.email ?? 'Google Drive User',
      name: profile.name ?? 'Chef',
      picture: profile.picture
    },
    cookieSecret
  );

  setCachedAccessToken(hashToken(tokens.refresh_token), tokens.access_token, tokens.expires_in);

  setCookie(c, SESSION_COOKIE, encrypted, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecureCookie(c),
    path: '/',
    maxAge: 60 * 60 * 24 * 180
  });

  return c.redirect('/');
});

authRoutes.post('/logout', (c) => {
  const { cookieSecret } = getEnvConfig(c);
  const sessionCookie = getCookie(c, SESSION_COOKIE);
  if (sessionCookie && cookieSecret) {
    const session = decryptSession(sessionCookie, cookieSecret);
    if (session?.refreshToken) {
      accessTokenCache.delete(hashToken(session.refreshToken));
    }
  }
  deleteCookie(c, SESSION_COOKIE, {
    path: '/',
    secure: isSecureCookie(c),
    httpOnly: true,
    sameSite: 'Lax'
  });
  return c.json({ ok: true });
});
