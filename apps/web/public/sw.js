const CACHE_NAME = "twelfthman-shell-v4";
const SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/icon.svg",
  "/offline-scorecard.html",
  "/offline-scorecard.js",
];
const DEFAULT_PUSH_TITLE = "Twelfthman Live";
const DEFAULT_PUSH_BODY = "Match update available";
const DEFAULT_PUSH_URL = "/matches/demo";

function isBypassedPath(pathname) {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/ws" ||
    pathname.startsWith("/ws/")
  );
}

function isOldShellCache(key) {
  return (
    (key.startsWith("krikbuzz-shell-") ||
      key.startsWith("twelfthman-shell-")) &&
    key !== CACHE_NAME
  );
}

function resolveSafeRelativeUrl(value) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return DEFAULT_PUSH_URL;
  }
  return value;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter(isOldShellCache).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  // Strictly bypass live API and WebSocket endpoints so real-time data is never stale-cached.
  if (isBypassedPath(url.pathname)) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && url.pathname === "/") {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(() => {
          const fallback = /^\/matches\/[^/]+\/?$/.test(url.pathname)
            ? "/offline-scorecard.html"
            : url.pathname === "/"
              ? "/"
              : null;
          return fallback
            ? caches
                .match(fallback)
                .then((cached) => cached || Response.error())
            : Response.error();
        }),
    );
    return;
  }

  if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let payload = null;
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = parsed;
      }
    } catch {
      payload = null;
    }
  }

  const title =
    payload && typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : DEFAULT_PUSH_TITLE;
  const body =
    payload && typeof payload.body === "string" && payload.body.trim()
      ? payload.body.trim()
      : DEFAULT_PUSH_BODY;
  const url = resolveSafeRelativeUrl(payload ? payload.url : null);
  const tag =
    payload &&
    typeof payload.tag === "string" &&
    /^wicket-[1-9]\d{0,15}$/.test(payload.tag) &&
    Number.isSafeInteger(Number(payload.tag.slice(7)))
      ? payload.tag
      : undefined;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon.svg",
      tag,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = resolveSafeRelativeUrl(
    event.notification.data ? event.notification.data.url : null,
  );

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          try {
            const clientUrl = new URL(client.url);
            const currentPath =
              clientUrl.pathname + clientUrl.search + clientUrl.hash;
            if (
              clientUrl.origin === self.location.origin &&
              currentPath === targetUrl &&
              typeof client.focus === "function"
            ) {
              return client.focus();
            }
          } catch {
            // Skip malformed client URLs.
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
