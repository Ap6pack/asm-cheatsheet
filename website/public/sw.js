/// <reference lib="webworker" />

// The static export substitutes Next's build ID. Dev assets have mutable URLs.
const BUILD = "__NEXT_BUILD_ID__";
const PREFIX = "asm-cheatsheet-v";
const CACHE_NAME = PREFIX + "2-" + BUILD;
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(["/", OFFLINE_URL]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/") ||
      // Tens of megabytes, already cached by the browser under a versioned path.
      url.pathname.startsWith("/linux/") || request.headers.has("range")) return;

  const immutable = !BUILD.startsWith("__") && url.pathname.startsWith("/_next/static/");
  const navigation = request.mode === "navigate";
  const cache = caches.open(CACHE_NAME).catch(() => null);
  const lookup = async (key) => (await cache)?.match(key).catch(() => undefined);

  // Keep writes alive without delaying delivery or making a quota error
  // look like a failed network request.
  let write;
  const response = (async () => {
    if (immutable) {
      const hit = await lookup(request);
      if (hit?.ok) return hit;
    }
    let result;
    try {
      result = await fetch(request);
    } catch (error) {
      const fallback = await lookup(request) || (navigation && await lookup(OFFLINE_URL));
      if (fallback?.ok) return fallback;
      throw error;
    }
    if (result.ok && result.status !== 206 &&
        !/\bno-store\b/i.test(result.headers.get("cache-control") || "")) {
      const copy = result.clone();
      write = cache.then((store) => store?.put(request, copy)).catch(() => undefined);
    }
    return result;
  })();
  event.respondWith(response);
  event.waitUntil(response.then(() => write, () => undefined));
});
