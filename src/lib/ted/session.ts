export interface CroSessionClaims {
  email: string;
  name: string;
  photo: string;
  exp: number;
}

// CRO's own session lifetime — independent of TED. There is deliberately no background refresh
// tied to TED's session state (TED logging out must NOT log CRO out — SSO is for login only, not
// single logout), so this is the actual time a user gets before CRO requires them to reconfirm via
// "Continue with TED" (which itself needs no second TED login if TED is still signed in).
const SESSION_TTL_SECONDS = 20 * 60;

// Web Crypto (not Node's `crypto` module) on purpose: this file is imported by middleware, which
// runs in the Edge Runtime and has no Node crypto module — `crypto.subtle` is the one HMAC API
// available in both Edge and Node, so route handlers and middleware share the exact same code path.

/**
 * CRO's own credential, issued directly from a verified TED ticket — the same shape/HMAC scheme
 * as the ticket itself, but signed with a secret only CRO knows (CRO_SESSION_SECRET), never
 * TED_SSO_SECRET. This is the sole authority middleware consults to decide whether a request is
 * let into CRO; it never depends on a network call, so an unrelated outage elsewhere (e.g.
 * Supabase Auth) can never lock out a user TED has already vouched for.
 */
export async function signCroSession(claims: { email: string; name: string; photo: string }): Promise<string> {
  const secret = requireSecret();
  const payload = JSON.stringify({
    email: claims.email,
    name: claims.name,
    photo: claims.photo,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  });
  const payloadB64 = toBase64Url(new TextEncoder().encode(payload));
  const sig = toBase64Url(await hmacSha256(secret, payload));
  return `${payloadB64}.${sig}`;
}

export async function verifyCroSession(token: string | undefined | null): Promise<CroSessionClaims | null> {
  const secret = process.env.CRO_SESSION_SECRET;
  if (!secret || !token) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  let payload: string;
  try {
    payload = new TextDecoder().decode(fromBase64Url(payloadB64));
  } catch {
    return null;
  }

  let sigBytes: Uint8Array;
  try {
    sigBytes = fromBase64Url(sig);
  } catch {
    return null;
  }
  const expectedBytes = await hmacSha256(secret, payload);
  if (!timingSafeEqualBytes(sigBytes, expectedBytes)) {
    return null;
  }

  let claims: CroSessionClaims;
  try {
    claims = JSON.parse(payload);
  } catch {
    return null;
  }

  if (!claims?.email || !Number.isFinite(claims.exp) || Date.now() / 1000 > claims.exp) {
    return null;
  }
  return claims;
}

function requireSecret(): string {
  const secret = process.env.CRO_SESSION_SECRET;
  if (!secret) throw new Error('CRO_SESSION_SECRET is not configured');
  return secret;
}

async function hmacSha256(secret: string, payload: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return new Uint8Array(sig);
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
