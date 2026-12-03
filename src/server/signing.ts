import { createHmac, timingSafeEqual } from "node:crypto";

export function sign(secret: string, purpose: string, payload: unknown): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(secret, purpose, body)}`;
}

/** Returns the verified payload, or undefined for any malformed or tampered input. */
export function verify(secret: string, purpose: string, token: string): unknown {
  const parts = token.split(".");
  if (parts.length !== 2) return undefined;
  const [body, signature] = parts as [string, string];
  const expected = Buffer.from(mac(secret, purpose, body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return undefined;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
}

function mac(secret: string, purpose: string, body: string): string {
  const key = createHmac("sha256", secret).update(`bookfall:${purpose}`).digest();
  return createHmac("sha256", key).update(body).digest("base64url");
}
