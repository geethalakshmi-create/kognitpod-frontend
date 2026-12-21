const databaseName = "kognitpod-local-recordings-v1";
const storeName = "recordings";

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("Local browser storage is unavailable."));
      return;
    }

    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(storeName)) {
        database.createObjectStore(storeName, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open local recording storage."));
  });
}

function runTransaction(mode, operation) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    let result;
    let settled = false;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => {
      settled = true;
      database.close();
      reject(request.error || new Error("Local recording storage failed."));
    };
    transaction.oncomplete = () => {
      database.close();
      if (!settled) resolve(result);
    };
    transaction.onerror = () => {
      if (settled) return;
      settled = true;
      database.close();
      reject(transaction.error || new Error("Local recording storage failed."));
    };
    transaction.onabort = () => {
      if (settled) return;
      settled = true;
      database.close();
      reject(transaction.error || new Error("Local recording storage was interrupted."));
    };
  }));
}

export function saveLocalRecording(recording) {
  return runTransaction("readwrite", (store) => store.put(recording));
}

export function getLocalRecording(id) {
  return runTransaction("readonly", (store) => store.get(id));
}

export function listLocalRecordings() {
  return runTransaction("readonly", (store) => store.getAll());
}

export function deleteLocalRecording(id) {
  return runTransaction("readwrite", (store) => store.delete(id));
}
