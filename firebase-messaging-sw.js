importScripts("/nrd-notification-policy.js");
/* Firebase Web Push em segundo plano. A configuração é pública e corresponde ao app Web NRD Códigos PWA. */
importScripts("https://www.gstatic.com/firebasejs/12.17.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.17.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyA6oHEJzOH3m4j8CuMWoXlceQKSy8Viqmw",
  authDomain: "appcodigo-7f245.firebaseapp.com",
  projectId: "appcodigo-7f245",
  storageBucket: "appcodigo-7f245.firebasestorage.app",
  messagingSenderId: "146947124596",
  appId: "1:146947124596:web:87eba84ff229e14e37d021",
});

const messaging = firebase.messaging();
// Bump when the shell/service-worker contract changes so an old published
// shell cannot mask the current PWA entry point after deployment.
const CACHE_NAME = "nrd-codigos-shell-v17";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
];
const PREFERENCES_DB = "nrd-pwa-preferences";
const PREFERENCES_STORE = "settings";
const PREFERENCES_KEY = "notifications";
const HISTORY_DB = "nrd-pwa-notification-history";
const HISTORY_STORE = "entries";
const defaultPreferences = globalThis.NrdNotificationPolicy.defaults;

const openPreferences = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(PREFERENCES_DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(PREFERENCES_STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const savePreferences = async (preferences) => {
  const db = await openPreferences();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(PREFERENCES_STORE, "readwrite");
    transaction.objectStore(PREFERENCES_STORE).put(preferences, PREFERENCES_KEY);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
};

const readPreferences = async () => {
  try {
    const db = await openPreferences();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(PREFERENCES_STORE, "readonly").objectStore(PREFERENCES_STORE).get(PREFERENCES_KEY);
      request.onsuccess = () => resolve({ ...defaultPreferences, ...(request.result || {}) });
      request.onerror = () => reject(request.error);
    });
  } catch {
    // Fail closed when local preferences could not be read.
    return { ...defaultPreferences, enabled: false };
  }
};

const saveNotificationHistory = async (payload) => {
  const request = indexedDB.open(HISTORY_DB, 1);
  const database = await new Promise((resolve, reject) => {
    request.onupgradeneeded = () => request.result.createObjectStore(HISTORY_STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const data = payload.data || {};
  const entry = payload.__nrdEntry || { id: payload.messageId || crypto.randomUUID(), title: payload.notification?.title || data.title || "NRD Códigos", body: payload.notification?.body || data.body || "Há uma atualização no catálogo.", type: data.type || "NEW_PRODUCT", productCode: data.productCode || "", url: data.url || "", receivedAt: Date.now(), read: false };
  let inserted = false;
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(HISTORY_STORE, "readwrite");
    const store = transaction.objectStore(HISTORY_STORE);
    const previous = store.get(entry.id);
    previous.onsuccess = () => { if (!previous.result) { store.put(entry); inserted = true; } };
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  windows.forEach((client) => client.postMessage({ type: "NRD_NOTIFICATION_UPDATED" }));
  return inserted ? entry : null;
};

const markNotificationAsRead = async (id) => {
  if (!id) return;
  const request = indexedDB.open(HISTORY_DB, 1);
  const database = await new Promise((resolve, reject) => {
    request.onupgradeneeded = () => request.result.createObjectStore(HISTORY_STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(HISTORY_STORE, "readwrite");
    const store = transaction.objectStore(HISTORY_STORE);
    const getRequest = store.get(id);
    getRequest.onsuccess = () => { if (getRequest.result) store.put({ ...getRequest.result, read: true }); };
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
};

const cacheResponse = async (cache, request, response) => {
  if (response && response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
  }
  return response;
};

const staleWhileRevalidate = async (event, request) => {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => cacheResponse(cache, request, response))
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }

  const fresh = await network;
  return fresh || caches.match("/");
};

// Online navigation must open the current release, not yesterday's cached shell.
const serveNavigation = async (_event, request) => {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response && response.ok) {
      await cache.put("/", response.clone()).catch(() => undefined);
      return response;
    }
    return (await cache.match("/")) || response;
  } catch {
    return (await cache.match("/")) || Response.error();
  }
};

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map(url => new Request(url, { cache: "reload" })))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "NRD_NOTIFICATION_PREFERENCES") event.waitUntil(savePreferences(event.data.preferences));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(serveNavigation(event, request));
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/manus-storage/")) {
    event.respondWith(staleWhileRevalidate(event, request));
    return;
  }

  event.respondWith(
    fetch(request).catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
  );
});

messaging.onBackgroundMessage(async (payload) => {
  const preferences = await readPreferences();
  const entry = globalThis.NrdNotificationPolicy.content(payload, preferences);
  if (!entry) return;
  // Storage failure must not hide a valid alert. The OS notification tag
  // still collapses duplicates if the history could not be updated.
  const saved = await saveNotificationHistory({ ...payload, __nrdEntry: entry }).catch(() => entry);
  if (!saved) return;
  await self.registration.showNotification(entry.title, {
    body: entry.body, tag: entry.id,
    icon: "/manus-storage/nrd-icon-original-user_0cf71537.png",
    badge: "/manus-storage/nrd-icon-original-user_0cf71537.png",
    data: { ...(payload.data || {}), url: entry.url, notificationId: entry.id },
  });
});

self.addEventListener("notificationclick", (event) => {
  if (!event.notification.data?.url && !event.notification.data?.productCode) return;
  event.notification.close();
  const productCode = event.notification.data?.productCode;
  const target = event.notification.data?.url || (productCode ? `/?product=${encodeURIComponent(productCode)}` : "/");
  event.waitUntil(
    markNotificationAsRead(event.notification.data?.notificationId).catch(() => undefined).then(() => clients.matchAll({ type: "window", includeUncontrolled: true })).then((windows) => {
      const existing = windows.find((windowClient) => new URL(windowClient.url).origin === self.location.origin);
      if (existing) return existing.navigate(target).then(() => existing.focus());
      return clients.openWindow(target);
    }),
  );
});
