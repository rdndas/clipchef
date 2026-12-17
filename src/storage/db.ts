import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { VaultRecipeRecord } from '../domain/types.ts';

export type AppMode = 'drive' | 'demo' | null;
export type ThemePreference = 'system' | 'light' | 'dark';

export interface MetaMap {
  startPageToken: string;
  folderId: string;
  lastSyncedAt: string;
  appMode: AppMode;
  theme: ThemePreference;
  language: string;
  byokGeminiKey: string;
}

interface ChefDBSchema extends DBSchema {
  recipes: {
    key: string;
    value: VaultRecipeRecord;
  };
  meta: {
    key: string;
    value: {
      key: keyof MetaMap;
      value: MetaMap[keyof MetaMap];
    };
  };
}

let dbPromise: Promise<IDBPDatabase<ChefDBSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<ChefDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<ChefDBSchema>('clipchef-vault', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('recipes')) {
          db.createObjectStore('recipes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      }
    });
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }
  }
  return dbPromise;
}

export async function getAllRecipes(): Promise<VaultRecipeRecord[]> {
  const db = await getDb();
  return db.getAll('recipes');
}

export async function putRecipe(record: VaultRecipeRecord): Promise<void> {
  const db = await getDb();
  await db.put('recipes', record);
}

export async function deleteRecipeLocal(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('recipes', id);
}

export async function clearRecipes(): Promise<void> {
  const db = await getDb();
  await db.clear('recipes');
}

export async function getMeta<K extends keyof MetaMap>(key: K): Promise<MetaMap[K] | undefined> {
  const db = await getDb();
  const row = await db.get('meta', key);
  return row?.value as MetaMap[K] | undefined;
}

export async function setMeta<K extends keyof MetaMap>(key: K, value: MetaMap[K]): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}
