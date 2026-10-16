import "server-only";
import { readFileSync } from "node:fs";
import { createPrivateKey } from "node:crypto";
import { SignJWT } from "jose";

/**
 * Firebase Cloud Messaging, HTTP v1, called directly.
 *
 * The admin SDK is a large dependency for one HTTP call, and `jose` (already here for session
 * cookies) can mint the service-account JWT that FCM's OAuth endpoint exchanges for an access
 * token. Tokens are cached until a minute before they expire, so a burst of notifications
 * costs one token exchange, not one per message.
 */
type ServiceAccount = { project_id: string; client_email: string; private_key: string };

let cachedAccount: ServiceAccount | null | undefined;

function serviceAccount(): ServiceAccount | null {
  if (cachedAccount !== undefined) return cachedAccount;
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const file = process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
  try {
    const raw = inline?.trim() ? inline : file ? readFileSync(file, "utf8") : null;
    if (!raw) return (cachedAccount = null);
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      console.error("[push] service account JSON is missing project_id/client_email/private_key");
      return (cachedAccount = null);
    }
    return (cachedAccount = parsed);
  } catch (err) {
    console.error("[push] could not read the Firebase service account", err);
    return (cachedAccount = null);
  }
}

export const pushEnabled = () => serviceAccount() !== null;
export const pushProjectId = () => serviceAccount()?.project_id ?? null;

let token: { value: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount) {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(createPrivateKey(account.private_key));

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error_description?: string } | null;
  if (!res.ok || !body?.access_token) {
    throw new Error(`FCM auth failed (${res.status}): ${body?.error_description ?? "no access token"}`);
  }
  token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return token.value;
}

export type PushMessage = {
  title: string;
  body: string;
  /** Where clicking the notification should land. */
  link: string;
  /** Collapses same-subject notifications on the device instead of stacking them. */
  tag?: string;
  data?: Record<string, string>;
};

export type SendResult = { token: string; ok: boolean; status: number; error?: string; unregistered?: boolean };

/**
 * Sends one message to one device token. Returns rather than throws: a dead token is an
 * expected outcome (people clear site data), not an error the caller should unwind for.
 */
export async function sendToToken(deviceToken: string, msg: PushMessage): Promise<SendResult> {
  const account = serviceAccount();
  if (!account) return { token: deviceToken, ok: false, status: 0, error: "push_not_configured" };
  let auth: string;
  try {
    auth = await accessToken(account);
  } catch (err) {
    return { token: deviceToken, ok: false, status: 0, error: (err as Error).message };
  }

  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${auth}`, "content-type": "application/json" },
    body: JSON.stringify({
      message: {
        token: deviceToken,
        // Data-only on the web: the service worker builds the notification, so the click
        // handler can focus an open tab instead of opening a second one.
        data: { title: msg.title, body: msg.body, link: msg.link, tag: msg.tag ?? "logipulse", ...(msg.data ?? {}) },
        webpush: {
          headers: { Urgency: "high", TTL: "3600" },
          fcm_options: { link: msg.link },
        },
      },
    }),
  });

  if (res.ok) return { token: deviceToken, ok: true, status: res.status };
  const body = (await res.json().catch(() => null)) as { error?: { message?: string; status?: string; details?: { errorCode?: string }[] } } | null;
  const code = body?.error?.details?.find((d) => d.errorCode)?.errorCode ?? body?.error?.status;
  // UNREGISTERED / INVALID_ARGUMENT on the token itself means the device is gone for good.
  const unregistered = res.status === 404 || code === "UNREGISTERED" || code === "NOT_FOUND";
  return { token: deviceToken, ok: false, status: res.status, error: body?.error?.message ?? `HTTP ${res.status}`, unregistered };
}

export async function sendToTokens(tokens: string[], msg: PushMessage): Promise<SendResult[]> {
  if (tokens.length === 0) return [];
  return Promise.all(tokens.map((t) => sendToToken(t, msg)));
}
