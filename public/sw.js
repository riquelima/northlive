/* Service Worker for North Live iOS/Desktop PWA Push Notifications */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {
    title: "🔔 North Live",
    body: "Nova atualização na sua operação. Toque para abrir.",
    url: "/?tab=alertas",
    tag: "north-live-alert",
    badgeCount: 1,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      data.body = event.data.text() || data.body;
    }
  }

  const notifyPromise = self.registration.showNotification(data.title, {
    body: data.body,
    icon: "/brand/icon-192.png",
    badge: "/brand/icon-192.png",
    tag: data.tag || "north-live-alert",
    renotify: true,
    vibrate: [150, 75, 150],
    data: { url: data.url || "/?tab=alertas", payload: data },
  });

  const badgePromise =
    typeof navigator !== "undefined" &&
    typeof navigator.setAppBadge === "function" &&
    typeof data.badgeCount === "number"
      ? navigator.setAppBadge(data.badgeCount).catch(() => undefined)
      : Promise.resolve();

  const clientBroadcastPromise = self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((clients) => {
      for (const client of clients) {
        client.postMessage({ type: "NL_PUSH_RECEIVED", payload: data });
      }
    });

  event.waitUntil(Promise.all([notifyPromise, badgePromise, clientBroadcastPromise]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.postMessage({ type: "NL_NOTIFICATION_CLICK", url: targetUrl });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
