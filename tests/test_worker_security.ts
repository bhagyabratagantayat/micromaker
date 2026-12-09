import assert from 'node:assert/strict';
import { FirebaseJwk, verifyFirebaseIdToken } from '../worker/firebaseAuth';
import { handleGroqRequest, isOriginAllowed, WorkerEnv } from '../worker/index';

function toBase64Url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createRsaTestPair(kid: string) {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );

  const publicJwk = (await crypto.subtle.exportKey('jwk', keyPair.publicKey)) as FirebaseJwk;
  publicJwk.kid = kid;
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';

  return {
    privateKey: keyPair.privateKey,
    publicJwk,
    signJwt: async (payload: Record<string, unknown>, headerKid = kid) => {
      const headerB64 = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: headerKid }));
      const payloadB64 = toBase64Url(JSON.stringify(payload));
      const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
      const sig = new Uint8Array(
        await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, signingInput)
      );
      return `${headerB64}.${payloadB64}.${toBase64Url(sig)}`;
    },
  };
}

async function runTests() {
  const nowSec = Math.floor(Date.now() / 1000);
  const { publicJwk, signJwt } = await createRsaTestPair('test-kid-1');
  const getJwks = async () => [publicJwk];

  const baseEnv: WorkerEnv = {
    GROQ_API_KEY: 'test-only-placeholder-value',
    GROQ_MODEL: 'openai/gpt-oss-120b',
    FIREBASE_PROJECT_ID: 'apnamicro',
    ALLOWED_ORIGINS: 'https://apnamicro.web.app,https://apnamicro.firebaseapp.com',
    ASSETS: {
      fetch: async () => new Response('ok', { status: 200 }),
    },
  };

  // 1. Origin allowlist checks (strict exact match, zero wildcards)
  const prodWorkerUrl = new URL('https://apnamicro.micromakertool.workers.dev/api/ai/groq');
  assert.equal(isOriginAllowed('https://apnamicro.micromakertool.workers.dev', prodWorkerUrl, baseEnv), true);
  assert.equal(isOriginAllowed('https://apnamicro.web.app', prodWorkerUrl, baseEnv), true);
  assert.equal(isOriginAllowed('https://apnamicro.firebaseapp.com', prodWorkerUrl, baseEnv), true);
  assert.equal(isOriginAllowed('https://evil.workers.dev', prodWorkerUrl, baseEnv), false);
  assert.equal(isOriginAllowed('https://evil.web.app', prodWorkerUrl, baseEnv), false);
  assert.equal(isOriginAllowed('https://evil.firebaseapp.com', prodWorkerUrl, baseEnv), false);
  assert.equal(isOriginAllowed('http://localhost:3000', prodWorkerUrl, baseEnv), false);
  assert.equal(isOriginAllowed(null, prodWorkerUrl, baseEnv, { requireOrigin: true }), false);

  // 2. Reject missing or unauthorized Origin on POST /api/ai/groq
  const noOriginRes = await handleGroqRequest(
    new Request(prodWorkerUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'generate', questionText: 'What is AI?' }),
    }),
    baseEnv
  );
  assert.equal(noOriginRes.status, 403);
  assert.equal(noOriginRes.headers.get('Access-Control-Allow-Origin'), null);

  const wildcardOriginRes = await handleGroqRequest(
    new Request(prodWorkerUrl, {
      method: 'POST',
      headers: {
        Origin: 'https://attacker.workers.dev',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode: 'generate', questionText: 'What is AI?' }),
    }),
    baseEnv
  );
  assert.equal(wildcardOriginRes.status, 403);
  assert.equal(wildcardOriginRes.headers.get('Access-Control-Allow-Origin'), null);

  // 3. Reject missing Authorization Bearer token
  const noAuthRes = await handleGroqRequest(
    new Request(prodWorkerUrl, {
      method: 'POST',
      headers: {
        Origin: 'https://apnamicro.web.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode: 'generate', questionText: 'What is AI?' }),
    }),
    baseEnv
  );
  assert.equal(noAuthRes.status, 401);

  // 4. Reject expired Firebase ID token
  const expiredToken = await signJwt({
    aud: 'apnamicro',
    iss: 'https://securetoken.google.com/apnamicro',
    sub: 'user-123',
    iat: nowSec - 4000,
    exp: nowSec - 10,
  });
  await assert.rejects(
    () => verifyFirebaseIdToken(expiredToken, { projectId: 'apnamicro', nowSec, getJwks }),
    /expired/i
  );

  const expiredWorkerRes = await handleGroqRequest(
    new Request(prodWorkerUrl, {
      method: 'POST',
      headers: {
        Origin: 'https://apnamicro.web.app',
        Authorization: `Bearer ${expiredToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mode: 'generate', questionText: 'What is AI?' }),
    }),
    baseEnv,
    { tokenVerifyOptions: { nowSec, getJwks } }
  );
  assert.equal(expiredWorkerRes.status, 401);

  // 5. Reject wrong project audience / issuer
  const wrongAudToken = await signJwt({
    aud: 'other-project',
    iss: 'https://securetoken.google.com/apnamicro',
    sub: 'user-123',
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  await assert.rejects(
    () => verifyFirebaseIdToken(wrongAudToken, { projectId: 'apnamicro', nowSec, getJwks }),
    /mismatch/i
  );

  // 6. Reject tampered signature
  const validToken = await signJwt({
    aud: 'apnamicro',
    iss: 'https://securetoken.google.com/apnamicro',
    sub: 'user-verified-1',
    email_verified: true,
    iat: nowSec - 10,
    auth_time: nowSec - 10,
    exp: nowSec + 3600,
  });
  const tamperedParts = validToken.split('.');
  const tamperedToken = `${tamperedParts[0]}.${tamperedParts[1]}.invalid_signature_bytes`;
  await assert.rejects(
    () => verifyFirebaseIdToken(tamperedToken, { projectId: 'apnamicro', nowSec, getJwks }),
    /signature|malformed/i
  );

  // 7. Accept valid RS256 Firebase token + allowed Origin and mock Groq upstream
  const validRes = await handleGroqRequest(
    new Request(prodWorkerUrl, {
      method: 'POST',
      headers: {
        Origin: 'https://apnamicro.web.app',
        Authorization: `Bearer ${validToken}`,
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.42',
      },
      body: JSON.stringify({ mode: 'generate', questionText: 'Explain binary search.', marks: 4 }),
    }),
    baseEnv,
    {
      tokenVerifyOptions: { nowSec, getJwks },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            model: 'openai/gpt-oss-120b',
            choices: [{ message: { content: '1. Definition\nBinary search divides sorted arrays in half.' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        ),
    }
  );
  assert.equal(validRes.status, 200);
  const validJson = (await validRes.json()) as { ok?: boolean; text?: string };
  assert.equal(validJson.ok, true);
  assert.ok(validJson.text?.includes('Binary search'));
  assert.equal(validRes.headers.get('Access-Control-Allow-Origin'), 'https://apnamicro.web.app');

  // 8. Enforce per-uid minute rate limit (max 25/min for user-verified-1)
  let rateLimitedStatus = 200;
  for (let i = 0; i < 30; i += 1) {
    const r = await handleGroqRequest(
      new Request(prodWorkerUrl, {
        method: 'POST',
        headers: {
          Origin: 'https://apnamicro.web.app',
          Authorization: `Bearer ${validToken}`,
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.42',
        },
        body: JSON.stringify({ mode: 'generate', questionText: `Q${i}`, marks: 2 }),
      }),
      baseEnv,
      {
        tokenVerifyOptions: { nowSec, getJwks },
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              model: 'openai/gpt-oss-120b',
              choices: [{ message: { content: '1. Answer\nOK' } }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          ),
      }
    );
    if (r.status === 429) {
      rateLimitedStatus = 429;
      assert.ok(Number(r.headers.get('Retry-After')) >= 1);
      break;
    }
  }
  assert.equal(rateLimitedStatus, 429);

  // 9. GET /api/ai/health works cleanly with requiresAuth: true
  const healthRes = await handleGroqRequest(
    new Request('https://apnamicro.micromakertool.workers.dev/api/ai/health', { method: 'GET' }),
    baseEnv
  );
  assert.equal(healthRes.status, 200);
  const healthJson = (await healthRes.json()) as { ok?: boolean; requiresAuth?: boolean };
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.requiresAuth, true);

  console.log('ALL WORKER SECURITY TESTS PASSED (9/9)');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
