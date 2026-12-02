import test from 'node:test';
import assert from 'node:assert/strict';

function sanitizeHtmlForCSP(html) {
  return (html || '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\s+on[a-zA-Z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

test('CSP Sanitizer strips inline event handlers (onload, onerror, onclick, onmouseover)', () => {
  const googleSearchSnippet = `
    <div jscontroller="wa:123" jsaction="rcuQ6b:npT2Wc">
      <h3>Google AI Overview Result</h3>
      <p>Here is an explanation of the algorithm.</p>
      <img src="data:image/png;base64,iVBORw0KGgoAAA..."
           onload="google.aft(this)"
           onerror="google.error(this)"
           alt="Algorithm Chart" />
      <button onclick="google.r(this)" onmouseover='alert(1)' onfocus=doBadThings()>More info</button>
      <script>console.log('malicious inline script');</script>
    </div>
  `;

  const clean = sanitizeHtmlForCSP(googleSearchSnippet);

  // Assert inline event handlers are completely removed
  assert.doesNotMatch(clean, /\bonload\b/i);
  assert.doesNotMatch(clean, /\bonerror\b/i);
  assert.doesNotMatch(clean, /\bonclick\b/i);
  assert.doesNotMatch(clean, /\bonmouseover\b/i);
  assert.doesNotMatch(clean, /\bonfocus\b/i);
  assert.doesNotMatch(clean, /google\.aft/);
  assert.doesNotMatch(clean, /google\.error/);

  // Assert scripts are stripped
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /malicious inline script/);

  // Assert valid content and attributes are preserved
  assert.match(clean, /Google AI Overview Result/);
  assert.match(clean, /alt="Algorithm Chart"/);
  assert.match(clean, /src="data:image\/png;base64,iVBORw0KGgoAAA\.\.\."/);
});
