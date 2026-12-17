import { DEMO_SEEDS } from '../domain/demoRecipes.ts';
import { parseRecipeMarkdown, serializeRecipeMarkdown } from '../domain/markdown.ts';
import type { Recipe, VaultRecipeRecord } from '../domain/types.ts';
import { slugifyRecipeFilename } from '../domain/url.ts';
import {
  clearRecipes,
  deleteRecipeLocal,
  getAllRecipes,
  getMeta,
  putRecipe,
  setMeta
} from './db.ts';

function computeQuickHash(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export async function seedDemoRecipes(forceReset = false): Promise<VaultRecipeRecord[]> {
  const existing = await getAllRecipes();
  if (!forceReset && existing.length > 0 && existing.every((r) => r.source === 'demo')) {
    return existing;
  }

  await clearRecipes();
  const now = new Date().toISOString();
  const seeded: VaultRecipeRecord[] = DEMO_SEEDS.map((seed) => ({
    id: seed.id,
    fileName: seed.fileName,
    md5Checksum: computeQuickHash(seed.markdown),
    modifiedTime: now,
    rawMarkdown: seed.markdown,
    recipe: parseRecipeMarkdown(seed.markdown),
    source: 'demo'
  }));

  for (const rec of seeded) {
    await putRecipe(rec);
  }

  await setMeta('appMode', 'demo');
  await setMeta('lastSyncedAt', now);
  return seeded;
}

interface DriveFileSummary {
  id: string;
  name: string;
  md5Checksum?: string;
  modifiedTime?: string;
  trashed?: boolean;
}

interface SyncResponse {
  mode: 'full' | 'incremental';
  folderId: string;
  startPageToken: string;
  files?: DriveFileSummary[];
  changes?: Array<{
    fileId: string;
    removed?: boolean;
    file?: DriveFileSummary;
  }>;
}

async function fetchDriveFileContent(fileId: string): Promise<string> {
  const res = await fetch(`/api/vault/files/${encodeURIComponent(fileId)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch Drive file (${res.status})`);
  }
  return res.text();
}

export async function syncDriveVault(): Promise<VaultRecipeRecord[]> {
  const pageToken = await getMeta('startPageToken');
  const folderId = await getMeta('folderId');

  const params = new URLSearchParams();
  if (pageToken) params.set('pageToken', pageToken);
  if (folderId) params.set('folderId', folderId);

  let res = await fetch(`/api/vault/sync?${params.toString()}`);

  // Fall back to full sync if pageToken expired (HTTP 410)
  if (res.status === 410 && pageToken) {
    await setMeta('startPageToken', '');
    const fallbackParams = new URLSearchParams();
    if (folderId) fallbackParams.set('folderId', folderId);
    res = await fetch(`/api/vault/sync?${fallbackParams.toString()}`);
  }

  if (!res.ok) {
    throw new Error(`Drive sync failed (${res.status})`);
  }

  const data = (await res.json()) as SyncResponse;
  const cached = await getAllRecipes();
  const byId = new Map(cached.map((r) => [r.id, r]));

  if (data.mode === 'full') {
    const remoteFiles = data.files ?? [];
    const remoteIds = new Set(remoteFiles.map((f) => f.id));

    // Remove locally cached Drive files no longer present
    for (const rec of cached) {
      if (rec.source === 'drive' && !remoteIds.has(rec.id)) {
        await deleteRecipeLocal(rec.id);
      } else if (rec.source === 'demo') {
        await deleteRecipeLocal(rec.id);
      }
    }

    for (const file of remoteFiles) {
      const existing = byId.get(file.id);
      const needsFetch =
        !existing ||
        existing.source !== 'drive' ||
        (file.md5Checksum && existing.md5Checksum !== file.md5Checksum);

      if (needsFetch) {
        const rawMarkdown = await fetchDriveFileContent(file.id);
        await putRecipe({
          id: file.id,
          fileName: file.name,
          md5Checksum: file.md5Checksum || computeQuickHash(rawMarkdown),
          modifiedTime: file.modifiedTime || new Date().toISOString(),
          rawMarkdown,
          recipe: parseRecipeMarkdown(rawMarkdown),
          source: 'drive'
        });
      }
    }
  } else {
    for (const ch of data.changes ?? []) {
      if (ch.removed || ch.file?.trashed) {
        await deleteRecipeLocal(ch.fileId);
        continue;
      }
      if (ch.file && ch.file.name.endsWith('.md')) {
        const existing = byId.get(ch.file.id);
        const needsFetch =
          !existing || (ch.file.md5Checksum && existing.md5Checksum !== ch.file.md5Checksum);

        if (needsFetch) {
          const rawMarkdown = await fetchDriveFileContent(ch.file.id);
          await putRecipe({
            id: ch.file.id,
            fileName: ch.file.name,
            md5Checksum: ch.file.md5Checksum || computeQuickHash(rawMarkdown),
            modifiedTime: ch.file.modifiedTime || new Date().toISOString(),
            rawMarkdown,
            recipe: parseRecipeMarkdown(rawMarkdown),
            source: 'drive'
          });
        }
      }
    }
  }

  await setMeta('folderId', data.folderId);
  await setMeta('startPageToken', data.startPageToken);
  await setMeta('lastSyncedAt', new Date().toISOString());
  await setMeta('appMode', 'drive');

  return getAllRecipes();
}

