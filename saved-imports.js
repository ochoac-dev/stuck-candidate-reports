(() => {
  "use strict";

  const databaseName = "stuck-candidate-reports-imports";
  const metadataStore = "imports";
  const fileStore = "files";

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error("Saved imports are unavailable in this browser."));
        return;
      }

      const request = globalThis.indexedDB.open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        request.result.createObjectStore(metadataStore, { keyPath: "id", autoIncrement: true });
        request.result.createObjectStore(fileStore);
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error("Saved imports are busy in another tab."));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        database.onversionchange = () => database.close();
        resolve(database);
      };
    });
  }

  async function runTransaction(stores, mode, enqueue) {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(stores, mode);
        let readResult;
        transaction.oncomplete = () => resolve(readResult?.());
        transaction.onabort = () => reject(transaction.error ?? new Error("Saved imports operation was interrupted."));

        function abort(error) {
          reject(error);
          transaction.abort();
        }

        try {
          readResult = enqueue(transaction, abort);
        } catch (error) {
          abort(error);
        }
      });
    } finally {
      database.close();
    }
  }

  globalThis.SavedImports = {
    save({ name, reportDate, file }) {
      return runTransaction([metadataStore, fileStore], "readwrite", (transaction, abort) => {
        const entry = transaction.objectStore(metadataStore).add({ name, reportDate, savedAt: Date.now() });
        entry.onsuccess = () => {
          try {
            transaction.objectStore(fileStore).add(file, entry.result);
          } catch (error) {
            abort(error);
          }
        };
        return () => entry.result;
      });
    },

    list() {
      return runTransaction(metadataStore, "readonly", (transaction) => {
        const entries = transaction.objectStore(metadataStore).getAll();
        return () => entries.result.reverse();
      });
    },

    get(id) {
      return runTransaction([metadataStore, fileStore], "readonly", (transaction) => {
        const entry = transaction.objectStore(metadataStore).get(id);
        const file = transaction.objectStore(fileStore).get(id);
        return () => entry.result && { ...entry.result, file: file.result };
      });
    },

    remove(id) {
      return runTransaction([metadataStore, fileStore], "readwrite", (transaction) => {
        transaction.objectStore(metadataStore).delete(id);
        transaction.objectStore(fileStore).delete(id);
      });
    },
  };
})();
