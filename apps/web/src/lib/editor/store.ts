// The levels of the user, in IndexedDB: they stay in this browser, on this
// device. When IndexedDB is not available (some private windows) they live
// in memory until the page is closed, and the list says so.

import type { Level } from "@iflok/engine";

export interface SavedLevel {
  id: string;
  level: Level;
  created: number;
  updated: number;
  /** the link it was received with, to open it again instead of making a copy */
  source?: string;
}

const DB = "iflok";
const STORE = "levels";
let db: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, SavedLevel>();
export let persistent = true;

function open(): Promise<IDBDatabase | null> {
  db ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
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

function request<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then((d) => new Promise<T>((resolve, reject) => {
    if (!d) return reject(new Error("no IndexedDB"));
    const req = run(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  }));
}

export async function listLevels(): Promise<SavedLevel[]> {
  let all: SavedLevel[];
  try {
    all = await request<SavedLevel[]>("readonly", (s) => s.getAll());
  } catch {
    all = [...memory.values()];
  }
  return all.sort((a, b) => b.updated - a.updated);
}

export async function getLevel(id: string): Promise<SavedLevel | null> {
  try {
    return (await request<SavedLevel | undefined>("readonly", (s) => s.get(id))) ?? null;
  } catch {
    return memory.get(id) ?? null;
  }
}

export async function putLevel(saved: SavedLevel): Promise<void> {
  const copy = JSON.parse(JSON.stringify(saved)) as SavedLevel; // also from Svelte state proxies
  try {
    await request("readwrite", (s) => s.put(copy));
  } catch {
    memory.set(copy.id, copy);
  }
}

export async function deleteLevel(id: string): Promise<void> {
  try {
    await request("readwrite", (s) => s.delete(id));
  } catch {
    memory.delete(id);
  }
}
