const STORE = 'taps';
const KEY = 'personal';
let database: Promise<IDBDatabase> | undefined;

export async function personalTaps(increment = false): Promise<number> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('mqdq-muyu', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await database;

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, increment ? 'readwrite' : 'readonly');
    const store = transaction.objectStore(STORE);
    const read = store.get(KEY);
    let count = 0;
    read.onsuccess = () => {
      const saved = read.result;
      if (Number.isSafeInteger(saved) && saved >= 0) count = saved;
      // 读取与 +1 在同一事务中，两个标签页同时敲也不会覆盖彼此。
      if (increment) store.put(++count, KEY);
    };
    transaction.oncomplete = () => resolve(count);
    transaction.onabort = () => reject(transaction.error);
  });
}
