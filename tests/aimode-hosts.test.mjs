import test from 'node:test';
import assert from 'node:assert/strict';

const ALLOWED_GOOGLE_HOSTS = [
  'www.google.com',
  'google.com',
  'google.co.in',
  'google.co.uk',
  'google.ca',
  'google.com.au',
  'google.de',
  'google.fr',
  'google.co.jp',
  'google.com.br',
  'google.es',
  'google.it'
];

function isAllowedGoogleHost(hostname) {
  return ALLOWED_GOOGLE_HOSTS.includes((hostname || '').toLowerCase());
}

test('Allow-list accepts valid Google country domains', () => {
  assert.equal(isAllowedGoogleHost('google.com.au'), true);
  assert.equal(isAllowedGoogleHost('google.co.in'), true);
  assert.equal(isAllowedGoogleHost('www.google.com'), true);
  assert.equal(isAllowedGoogleHost('google.co.uk'), true);
  assert.equal(isAllowedGoogleHost('google.de'), true);
});

test('Allow-list strictly rejects spoofed and subdomain attack domains (FINDING-10 / H10)', () => {
  assert.equal(isAllowedGoogleHost('google.com.evil.example'), false);
  assert.equal(isAllowedGoogleHost('evilgoogle.com'), false);
  assert.equal(isAllowedGoogleHost('notgoogle.com'), false);
  assert.equal(isAllowedGoogleHost('google.com.attacker.io'), false);
});
