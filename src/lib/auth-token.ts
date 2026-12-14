// Pure Web Crypto helpers: usable from proxy.ts and from server code.

export const AUTH_COOKIE = "tv_auth";
export const ME_COOKIE = "tv_me";
export const AUTH_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

const encoder = new TextEncoder();

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
  return "dev-only-insecure-secret";
}

async function hmac(message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Buffer.from(sig).toString("base64url");
}

/**
 * Token = HMAC over the current password, so changing SITE_PASSWORD logs everyone out.
 */
export async function createAuthToken(): Promise<string> {
  return hmac(`tourvatis:${process.env.SITE_PASSWORD ?? ""}`);
}

export async function isValidAuthToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const expected = await createAuthToken();
  if (token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
