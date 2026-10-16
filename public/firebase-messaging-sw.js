/* global importScripts, firebase, clients */
/**
 * Firebase Cloud Messaging service worker.
 *
 * It must live at the origin root under this exact name — that is where the Firebase SDK
 * looks for it. Config arrives as query parameters because a service worker cannot read the
 * app's environment; these are the public Firebase web values, which are safe in the browser.
 */
importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js");

const params = new URLSearchParams(self.location.search);
const config = {
  apiKey: params.get("apiKey"),
  authDomain: params.get("authDomain"),
  projectId: params.get("projectId"),
  storageBucket: params.get("storageBucket"),
  messagingSenderId: params.get("messagingSenderId"),
  appId: params.get("appId"),
};

if (config.projectId && config.apiKey) {
  try {
    firebase.initializeApp(config);
    const messaging = firebase.messaging();

    // Messages are sent data-only, so this handler decides how every background notification
    // looks and where it goes. That keeps the click target under our control.
    messaging.onBackgroundMessage((payload) => {
      const d = payload.data || {};
      self.registration.showNotification(d.title || "LogiPulse", {
        body: d.body || "",
        icon: "/icon-192.png",
        badge: "/icon-badge.png",
        tag: d.tag || "logipulse",
        renotify: true,
        data: { link: d.link || "/", type: d.type || "" },
      });
    });
  } catch (err) {
    // A bad config must not take the whole worker down: without this, the script fails to
    // evaluate, the registration never activates, and push subscription then fails with
    // "no active Service Worker".
    console.error("[sw] Firebase messaging unavailable", err);
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/";
  const target = new URL(link, self.location.origin).href;
  // Focus an already-open LogiPulse tab and navigate it, rather than piling up new windows.
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return clients.openWindow(target);
    }),
  );
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
