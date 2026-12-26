import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AssemblyRecord } from '../types/museum';

interface MuseumDBSchema extends DBSchema {
  assemblyRecords: {
    key: number;
    value: AssemblyRecord;
    indexes: { 'by-exhibit': string };
  };
  paramPresets: {
    key: string; // `${exhibitId}:${presetName}`
    value: {
      key: string;
      exhibitId: string;
      name: string;
      params: Record<string, number>;
      updatedAt: string;
    };
  };
  glbCache: {
    key: string;
    value: {
      url: string;
      buffer: ArrayBuffer;
      cachedAt: number;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<MuseumDBSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MuseumDBSchema>('mechanical-universe-db', 1, {
      upgrade(db) {
        const recStore = db.createObjectStore('assemblyRecords', {
          keyPath: 'id',
          autoIncrement: true,
        });
        recStore.createIndex('by-exhibit', 'exhibitId');
        db.createObjectStore('paramPresets', { keyPath: 'key' });
        db.createObjectStore('glbCache', { keyPath: 'url' });
      },
    });
  }
  return dbPromise;
}

export async function saveAssemblyScore(record: Omit<AssemblyRecord, 'id'>): Promise<number> {
  const db = await getDb();
  return db.add('assemblyRecords', record);
}

export async function getAssemblyScores(exhibitId: string): Promise<AssemblyRecord[]> {
  try {
    const db = await getDb();
    const list = await db.getAllFromIndex('assemblyRecords', 'by-exhibit', exhibitId);
    return list.sort((a, b) => b.score - a.score || a.durationSec - b.durationSec);
  } catch {
    return [];
  }
}

export async function saveParamPreset(
  exhibitId: string,
  name: string,
  params: Record<string, number>
): Promise<void> {
  const db = await getDb();
  const key = `${exhibitId}:${name}`;
  await db.put('paramPresets', {
    key,
    exhibitId,
    name,
    params,
    updatedAt: new Date().toISOString(),
  });
}

export async function loadCachedGlbUrl(url: string): Promise<string> {
  try {
    const db = await getDb();
    const hit = await db.get('glbCache', url);
    if (hit && hit.buffer.byteLength > 1024) {
      return URL.createObjectURL(new Blob([hit.buffer], { type: 'model/gltf-binary' }));
    }
    const resp = await fetch(url);
    if (!resp.ok) return url;
    const buffer = await resp.arrayBuffer();
    await db.put('glbCache', { url, buffer, cachedAt: Date.now() });
    return URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }));
  } catch {
    return url;
  }
}
