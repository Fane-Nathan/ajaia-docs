/**
 * Signed HTTP-only cookie session helpers using Web Crypto HMAC-SHA256
 * with constant-time verification (`crypto.subtle.timingSafeEqual`).
 */

export const SESSION_COOKIE_NAME = "ajaia_session";
const LOCAL_DEV_FALLBACK_SECRET = "ajaia-docs-local-dev-only-session-secret-do-not-use-in-prod";

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

export function resolveSessionSecret(envSecret?: string): string {
  if (envSecret && envSecret.trim().length >= 16) {
    return envSecret.trim();
  }
  return LOCAL_DEV_FALLBACK_SECRET;
}

export async function signSessionToken(userId: string, secret: string): Promise<string> {
  const payload = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify({ uid: userId, iat: Math.floor(Date.now() / 1000) })),
  );
  const key = await importHmacKey(secret);
  const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const sig = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token: string, secret: string): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const providedSig = base64UrlToBytes(sigB64);
  if (!providedSig) return null;

  const key = await importHmacKey(secret);
  const expectedBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const expectedSig = new Uint8Array(expectedBuf);

  if (providedSig.byteLength !== expectedSig.byteLength) return null;

  // Use Workers' constant-time comparison when available, with constant-time XOR fallback for Node tests.
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean;
  };
  let valid = false;
  if (typeof subtle.timingSafeEqual === "function") {
    valid = subtle.timingSafeEqual(providedSig, expectedSig);
  } else {
    let diff = 0;
    for (let i = 0; i < expectedSig.length; i++) {
      diff |= providedSig[i] ^ expectedSig[i];
    }
    valid = diff === 0;
  }
  if (!valid) return null;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as { uid?: unknown };
    return typeof parsed.uid === "string" && parsed.uid.length > 0 ? parsed.uid : null;
  } catch {
    return null;
  }
}

export function buildSessionCookie(token: string, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=604800", // 7 days
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function readCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      return rest.join("=") || null;
    }
  }
  return null;
}
