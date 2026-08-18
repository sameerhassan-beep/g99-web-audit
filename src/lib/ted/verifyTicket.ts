import { createHmac, timingSafeEqual } from 'crypto';

export interface TedTicketClaims {
  email: string;
  name: string;
  photo: string;
  exp: number;
}

/**
 * Verifies a TED SSO ticket: base64url(JSON {email,name,photo,exp}) + "." + HMAC-SHA256 of that
 * JSON string, signed with TED_SSO_SECRET (must equal TED backend's web.audit.sso.secret). Same
 * shape as website-build-tool's verifyTedSsoTicket. Returns the claims on success, or null on any
 * failure — expired, bad signature, malformed, or secret unset.
 */
export function verifyTedSsoTicket(token: string | null | undefined): TedTicketClaims | null {
  const secret = process.env.TED_SSO_SECRET;
  if (!secret || !token) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  let payload: string;
  try {
    payload = Buffer.from(payloadB64, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  let claims: TedTicketClaims;
  try {
    claims = JSON.parse(payload);
  } catch {
    return null;
  }

  if (!claims || !claims.email || !Number.isFinite(claims.exp) || Date.now() / 1000 > claims.exp) {
    return null;
  }
  return claims;
}
