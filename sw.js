
const CACHE_NAME = "offline-savings-v8";

const APP_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./script.js",
  "./shared.html",
  "./shared.css",
  "./shared-auth.js",
  "./supabase.js",
  "./manifest.json"
];

// Встановлення та кешування файлів
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        APP_FILES.map(async (file) => {
          try {
            await cache.add(file);
          } catch (error) {
            console.warn("Не вдалося кешувати:", file);
          }
        })
      );
    })
  );

  self.skipWaiting();
});

// Очищення старого кешу
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) =>
            key.startsWith("offline-savings-") &&
            key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
      )
    )
  );

  self.clients.claim();
});

// Робота без інтернету
self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Зовнішні запити, зокрема НБУ, не перехоплюємо
  if (url.origin !== self.location.origin) return;

  // Для HTML спочатку пробуємо мережу
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();

          caches.open(CACHE_NAME).then((cache) => {
            cache.put("./index.html", copy);
          });

          return response;
        })
        .catch(async () => {
          return (
            await caches.match("./index.html") ||
            await caches.match("./")
          );
        })
    );

    return;
  }

  // Для CSS, JS та інших файлів — спочатку кеш
  event.respondWith(
    caches.match(request).then(async (cached) => {
      if (cached) return cached;

      try {
        const response = await fetch(request);

        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }

        return response;
      } catch (error) {
        return new Response("Немає підключення до інтернету", {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8"
          }
        });
      }
    })
  );
});