export async function saveRecipeToVault(
  recipe: Recipe,
  mode: 'drive' | 'demo',
  existingRecord?: VaultRecipeRecord,
  allExistingFileNames: string[] = []
): Promise<VaultRecipeRecord> {
  const rawMarkdown = serializeRecipeMarkdown(recipe);

  if (mode === 'demo') {
    const id = existingRecord?.id || `demo-${Date.now()}`;
    const fileName =
      existingRecord?.fileName || slugifyRecipeFilename(recipe.title, allExistingFileNames);
    const updated: VaultRecipeRecord = {
      id,
      fileName,
      md5Checksum: computeQuickHash(rawMarkdown),
      modifiedTime: new Date().toISOString(),
      rawMarkdown,
      recipe,
      source: 'demo'
    };
    await putRecipe(updated);
    return updated;
  }

  if (existingRecord && existingRecord.source === 'drive') {
    const res = await fetch(`/api/vault/files/${encodeURIComponent(existingRecord.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: rawMarkdown })
    });
    if (!res.ok) throw new Error(`Failed to update Drive file (${res.status})`);
    const data = (await res.json()) as { file: DriveFileSummary };
    const updated: VaultRecipeRecord = {
      id: data.file.id,
      fileName: data.file.name,
      md5Checksum: data.file.md5Checksum || computeQuickHash(rawMarkdown),
      modifiedTime: data.file.modifiedTime || new Date().toISOString(),
      rawMarkdown,
      recipe,
      source: 'drive'
    };
    await putRecipe(updated);
    return updated;
  }

  const folderId = await getMeta('folderId');
  const fileName = slugifyRecipeFilename(recipe.title, allExistingFileNames);
  const res = await fetch('/api/vault/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, content: rawMarkdown, folderId })
  });
  if (!res.ok) throw new Error(`Failed to create Drive file (${res.status})`);
  const data = (await res.json()) as { file: DriveFileSummary; folderId?: string };
  if (data.folderId) await setMeta('folderId', data.folderId);

  const created: VaultRecipeRecord = {
    id: data.file.id,
    fileName: data.file.name,
    md5Checksum: data.file.md5Checksum || computeQuickHash(rawMarkdown),
    modifiedTime: data.file.modifiedTime || new Date().toISOString(),
    rawMarkdown,
    recipe,
    source: 'drive'
  };
  await putRecipe(created);
  return created;
}

export async function deleteRecipeFromVault(record: VaultRecipeRecord): Promise<void> {
  if (record.source === 'drive') {
    const res = await fetch(`/api/vault/files/${encodeURIComponent(record.id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error(`Failed to delete Drive file (${res.status})`);
  }
  await deleteRecipeLocal(record.id);
}
