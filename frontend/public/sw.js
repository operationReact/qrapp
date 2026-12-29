const CACHE_NAME = "broandbro-shell-v3";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/bro-logo.png",
  "/pwa-192.png",
  "/pwa-512.png",
  "/pwa-maskable-512.png",
  "/apple-touch-icon.png",
];

function isCacheableAsset(request) {
  return ["script", "style", "image", "font"].includes(request.destination);
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }

  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(CACHE_NAME);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  try {
    return await fetch(request);
  } catch {
    const appShell = await caches.match("/index.html");
    if (appShell) {
      return appShell;
    }

    return caches.match("/offline.html");
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isCacheableAsset(request)) {
    event.respondWith(cacheFirst(request));
  }
});

// Alerts from Bro & Bro. They arrive even when the app is closed.
self.addEventListener("push", (event) => {
  let alert = {};
  try {
    alert = event.data ? event.data.json() : {};
  } catch {
    // Show something anyway: browsers stop alerts from sites that stay silent.
  }
  event.waitUntil(self.registration.showNotification(alert.title || "Bro & Bro", {
    body: alert.body || "Open the app to see what's new.",
    icon: "/pwa-192.png",
    tag: alert.tag || undefined,
    renotify: Boolean(alert.tag),
    data: { path: typeof alert.path === "string" && /^\/(?!\/)/.test(alert.path) ? alert.path : "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const address = new URL(event.notification.data?.path || "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
    const page = open.find((client) => new URL(client.url).pathname.startsWith("/admin")) || open[0];
    if (!page) return self.clients.openWindow(address);
    try {
      await page.navigate(address);
      return page.focus();
    } catch {
      return self.clients.openWindow(address);
    }
  }));
});
