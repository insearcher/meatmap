// The few IndexedDB calls that saved-map.ts makes. Values are copied, as in a browser.
export function fakeIndexedDB() {
  const rows = new Map<string, any>();
  const request = (run: () => unknown) => {
    const it: any = {};
    setTimeout(() => {
      try { it.result = structuredClone(run()); } catch (error) { it.error = error; return it.onerror?.(); }
      it.onsuccess?.();
    });
    return it;
  };
  const store = {
    get: (key: string) => request(() => rows.get(key)),
    put: (value: unknown, key: string) => request(() => { rows.set(key, structuredClone(value)); }),
    delete: (key: string) => request(() => { rows.delete(key); }),
    index: () => ({
      getAllKeys: () => request(() => [...rows].sort(([, a], [, b]) => a.at - b.at).map(([key]) => key)),
    }),
  };
  const db = { transaction: () => ({ objectStore: () => store }), close() {} };
  const open = () => {
    const it: any = { result: db };
    setTimeout(() => it.onsuccess?.());
    return it;
  };
  return { rows, factory: { open } };
}
