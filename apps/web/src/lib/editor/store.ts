// The levels of the user, in IndexedDB: they stay in this browser, on this
// device. When IndexedDB is not available (some private windows) they live
// in memory until the page is closed, and the list says so.
//
// The modern levels (F5) have their own database, "iflok-modern". The levels
// of the first editor (F4) stay where they were, in the store "levels" of the
// database "iflok", untouched: the first time the list opens they are
// converted (convertClassicLevel, the same 1:1 conversion as the 2010 levels)
// and saved here with the same id, once. A meta record remembers that the
// conversion was done, so that a converted level deleted here does not come
// back.

import { modern, type Level } from "@iflok/engine";
import { catalog } from "../catalog.ts";

type ModernLevel = modern.ModernLevel;

export interface SavedLevel {
  id: string;
  level: ModernLevel;
  created: number;
  updated: number;
  /** the link it was received with, to open it again instead of making a copy */
  source?: string;
}

const DB = "iflok-modern";
const STORE = "levels";
const META = "meta";
let db: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, SavedLevel>();
export let persistent = true;

function open(): Promise<IDBDatabase | null> {
  db ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: "id" });
        req.result.createObjectStore(META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }).then((d) => {
    persistent = d !== null;
    return d;
  });
  return db;
}

function request<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then((d) => new Promise<T>((resolve, reject) => {
    if (!d) return reject(new Error("no IndexedDB"));
    const req = run(d.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  }));
}

export async function listLevels(): Promise<SavedLevel[]> {
  let all: SavedLevel[];
  try {
    all = await request<SavedLevel[]>(STORE, "readonly", (s) => s.getAll());
  } catch {
    all = [...memory.values()];
  }
  return all.sort((a, b) => b.updated - a.updated);
}

export async function putLevel(saved: SavedLevel): Promise<void> {
  const copy = JSON.parse(JSON.stringify(saved)) as SavedLevel; // also from Svelte state proxies
  try {
    await request(STORE, "readwrite", (s) => s.put(copy));
  } catch {
    memory.set(copy.id, copy);
  }
}

export async function deleteLevel(id: string): Promise<void> {
  try {
    await request(STORE, "readwrite", (s) => s.delete(id));
  } catch {
    memory.delete(id);
  }
}

// ---------------------------------------------------------------- the levels of the first editor

interface OldSaved {
  id: string;
  level: Level;
  created: number;
  updated: number;
  source?: string;
}

/** the levels of the F4 editor, read without creating or changing its database */
function readOldLevels(): Promise<OldSaved[]> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open("iflok");
      // no database yet: there is nothing to convert, and none must be created
      req.onupgradeneeded = () => req.transaction?.abort();
      req.onerror = () => resolve([]);
      req.onblocked = () => resolve([]);
      req.onsuccess = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("levels")) {
          d.close();
          return resolve([]);
        }
        const all = d.transaction("levels", "readonly").objectStore("levels").getAll();
        all.onsuccess = () => {
          d.close();
          resolve(all.result as OldSaved[]);
        };
        all.onerror = () => {
          d.close();
          resolve([]);
        };
      };
    } catch {
      resolve([]);
    }
  });
}

/** converts the F4 levels once; returns how many were converted now */
export async function migrateOldLevels(): Promise<number> {
  const d = await open();
  if (!d) return 0;
  try {
    if (await request<boolean | undefined>(META, "readonly", (s) => s.get("f4converted"))) return 0;
  } catch {
    return 0;
  }
  const old = await readOldLevels();
  const known = new Set((await listLevels()).map((s) => s.id));
  let n = 0;
  for (const o of old) {
    if (!o?.level || known.has(o.id)) continue;
    try {
      const { level } = modern.convertClassicLevel(o.level, catalog);
      level.id = o.id;
      level.name = o.level.name;
      await putLevel({ id: o.id, level, created: o.created ?? Date.now(), updated: o.updated ?? Date.now(), source: o.source ? `l:${o.source}` : undefined });
      n++;
    } catch {
      /* a level that cannot be converted stays in the old database only */
    }
  }
  try {
    await request(META, "readwrite", (s) => s.put(true, "f4converted"));
  } catch {
    /* tried again next time: the ids already here are skipped */
  }
  return n;
}
