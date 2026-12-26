import { allowedIndex, limit, parseIndex } from './snapshot';

// The last map of each project folder, kept in this browser. The tab shows it at
// once and then checks for a newer one. It is the index alone, with titles, states
// and links. Article text stays in BB. Without storage the tab waits as before.
export type SavedMap = { owner: string; file: string; revision: string; snapshot: string; at: number };
const keep = 8;

const result = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function maps<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => Promise<T>) {
  const opening = indexedDB.open('bb-plugin-meatmap', 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore('maps').createIndex('at', 'at'); };
  const db = await result(opening);
  try {
    return await use(db.transaction('maps', mode).objectStore('maps'));
  } finally { db.close(); }
}

export async function savedMap(environmentId: string): Promise<SavedMap | null> {
  try {
    const found: SavedMap | undefined = await maps('readonly', (store) => result(store.get(environmentId)));
    // An earlier version of the plugin may have saved it.
    if (!found || !allowedIndex.test(found.file) || !Number.isFinite(found.at)) return null;
    parseIndex(found.snapshot);
    return found;
  } catch { return null; }
}

export async function saveMap(environmentId: string, map: SavedMap) {
  if (map.snapshot.length > limit) return;
  try {
    await maps('readwrite', async (store) => {
      await result(store.put(map, environmentId));
      const oldest = await result(store.index('at').getAllKeys());
      await Promise.all(oldest.slice(0, -keep).map((key) => result(store.delete(key))));
    });
  } catch { /* The next visit waits for the host. */ }
}

export async function forgetMap(environmentId: string) {
  try {
    await maps('readwrite', (store) => result(store.delete(environmentId)));
  } catch { /* Nothing was saved. */ }
}
