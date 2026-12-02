import test from 'node:test';
import assert from 'node:assert/strict';

// Filename sanitizer logic from background.js
function sanitizeFilename(name) {
  let clean = (name || '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').trim();
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  if (reserved.test(clean)) {
    clean = '_' + clean;
  }
  const chars = Array.from(clean);
  if (chars.length > 120) {
    clean = chars.slice(0, 120).join('');
  }
  return clean || 'ai-chat-export';
}

test('Sanitize Windows reserved device names', () => {
  assert.equal(sanitizeFilename('CON'), '_CON');
  assert.equal(sanitizeFilename('con.txt'), '_con.txt');
  assert.equal(sanitizeFilename('PRN'), '_PRN');
  assert.equal(sanitizeFilename('aux.md'), '_aux.md');
  assert.equal(sanitizeFilename('NUL'), '_NUL');
  assert.equal(sanitizeFilename('COM1'), '_COM1');
});

test('Sanitize illegal filename characters', () => {
  assert.equal(sanitizeFilename('Chat: What is 2 < 3 & 4 > 1? *test/path*'), 'Chat- What is 2 - 3 & 4 - 1- -test-path-');
});

test('Preserve Unicode surrogate pairs at 120 character truncation boundary (H26)', () => {
  const base119 = 'a'.repeat(119);
  const withEmoji = base119 + '🚀'; // 119 chars + 1 emoji (2 code units, 1 codepoint)
  const sanitized = sanitizeFilename(withEmoji);
  assert.equal(Array.from(sanitized).length, 120);
  assert.equal(sanitized.endsWith('🚀'), true);
});
