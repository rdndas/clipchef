/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

const SHARE_CACHE_NAME = 'clipchef-share-target-v1';
const SHARE_VIDEO_CACHE_KEY = '/__shared-video__';

self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA navigation fallback (excluding /api/*)
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//]
  })
);

// Intercept Android Web Share Target POST /share (links + video files)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/share') {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await event.request.formData();
        const sharedUrl = String(formData.get('url') ?? '');
        const sharedText = String(formData.get('text') ?? '');
        const sharedTitle = String(formData.get('title') ?? '');
        const videoEntry = formData.get('video');

        if (videoEntry instanceof File && videoEntry.size > 0) {
          const cache = await caches.open(SHARE_CACHE_NAME);
          const headers = new Headers({
            'Content-Type': videoEntry.type || 'video/mp4',
            'X-Share-Filename': videoEntry.name || 'shared-recipe.mp4'
          });
          const candidateUrl = sharedUrl || sharedText;
          if (candidateUrl) {
            headers.set('X-Share-Source-Url', candidateUrl);
          }
          await cache.put(SHARE_VIDEO_CACHE_KEY, new Response(videoEntry, { headers }));
          return Response.redirect('/share?sharedFile=1', 303);
        }

        const redirectParams = new URLSearchParams();
        if (sharedUrl) redirectParams.set('url', sharedUrl);
        if (sharedText) redirectParams.set('text', sharedText);
        if (sharedTitle) redirectParams.set('title', sharedTitle);
        return Response.redirect(`/share?${redirectParams.toString()}`, 303);
      } catch {
        return Response.redirect('/', 303);
      }
    })()
  );
});
