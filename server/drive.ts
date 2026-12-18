import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { getDriveAccessToken } from './auth.js';
import { isValidDriveId } from './security.js';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const VAULT_FOLDER_NAME = 'clipchef';

interface DriveFileMeta {
  id: string;
  name: string;
  md5Checksum?: string;
  modifiedTime?: string;
  trashed?: boolean;
  parents?: string[];
}

async function driveJson<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {})
    }
  });
  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`Drive API error (${res.status}): ${errText}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

async function ensureVaultFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `name = '${VAULT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const list = await driveJson<{ files: Array<{ id: string }> }>(
    `${DRIVE_API}/files?q=${query}&fields=files(id)&spaces=drive`,
    accessToken
  );

  if (list.files && list.files.length > 0) {
    return list.files[0].id;
  }

  const created = await driveJson<{ id: string }>(`${DRIVE_API}/files?fields=id`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: VAULT_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder'
    })
  });
  return created.id;
}

async function listVaultFiles(accessToken: string, folderId: string): Promise<DriveFileMeta[]> {
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const url = new URL(`${DRIVE_API}/files`);
    url.searchParams.set('q', `'${folderId}' in parents and trashed = false`);
    url.searchParams.set('fields', 'nextPageToken,files(id,name,md5Checksum,modifiedTime,trashed)');
    url.searchParams.set('pageSize', '200');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const data = await driveJson<{ nextPageToken?: string; files?: DriveFileMeta[] }>(
      url.toString(),
      accessToken
    );
    for (const f of data.files ?? []) {
      if (f.name.endsWith('.md')) files.push(f);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return files;
}

export const driveRoutes = new Hono();

driveRoutes.get('/sync', async (c) => {
  const accessToken = await getDriveAccessToken(c);
  if (!accessToken) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const incomingPageToken = c.req.query('pageToken');
  let folderId = c.req.query('folderId');
  if (folderId && !isValidDriveId(folderId)) {
    return c.json({ error: 'Invalid folderId' }, 400);
  }

  try {
    if (!folderId) {
      folderId = await ensureVaultFolder(accessToken);
    }

    if (!incomingPageToken) {
      const startTokenData = await driveJson<{ startPageToken: string }>(
        `${DRIVE_API}/changes/startPageToken?spaces=drive`,
        accessToken
      );
      const files = await listVaultFiles(accessToken, folderId);
      return c.json({
        mode: 'full',
        folderId,
        startPageToken: startTokenData.startPageToken,
        files
      });
    }

    const allChanges: Array<{ fileId: string; removed?: boolean; file?: DriveFileMeta }> = [];
    let currentToken = incomingPageToken;
    let newStartPageToken = incomingPageToken;

    while (currentToken) {
      const url = new URL(`${DRIVE_API}/changes`);
      url.searchParams.set('pageToken', currentToken);
      url.searchParams.set('spaces', 'drive');
      url.searchParams.set(
        'fields',
        'newStartPageToken,nextPageToken,changes(fileId,removed,file(id,name,parents,md5Checksum,modifiedTime,trashed))'
      );

      const page = await driveJson<{
        newStartPageToken?: string;
        nextPageToken?: string;
        changes?: Array<{ fileId: string; removed?: boolean; file?: DriveFileMeta }>;
      }>(url.toString(), accessToken);

      for (const ch of page.changes ?? []) {
        const isMarkdownInVault =
          ch.file?.name?.endsWith('.md') &&
          (!ch.file.parents || ch.file.parents.includes(folderId));
        if (ch.removed || ch.file?.trashed || isMarkdownInVault) {
          allChanges.push(ch);
        }
      }

      if (page.nextPageToken) {
        currentToken = page.nextPageToken;
      } else {
        newStartPageToken = page.newStartPageToken ?? currentToken;
        currentToken = '';
      }
    }

    return c.json({
      mode: 'incremental',
      folderId,
      startPageToken: newStartPageToken,
      changes: allChanges
    });
  } catch (err) {
    console.error('Drive sync failed:', err);
    const status = (err as { status?: number }).status ?? 500;
    return c.json(
      { error: status === 410 ? 'Sync token expired.' : 'Failed to sync with Google Drive.' },
      status === 410 ? 410 : 500
    );
  }
});

driveRoutes.get('/files/:fileId', async (c) => {
  const accessToken = await getDriveAccessToken(c);
  if (!accessToken) return c.json({ error: 'Unauthorized' }, 401);

  const fileId = c.req.param('fileId');
  if (!isValidDriveId(fileId)) return c.json({ error: 'Invalid fileId' }, 400);
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    return c.json({ error: 'Failed to read Drive file' }, res.status as 404 | 500);
  }
  const text = await res.text();
  return c.text(text);
});

driveRoutes.post('/files', async (c) => {
  const accessToken = await getDriveAccessToken(c);
  if (!accessToken) return c.json({ error: 'Unauthorized' }, 401);

  const body = (await c.req.json()) as {
    fileName?: string;
    content?: string;
    folderId?: string;
  };
  if (!body.fileName || typeof body.content !== 'string') {
    return c.json({ error: 'Missing fileName or content' }, 400);
  }
  if (body.folderId && !isValidDriveId(body.folderId)) {
    return c.json({ error: 'Invalid folderId' }, 400);
  }

  const folderId = body.folderId || (await ensureVaultFolder(accessToken));
  const boundary = `clipchef_${randomUUID()}`;
  const metadata = JSON.stringify({
    name: body.fileName,
    mimeType: 'text/markdown',
    parents: [folderId]
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: text/markdown; charset=UTF-8',
    '',
    body.content,
    `--${boundary}--`
  ].join('\r\n');

  const created = await driveJson<DriveFileMeta>(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,md5Checksum,modifiedTime`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body: multipartBody
    }
  );

  return c.json({ file: created, folderId }, 201);
});

driveRoutes.put('/files/:fileId', async (c) => {
  const accessToken = await getDriveAccessToken(c);
  if (!accessToken) return c.json({ error: 'Unauthorized' }, 401);

  const fileId = c.req.param('fileId');
  if (!isValidDriveId(fileId)) return c.json({ error: 'Invalid fileId' }, 400);
  const body = (await c.req.json()) as { content?: string };
  if (typeof body.content !== 'string') {
    return c.json({ error: 'Missing content' }, 400);
  }

  const updated = await driveJson<DriveFileMeta>(
    `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,md5Checksum,modifiedTime`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'text/markdown; charset=UTF-8' },
      body: body.content
    }
  );

  return c.json({ file: updated });
});

driveRoutes.delete('/files/:fileId', async (c) => {
  const accessToken = await getDriveAccessToken(c);
  if (!accessToken) return c.json({ error: 'Unauthorized' }, 401);

  const fileId = c.req.param('fileId');
  if (!isValidDriveId(fileId)) return c.json({ error: 'Invalid fileId' }, 400);
  await driveJson(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, accessToken, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true })
  });

  return c.json({ ok: true });
});
