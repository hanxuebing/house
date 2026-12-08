
const databaseName = 'district17-static-assets';
const storeName = 'files';
const previousBundle = /^\/assets\/[^/]+-[\w-]{8}\.(?:js|css)$/;
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open(databaseName, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(storeName);
  request.onsuccess = () => {
    request.result.onversionchange = () => request.result.close();
    resolve(request.result);
  };
  request.onerror = request.onblocked = () => reject(request.error);
}).catch(() => null);

async function transact(mode, operation) {
  const db = await database;
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  }).catch(() => undefined);
}

async function discardOldFiles() {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  await transact('readwrite', store => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const { path, version, storedAt } = cursor.value;
      if (assetVersions[path] !== version && storedAt < cutoff) cursor.delete();
      cursor.continue();
    };
    return request;
  });
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([self.clients.claim(), discardOldFiles()]));
});

function assetKey(path, version) {
  return previousBundle.test(path) ? path : path + '?' + version;
}

async function cacheResponse(path, version, response) {
  const body = await response.blob();
  const digest = await crypto.subtle.digest('SHA-256', await body.arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== version) throw new Error('Asset hash mismatch: ' + path);
  const headers = [...response.headers].filter(([name]) => name !== 'content-encoding' && name !== 'content-length');
  await transact('readwrite', store => store.put({ path, version, body, headers, storedAt: Date.now() }, assetKey(path, version)));
  return new Response(body, { headers });
}

async function loadAsset(request, url, version) {
  const path = url.pathname;
  const cached = await transact('readonly', store => store.get(assetKey(path, version)));
  if (cached && (cached.version === version || !version && previousBundle.test(path))) {
    return new Response(cached.body, { headers: cached.headers });
  }
  if (version && !previousBundle.test(path)) {
    // Public URLs keep their names across releases. Also version their HTTP request.
    url.searchParams.set('__asset', version);
    request = new Request(url, request);
  }
  const response = await fetch(request);
  if (version && response.status === 200 && !response.redirected) {
    // Finish validation and persistence before reporting a file as loaded.
    return cacheResponse(path, version, response);
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode === 'navigate' || request.headers.has('range') || request.cache === 'no-store') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  const version = assetVersions[url.pathname];
  const preload = request.headers.get('X-District17-Preload');
  if (preload && (!version || new URL(self.location.href).searchParams.get('v') !== preload)) {
    event.respondWith(Response.error());
    return;
  }

  if (version || previousBundle.test(url.pathname)) event.respondWith(loadAsset(request, url, version));
});
