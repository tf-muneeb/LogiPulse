"use client";

import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getMessaging, getToken, isSupported, onMessage, deleteToken, type Messaging } from "firebase/messaging";
import { api } from "./api";

/**
 * Web push, client half. The server addresses devices by FCM registration token, which the
 * Firebase SDK obtains from a service worker registration plus the VAPID key.
 *
 * Everything here degrades quietly: no config, no service worker support, a denied permission
 * or a browser that can't do push all end with `supported: false` rather than an exception.
 * The in-app notification feed is the fallback, so nothing is ever lost.
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

export const pushConfigured = () => !!config.projectId && !!config.apiKey && !!VAPID_KEY;

/** Push needs a secure context: https, or localhost during development. */
export function secureContextOk() {
  if (typeof window === "undefined") return false;
  return window.isSecureContext || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
}

export type PushState = {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  token: string | null;
  reason?: string;
};

export function pushPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

let app: FirebaseApp | null = null;
let messaging: Messaging | null = null;

function firebaseApp() {
  if (!app) app = getApps()[0] ?? initializeApp(config);
  return app;
}

/**
 * The SDK looks for this worker at the origin root; config travels as query parameters.
 *
 * It must be *active* before a token is requested. On a first visit the registration is still
 * installing, and subscribing against it fails with "no active Service Worker" — which is
 * exactly the first-run path, so it is waited for here rather than hoped for.
 */
async function registerServiceWorker() {
  const qs = new URLSearchParams(Object.entries(config).filter(([, v]) => !!v) as [string, string][]);
  const registration = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${qs}`, { scope: "/" });
  if (registration.active) return registration;
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("The notification service worker didn't start in time.")), 10_000);
    const worker = registration.installing ?? registration.waiting;
    if (!worker) {
      clearTimeout(timeout);
      resolve();
      return;
    }
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") {
        clearTimeout(timeout);
        resolve();
      } else if (worker.state === "redundant") {
        clearTimeout(timeout);
        reject(new Error("The notification service worker failed to start."));
      }
    });
  });
  await navigator.serviceWorker.ready;
  return registration;
}

async function getMessagingInstance() {
  if (messaging) return messaging;
  if (!(await isSupported())) return null;
  messaging = getMessaging(firebaseApp());
  return messaging;
}

/**
 * Asks for permission if needed, obtains a token and registers it with the server.
 * Safe to call repeatedly: FCM returns the same token, and the server upsert refreshes it.
 */
export async function enablePush(opts: { prompt?: boolean } = {}): Promise<PushState> {
  if (!pushConfigured()) return { supported: false, permission: pushPermission(), token: null, reason: "Push isn't configured for this deployment." };
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("Notification" in window)) {
    return { supported: false, permission: "unsupported", token: null, reason: "This browser can't receive web push notifications." };
  }
  if (!secureContextOk()) {
    return { supported: false, permission: pushPermission(), token: null, reason: "Push needs HTTPS. On http it only works on localhost." };
  }

  let permission = Notification.permission;
  if (permission === "default" && opts.prompt) permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      supported: true,
      permission,
      token: null,
      reason: permission === "denied" ? "Notifications are blocked for this site. Allow them in your browser's site settings." : "Notifications haven't been allowed yet.",
    };
  }

  try {
    const m = await getMessagingInstance();
    if (!m) return { supported: false, permission, token: null, reason: "This browser doesn't support the Firebase messaging SDK." };
    const serviceWorkerRegistration = await registerServiceWorker();
    const token = await getToken(m, { vapidKey: VAPID_KEY, serviceWorkerRegistration });
    if (!token) return { supported: true, permission, token: null, reason: "The browser didn't return a push token." };
    await api("/api/notifications/devices", { method: "PUT", json: { token, userAgent: navigator.userAgent.slice(0, 300) } });
    return { supported: true, permission, token };
  } catch (err) {
    console.error("[push] could not register", err);
    return { supported: true, permission, token: null, reason: (err as Error).message || "Couldn't register this device for push." };
  }
}

/** Removes this device: deletes the FCM token and tells the server to stop addressing it. */
export async function disablePush(token: string | null) {
  try {
    if (token) await api("/api/notifications/devices", { method: "DELETE", json: { token } });
    const m = await getMessagingInstance();
    if (m) await deleteToken(m);
  } catch (err) {
    console.error("[push] could not unregister", err);
  }
}

/**
 * Foreground messages. FCM does not raise a system notification while the tab is focused —
 * that is the app's job, and here it becomes an in-app toast instead, which is less intrusive
 * and already matches how the rest of the app talks.
 */
export async function onForegroundMessage(fn: (msg: { title: string; body: string; link: string; type?: string; orderId?: string }) => void) {
  if (!pushConfigured()) return () => {};
  const m = await getMessagingInstance();
  if (!m) return () => {};
  return onMessage(m, (payload) => {
    const d = (payload.data ?? {}) as Record<string, string>;
    if (!d.title) return;
    fn({ title: d.title, body: d.body ?? "", link: d.link ?? "/", type: d.type, orderId: d.orderId || undefined });
  });
}
