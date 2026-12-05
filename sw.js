
"use strict";

/* =========================================
   OFFLINE SAVINGS — SERVICE WORKER
   VERSION 8
   ========================================= */

const CACHE_NAME = "offline-savings-v8";

const APP_FILES = [
  "./",
  "./index.html",
  "./shared.html",
  "./style.css",
  "./shared.css",
  "./palette.js",
  "./script.js",
  "./shared-auth.js",
  "./supabase.js",
  "./manifest.json"
];

/* =========================================
   INSTALL — КЕШУВАННЯ ФАЙЛІВ
   ========================================= */

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      await Promise.all(
        APP_FILES.map(async (file) => {
          try {
            await cache.add(file);
          } catch (error) {
            console.warn(
              "Не вдалося кешувати файл:",
              file,
              error
            );
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

/* =========================================
   ACTIVATE — ОЧИЩЕННЯ СТАРОГО КЕШУ
   ========================================= */

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter((name) =>
            name.startsWith("offline-savings-") &&
            name !== CACHE_NAME
          )
          .map((name) => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

/* =========================================
   FETCH — ОБРОБКА ЗАПИТІВ
   ========================================= */

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Не перехоплюємо сторонні запити:
  // Supabase API, курси валют та інші сервіси.
  if (url.origin !== self.location.origin) return;

  /* =====================================
     HTML — СПОЧАТКУ МЕРЕЖА
     ===================================== */

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);

        try {
          const response = await fetch(request);

          if (response && response.ok) {
            const cacheKey =
              url.pathname.endsWith("/")
                ? url.pathname
                : url.pathname;

            await cache.put(
              cacheKey,
              response.clone()
            );
          }

          return response;

        } catch (error) {
          // Спочатку шукаємо саме запитану сторінку.
          const cachedPage = await caches.match(
            url.pathname
          );

          if (cachedPage) return cachedPage;

          // Якщо офлайн і запитана сторінка — кабінет.
          if (url.pathname.endsWith("/shared.html")) {
            const sharedPage = await caches.match(
              "./shared.html"
            );

            if (sharedPage) return sharedPage;
          }

          // Для головної сторінки.
          const homePage =
            await caches.match("./index.html") ||
            await caches.match("./");

          if (homePage) return homePage;

          return new Response(
            "OFFLINE SAVINGS: сторінка недоступна без інтернету.",
            {
              status: 503,
              headers: {
                "Content-Type": "text/plain; charset=utf-8"
              }
            }
          );
        }
      })()
    );

    return;
  }

  /* =====================================
     CSS / JS / ЗОБРАЖЕННЯ — CACHE FIRST
     ===================================== */

  event.respondWith(
    (async () => {
      const cachedResponse = await caches.match(request);

      if (cachedResponse) {
        return cachedResponse;
      }

      try {
        const response = await fetch(request);

        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);

          await cache.put(
            request,
            response.clone()
          );
        }

        return response;

      } catch (error) {
        return new Response(
          "Немає підключення до інтернету.",
          {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          }
        );
      }
    })()
  );
});
