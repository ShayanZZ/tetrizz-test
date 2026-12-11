"use strict";

/*
 * Offline copy of the page, one cache per build.
 *
 * A new build is downloaded in full while the current one keeps running. It then waits: the page
 * decides when to switch (never during a match) and asks with a SKIP_WAITING message. Until then
 * every request is answered from the cache of the build the page was loaded from, so a page and
 * its scripts always belong together.
 *
 * The three declarations below are filled in by the build: the files to cache, a name that changes
 * whenever any shipped file changes, and the hosts that must never be cached.
 */
const VERSION = "1.0.0";
const CACHE = "tetrizz-" + VERSION;

const APP_SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];

const NEVER_CACHE = [];

const SCOPE = new URL(self.registration.scope);

const sameOrigin = (url) => url.origin === self.location.origin;

const neverCache = (url) =>
  NEVER_CACHE.some((host) => url.hostname === host || url.hostname.endsWith("." + host)) ||
  (sameOrigin(url) && url.pathname.endsWith("/config.json"));

/** The page itself: the scope's root, with or without index.html and any query string. */
const isPageRequest = (url) =>
  sameOrigin(url) &&
  (url.pathname === SCOPE.pathname || url.pathname === SCOPE.pathname + "index.html");

/**
 * Downloads every file or none. A half-filled cache would be switched to later and leave the page
 * without a script, so a single failure discards the whole attempt; the next update check retries.
 * `reload` skips the browser's own HTTP cache, which could still hold the previous build's files.
 */
async function precache() {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(APP_SHELL.map((url) => cache.add(new Request(url, { cache: "reload" }))));
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
}

async function removeOtherBuilds() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name !== CACHE && name.startsWith("tetrizz-"))
      .map((name) => caches.delete(name)),
  );
}

async function fromCache(request, fallbackKey) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(fallbackKey || request, { ignoreVary: true });
  return hit || fetch(request);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOtherBuilds().then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (neverCache(url) || !sameOrigin(url)) return;

  if (request.mode === "navigate") {
    if (isPageRequest(url)) event.respondWith(fromCache(request, "./index.html"));
    return;
  }

  event.respondWith(fromCache(request));
});
