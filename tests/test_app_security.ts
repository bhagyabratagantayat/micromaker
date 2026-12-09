import assert from 'node:assert/strict';
import * as legacySecurityModule from '../src/lib/security';
import { sanitizeSvgMarkup as clientSanitizeSvg } from '../src/lib/client/security';
import {
  clearByokSecrets,
  getByokSecrets,
  sanitizeByokEndpointUrl,
  saveByokSecrets,
} from '../src/lib/storage/indexedDbRepo';
import { sanitizeSafeSvg } from '../src/lib/svgSanitizer';
import { CONTENT_SECURITY_POLICY, serveAssetWithSecurityHeaders, WorkerEnv } from '../worker/index';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

async function runTests() {
  // 1. SVG DOMPurify sanitization tests
  const safeSvg =
    '<svg viewBox="0 0 100 50" width="100" height="50"><g><rect x="2" y="2" width="40" height="20" stroke="#111" fill="none"/><text x="10" y="15">Vcc</text></g></svg>';
  const cleanedSafe = sanitizeSafeSvg(safeSvg);
  assert.ok(cleanedSafe.includes('<svg') && cleanedSafe.includes('<rect') && cleanedSafe.includes('Vcc'));
  assert.equal(clientSanitizeSvg(safeSvg).includes('<rect'), true);
  assert.equal(legacySecurityModule.sanitizeSvgMarkup(safeSvg).includes('<rect'), true);

  const maliciousSvg =
    '<svg viewBox="0 0 100 100" onload="alert(1)"><style>body{background:url(https://evil.test/x)}</style><script>alert(2)</script><foreignObject><div>XSS</div></foreignObject><image href="https://evil.test/track.png" /><use href="#x" /><animate attributeName="href" to="javascript:alert(3)" /><rect x="1" y="1" width="10" height="10" onclick="alert(4)" /></svg>';
  const sanitizedMalicious = sanitizeSafeSvg(maliciousSvg);
  for (const forbidden of [
    '<script',
    'alert(',
    'onload',
    'onclick',
    '<style',
    'foreignObject',
    'foreignobject',
    '<image',
    '<use',
    '<animate',
    'evil.test',
    'javascript:',
  ]) {
    assert.equal(
      sanitizedMalicious.toLowerCase().includes(forbidden.toLowerCase()),
      false,
      `Forbidden pattern still present after sanitization: ${forbidden}`
    );
  }
  assert.ok(sanitizedMalicious.includes('<rect'));

  // 2. Unused fail-open auth helper checkApiAuth must be removed, keeping core helpers intact
  assert.equal('checkApiAuth' in legacySecurityModule, false);
  assert.equal('checkRateLimit' in legacySecurityModule, false);
  assert.equal(typeof legacySecurityModule.sanitizeSvgMarkup, 'function');
  assert.equal(typeof legacySecurityModule.sanitizeFileName, 'function');
  assert.equal(typeof legacySecurityModule.isPathInsideStorage, 'function');
  assert.equal(typeof legacySecurityModule.validateUploadedFile, 'function');

  // 3. BYOK sessionStorage migration, legacy localStorage scrub, & endpoint URL validation
  assert.equal(sanitizeByokEndpointUrl('https://api.openai.com/v1', false), 'https://api.openai.com/v1');
  assert.equal(sanitizeByokEndpointUrl('http://evil.example/v1', false), undefined);
  assert.equal(sanitizeByokEndpointUrl('javascript:alert(1)', true), undefined);
  assert.equal(sanitizeByokEndpointUrl('http://127.0.0.1:11434/', true), 'http://127.0.0.1:11434');

  const localStorageMock = createMemoryStorage();
  const sessionStorageMock = createMemoryStorage();
  localStorageMock.setItem('apna_micro_byok_keys_v1', JSON.stringify({ geminiApiKey: 'legacy-secret-must-purge' }));

  const globalObj = globalThis as unknown as { window?: { localStorage: Storage; sessionStorage: Storage } };
  const prevWindow = globalObj.window;
  globalObj.window = {
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
  };
  try {
    const initial = getByokSecrets();
    assert.deepEqual(initial, {});
    assert.equal(localStorageMock.getItem('apna_micro_byok_keys_v1'), null);

    saveByokSecrets({
      geminiApiKey: 'test-session-key',
      openaiBaseUrl: 'http://insecure.example.com',
      ollamaBaseUrl: 'http://127.0.0.1:11434',
    });
    assert.equal(localStorageMock.getItem('apna_micro_byok_keys_v1'), null);
    assert.ok(sessionStorageMock.getItem('apna_micro_byok_keys_session_v1')?.includes('test-session-key'));

    const loaded = getByokSecrets();
    assert.equal(loaded.geminiApiKey, 'test-session-key');
    assert.equal(loaded.openaiBaseUrl, undefined);
    assert.equal(loaded.ollamaBaseUrl, 'http://127.0.0.1:11434');

    clearByokSecrets();
    assert.equal(sessionStorageMock.getItem('apna_micro_byok_keys_session_v1'), null);
  } finally {
    globalObj.window = prevWindow;
  }

  // 4. Worker CSP & Security Headers on HTML static assets
  const mockEnv: WorkerEnv = {
    ASSETS: {
      fetch: async () =>
        new Response('<html><body>ok</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    },
  };
  const editorAssetRes = await serveAssetWithSecurityHeaders(
    new Request('https://apnamicro.micromakertool.workers.dev/editor/?id=123'),
    mockEnv
  );
  assert.equal(editorAssetRes.headers.get('Content-Security-Policy'), CONTENT_SECURITY_POLICY);
  assert.equal(editorAssetRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(editorAssetRes.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(editorAssetRes.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');

  console.log('ALL BATCH 2 SECURITY TESTS PASSED (4/4)');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
