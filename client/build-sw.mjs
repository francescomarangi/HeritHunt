import { generateSW } from "workbox-build";

const { count, size, warnings } = await generateSW({
  globDirectory: "dist/app",
  globPatterns: ["**/*.{html,js,css,svg,png,ico,webmanifest}"],
  globIgnores: ["contenuti/**", "sw.js", "workbox-*.js"],
  swDest: "dist/app/sw.js",
  cleanupOutdatedCaches: true,
  skipWaiting: false,
  clientsClaim: false,
  navigateFallback: "/index.html",
  navigateFallbackDenylist: [/^\/contenuti\//, /^\/api\//],
  runtimeCaching: [
    {
      // Tile della mappa: Cache-First con limite di spazio (RNF-07)
      urlPattern: ({ url, request }) =>
        request.destination === "image" &&
        (url.pathname.includes("/tiles/") ||
          /tile\.openstreetmap\.org$/i.test(url.hostname)),
      handler: "CacheFirst",
      options: {
        cacheName: "herithunt-tiles-cache",
        expiration: {
          maxEntries: 200,
          maxAgeSeconds: 60 * 60 * 24 * 30,
        },
        cacheableResponse: {
          statuses: [0, 200],
        },
      },
    },
    {
      // Pacchetti culturali (storie e quiz): Stale-While-Revalidate
      urlPattern: ({ url }) =>
        url.pathname.startsWith("/contenuti/") &&
        url.pathname.endsWith(".json"),
      handler: "StaleWhileRevalidate",
      options: {
        cacheName: "herithunt-contenuti-cache",
        expiration: {
          maxEntries: 20,
        },
        cacheableResponse: {
          statuses: [0, 200],
        },
      },
    },
  ],
});

if (warnings.length > 0) {
  console.warn("Workbox warnings:", warnings);
}
console.log(
  `Service Worker generato: ${count} file in precache (${size} byte).`
);