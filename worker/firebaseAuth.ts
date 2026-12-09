/**
 * Edge-native Firebase ID Token verifier using Web Crypto (RS256 + Google JWKS).
 * Zero external runtime dependencies; compatible with Cloudflare Workers and Node >= 20.
 */

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_JWKS_TTL_MS = 5 * 60 * 1000;
const CLOCK_SKEW_SEC = 60;

export interface FirebaseJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
  exp: number;
}

export interface VerifyTokenOptions {
  projectId: string;
  nowSec?: number;
  getJwks?: (forceRefresh: boolean) => Promise<FirebaseJwk[]>;
}

export class FirebaseAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'FirebaseAuthError';
    this.status = status;
  }
}

let cachedJwks: { keys: FirebaseJwk[]; expiresAt: number } | null = null;

function parseCacheControlMaxAgeMs(headerValue: string | null): number {
  if (!headerValue) return DEFAULT_JWKS_TTL_MS;
  const match = headerValue.match(/max-age=(\d+)/i);
  if (!match) return DEFAULT_JWKS_TTL_MS;
  const sec = Number(match[1]);
  if (!Number.isFinite(sec) || sec <= 0) return DEFAULT_JWKS_TTL_MS;
  return Math.min(Math.max(sec * 1000, 30_000), 6 * 60 * 60 * 1000);
}

async function fetchGoogleFirebaseJwks(forceRefresh = false): Promise<FirebaseJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }

  const res = await fetch(FIREBASE_JWKS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cf: { cacheTtl: forceRefresh ? 0 : 300 },
  } as RequestInit);

  if (!res.ok) {
    throw new FirebaseAuthError('Unable to verify authentication keys.', 503);
  }

  const data = (await res.json()) as { keys?: FirebaseJwk[] };
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw new FirebaseAuthError('Invalid Firebase public key set.', 503);
  }

  const ttlMs = parseCacheControlMaxAgeMs(res.headers.get('Cache-Control'));
  cachedJwks = {
    keys: data.keys,
    expiresAt: now + ttlMs,
  };
  return data.keys;
}

function base64UrlToUint8Array(segment: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new FirebaseAuthError('Malformed token encoding.');
  }
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJsonSegment<T>(segment: string): T {
  try {
    const bytes = base64UrlToUint8Array(segment);
    const jsonText = new TextDecoder().decode(bytes);
    return JSON.parse(jsonText) as T;
  } catch (err) {
    if (err instanceof FirebaseAuthError) throw err;
    throw new FirebaseAuthError('Malformed authentication token.');
  }
}

export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyTokenOptions
): Promise<VerifiedFirebaseToken> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new FirebaseAuthError('Missing authentication token.');
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new FirebaseAuthError('Malformed authentication token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJsonSegment<{ alg?: unknown; kid?: unknown; typ?: unknown }>(headerB64);
  const payload = decodeJsonSegment<{
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
    email_verified?: unknown;
  }>(payloadB64);

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid.trim()) {
    throw new FirebaseAuthError('Unsupported or missing token signing metadata.');
  }

  const expectedProjectId = options.projectId.trim();
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;
  const nowSec = typeof options.nowSec === 'number' ? options.nowSec : Math.floor(Date.now() / 1000);

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    throw new FirebaseAuthError('Authentication token has expired.');
  }
  if (
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSec + CLOCK_SKEW_SEC
  ) {
    throw new FirebaseAuthError('Invalid token issued-at timestamp.');
  }
  if (
    payload.auth_time !== undefined &&
    (typeof payload.auth_time !== 'number' ||
      !Number.isFinite(payload.auth_time) ||
      payload.auth_time > nowSec + CLOCK_SKEW_SEC)
  ) {
    throw new FirebaseAuthError('Invalid authentication time claim.');
  }
  if (payload.aud !== expectedProjectId || payload.iss !== expectedIssuer) {
    throw new FirebaseAuthError('Authentication token project mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0 || payload.sub.length > 128) {
    throw new FirebaseAuthError('Authentication token missing subject.');
  }

  const loadJwks = options.getJwks || fetchGoogleFirebaseJwks;
  let jwks = await loadJwks(false);
  let matchingKey = jwks.find((k) => k.kid === header.kid);
  if (!matchingKey) {
    jwks = await loadJwks(true);
    matchingKey = jwks.find((k) => k.kid === header.kid);
  }

  if (!matchingKey) {
    throw new FirebaseAuthError('Signing key not recognized.');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    matchingKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signatureBytes = base64UrlToUint8Array(signatureB64);
  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const validSignature = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes as BufferSource,
    signingInput as BufferSource
  );

  if (!validSignature) {
    throw new FirebaseAuthError('Invalid authentication token signature.');
  }

  return {
    uid: payload.sub.trim(),
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: Boolean(payload.email_verified),
    exp: payload.exp,
  };
}
