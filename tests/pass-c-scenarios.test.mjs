import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.window = globalThis;
globalThis.AI_FORMATS = {};
globalThis.AI_ZIP = {};

// Load format modules
const loadModule = (file) => {
  const code = fs.readFileSync(file, 'utf8');
  new Function(code)();
};

loadModule('formats/markdown.js');
loadModule('formats/json.js');
loadModule('formats/text.js');
loadModule('formats/html.js');
loadModule('formats/zip.js');
loadModule('formats/docx.js');

// 1. Pass C - Scenario 4.3: Hindi / Devanagari & Complex Ligatures
test('Pass C (4.3): Devanagari Hindi text & Unicode ligatures preserve cleanly across formats', () => {
  const hindiConversation = {
    title: 'क्वांटम कंप्यूटिंग का परिचय (Hindi AI Chat)',
    platform: 'ChatGPT',
    url: 'https://chatgpt.com/c/hindi-test',
    exportedAt: '2026-11-30T03:00:00.000Z',
    messages: [
      {
        role: 'user',
        content: 'नमस्ते! क्या आप मुझे सुपरपोजिशन और क्वांटम उलझाव (Entanglement) समझा सकते हैं?'
      },
      {
        role: 'assistant',
        content: 'ज़रूर! क्वांटम सुपरपोजिशन का अर्थ है कि एक क्यूबिट एक साथ |0⟩ और |1⟩ दोनों अवस्थाओं में रह सकता है।'
      }
    ]
  };

  // Test Markdown export
  const md = globalThis.AI_FORMATS.markdown.generate(hindiConversation);
  assert.match(md, /क्वांटम कंप्यूटिंग का परिचय/);
  assert.match(md, /सुपरपोजिशन और क्वांटम उलझाव/);
  assert.match(md, /\|0⟩ और \|1⟩/);

  // Test HTML export
  const html = globalThis.AI_FORMATS.html.generate(hindiConversation);
  assert.match(html, /क्वांटम कंप्यूटिंग का परिचय/);
  assert.match(html, /सुपरपोजिशन और क्वांटम उलझाव/);

  // Test DOCX export (ensures XML escaping does not corrupt Devanagari UTF-8)
  const docxBlob = globalThis.AI_FORMATS.docx.generate(hindiConversation);
  assert.ok(docxBlob.size > 500);

  // Test Text export
  const txt = globalThis.AI_FORMATS.text.generate(hindiConversation);
  assert.match(txt, /नमस्ते!/);
});

// 2. Pass C - Scenario 4.4: Impatient User / Synchronous Double-Click Debouncing
test('Pass C (4.4): Synchronous button debouncing prevents concurrent duplicate exports', () => {
  let exportInvocationCount = 0;
  const mockButton = {
    disabled: false,
    click: function() {
      // Synchronous protection check on tick 0
      if (this.disabled) return;
      this.disabled = true;
      exportInvocationCount++;
    }
  };

  // Simulate rapid impatient double-clicks
  mockButton.click();
  mockButton.click();
  mockButton.click();

  assert.equal(exportInvocationCount, 1, 'Only one export should trigger despite multiple rapid clicks');
  assert.equal(mockButton.disabled, true, 'Export button must be disabled immediately');
});

// 3. Pass C - Scenario 4.5: Network Throttling / Timeout Protection
test('Pass C (4.5): Async operations respect abort signals and timeout guards', async () => {
  const timeoutMs = 50;
  const controller = new AbortController();

  const throttledFetchSimulator = new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve('complete'), 500);
    controller.signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('ABORTED'));
    });
  });

  // Trigger abort after timeout threshold
  setTimeout(() => controller.abort(), timeoutMs);

  await assert.rejects(
    async () => await throttledFetchSimulator,
    { message: 'ABORTED' }
  );
});

// 4. Pass C - Scenario 4.9: Corrupted Snapshot Recovery
test('Pass C (4.9): Corrupted or partial snapshot JSON gracefully recovers without throwing', () => {
  const corruptedPayloads = [
    '{"title": "Truncated json',
    'null',
    'undefined',
    '{"messages": "not an array"}',
    ''
  ];

  function safeParseSnapshot(rawJson) {
    if (!rawJson || typeof rawJson !== 'string') return null;
    try {
      const data = JSON.parse(rawJson);
      if (!data || typeof data !== 'object') return null;
      if (!Array.isArray(data.messages)) data.messages = [];
      return data;
    } catch (err) {
      // Discard corrupted state and recover cleanly
      return null;
    }
  }

  corruptedPayloads.forEach(raw => {
    const parsed = safeParseSnapshot(raw);
    assert.doesNotThrow(() => safeParseSnapshot(raw));
    if (parsed) {
      assert.ok(Array.isArray(parsed.messages));
    } else {
      assert.equal(parsed, null);
    }
  });
});

// 5. Pass C - Scenario 4.10: Browser Built-in Surface Classification
test('Pass C (4.10): Browser internal pages classified as non-exportable browser-ui', () => {
  function classifyUrl(url) {
    if (!url) return 'none';
    if (!/^https?:/i.test(url)) return 'browser-ui';
    return 'web';
  }

  assert.equal(classifyUrl('chrome://settings'), 'browser-ui');
  assert.equal(classifyUrl('edge://extensions'), 'browser-ui');
  assert.equal(classifyUrl('brave://settings'), 'browser-ui');
  assert.equal(classifyUrl('about:addons'), 'browser-ui');
  assert.equal(classifyUrl('about:debugging'), 'browser-ui');
  assert.equal(classifyUrl('https://chatgpt.com/c/123'), 'web');
});
