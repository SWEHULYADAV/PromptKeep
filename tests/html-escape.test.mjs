import test from 'node:test';
import assert from 'node:assert/strict';

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeHref(url) {
  if (!url) return '#';
  const clean = String(url).trim();
  if (/^https?:\/\//i.test(clean) || clean.startsWith('data:')) {
    return escapeAttr(clean);
  }
  return '#';
}

test('HTML text escaping for special XML/HTML characters', () => {
  assert.equal(escapeHtml('<script>alert("XSS") & test</script>'), '&lt;script&gt;alert("XSS") &amp; test&lt;/script&gt;');
});

test('HTML attribute escaping prevents attribute breakout', () => {
  assert.equal(escapeAttr('hello" onmouseover="alert(1)'), 'hello&quot; onmouseover=&quot;alert(1)');
  assert.equal(escapeAttr("hello' onfocus='alert(1)"), 'hello&#39; onfocus=&#39;alert(1)');
});

test('Sanitize Href blocks javascript: and dangerous schemes', () => {
  assert.equal(sanitizeHref('javascript:alert(1)'), '#');
  assert.equal(sanitizeHref('vbscript:msgbox(1)'), '#');
  assert.equal(sanitizeHref('data:text/html,<script>alert(1)</script>'), 'data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(sanitizeHref('https://example.com/search?q=1&param=2'), 'https://example.com/search?q=1&amp;param=2');
});
