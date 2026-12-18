import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { authRoutes } from './auth.js';
import { driveRoutes } from './drive.js';
import { importTextRoutes } from './importText.js';
import { importVideoRoutes } from './importVideo.js';

function loadLocalEnv(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

export function createApp(): Hono {
  const app = new Hono();

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"]
      },
      xFrameOptions: 'DENY',
      xContentTypeOptions: 'nosniff',
      referrerPolicy: 'strict-origin-when-cross-origin'
    })
  );

  const jsonBodyLimit = bodyLimit({
    maxSize: 1 * 1024 * 1024,
    onError: (c) => c.json({ error: 'Request payload too large.' }, 413)
  });

  app.use(
    '/api/import/video',
    bodyLimit({
      maxSize: 32 * 1024 * 1024,
      onError: (c) =>
        c.json(
          { code: 'FILE_TOO_LARGE', error: 'Video file exceeds the 30 MB upload limit for v1.' },
          413
        )
    })
  );
  app.use('/api/import/text', jsonBodyLimit);
  app.use('/api/import/url', jsonBodyLimit);
  app.use('/api/vault/*', jsonBodyLimit);
  app.use('/api/auth/*', jsonBodyLimit);

  app.get('/api/health', (c) => c.json({ status: 'ok', service: 'clipchef' }));
  app.route('/api/auth', authRoutes);
  app.route('/api/vault', driveRoutes);
  app.route('/api/import', importTextRoutes);
  app.route('/api/import', importVideoRoutes);

  const clientDistDir = resolve(process.cwd(), 'dist/client');
  if (existsSync(clientDistDir)) {
    app.use('/*', serveStatic({ root: './dist/client' }));
    app.get('*', (c) => {
      const indexPath = join(clientDistDir, 'index.html');
      const html = readFileSync(indexPath, 'utf8');
      return c.html(html);
    });
  }

  return app;
}

const app = createApp();
const port = Number(process.env.PORT ?? 8080);

if (!process.env.VITEST) {
  serve({ fetch: app.fetch, port }, (info) => {
    console.log(`ClipChef server listening on http://localhost:${info.port}`);
  });
}
