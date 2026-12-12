import test from 'node:test';
import assert from 'node:assert/strict';
import { localRequestAllowed } from '../scripts/local_acceptance_safety.mjs';

test('localRequestAllowed rejects userinfo spoofing, scheme downgrade/upgrade, and IPv6 mismatch', () => {
  const origin = 'http://127.0.0.1:4190';
  assert.equal(localRequestAllowed('https://127.0.0.1:4190/', origin), false);
  assert.equal(localRequestAllowed('http://127.0.0.1@evil.test:4190/', origin), false);
  assert.equal(localRequestAllowed('http://[::1]:4190/', origin), false);
  assert.equal(localRequestAllowed('http://localhost:4190/', origin), false);
  assert.equal(localRequestAllowed('http://127.0.0.1:4190/assets/main.js', origin), true);
  assert.equal(localRequestAllowed('http://127.0.0.1:9999/assets/main.js', origin), false);
  assert.equal(localRequestAllowed('not-a-valid-url', origin), false);
});

test('localRequestAllowed rejects fragment/query host smuggling and uppercase scheme downgrades', () => {
  const origin = 'http://127.0.0.1:4190';
  assert.equal(localRequestAllowed('http://evil.test#http://127.0.0.1:4190/', origin), false);
  assert.equal(localRequestAllowed('javascript:alert(1)', origin), false);
  assert.equal(localRequestAllowed('file:///etc/passwd', origin), false);
  assert.equal(localRequestAllowed('http://user:pass@127.0.0.1:4190/', origin), false);
  assert.equal(localRequestAllowed('http://127.0.0.1:4190/healthz?ok=1', origin), true);
});
