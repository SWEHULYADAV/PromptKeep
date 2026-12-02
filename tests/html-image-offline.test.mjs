import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('HTML export strictly forbids remote images and enforces offline data URLs (R0-2)', () => {
  globalThis.window = globalThis;
  const htmlModuleCode = fs.readFileSync('formats/html.js', 'utf8');
  new Function(htmlModuleCode)();
  const formatHTML = (conv, opts) => globalThis.AI_FORMATS.html.generate(conv, opts);

  const conversation = {
    title: 'R0-2 Test Chat with 2 Images',
    url: 'https://chatgpt.com/c/test-chat',
    model: 'GPT-4o',
    exportedAt: new Date().toISOString(),
    messages: [
      {
        role: 'user',
        content: 'Look at image 1: ![Data Image](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=) and image 2: ![Remote Image](https://example.com/photo.png)'
      },
      {
        role: 'assistant',
        content: 'Here is an inline tag attempt: <img src="https://attacker.com/leak.png" alt="broken" />'
      }
    ]
  };

  const rendered = formatHTML(conversation);

  // Assert that zero remote <img src="https are present
  const remoteImgMatches = rendered.match(/<img[^>]+src=["']https?:/gi) || [];
  assert.equal(remoteImgMatches.length, 0, 'Zero remote http/https img tags allowed in HTML export');

  // Assert data URL image is kept
  assert.match(rendered, /<img[^>]+src="data:image\/png;base64,/);

  // Assert remote image got converted to placeholder box
  assert.match(rendered, /class="img-placeholder"/);
});
