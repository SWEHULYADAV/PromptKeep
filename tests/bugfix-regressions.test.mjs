import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('Format generators work in Service Worker context (window undefined) and default thinking/sources to true', () => {
  const swGlobal = {
    URL,
    Blob,
    TextEncoder,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    RegExp,
    Uint8Array,
    Uint32Array,
    DataView
  };
  swGlobal.globalThis = swGlobal;

  const files = [
    'formats/markdown.js',
    'formats/json.js',
    'formats/text.js',
    'formats/html.js',
    'formats/pdf.js',
    'formats/zip.js',
    'formats/docx.js'
  ];

  const ctx = vm.createContext(swGlobal);
  for (const f of files) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
  }

  assert.ok(ctx.AI_FORMATS.markdown);
  assert.ok(ctx.AI_FORMATS.json);
  assert.ok(ctx.AI_FORMATS.text);
  assert.ok(ctx.AI_FORMATS.html);
  assert.ok(ctx.AI_FORMATS.pdf);
  assert.ok(ctx.AI_FORMATS.zip);
  assert.ok(ctx.AI_FORMATS.docx);

  const conv = {
    title: 'Temp & Code Test',
    platform: 'Q&A Bot',
    url: 'https://example.com/c/1?a=1&b=2',
    exportedAt: '2026-12-01T00:00:00.000Z',
    temporary: true,
    temporaryMode: 'Temporary Chat',
    messages: [
      {
        role: 'user',
        content: 'Show nested fences'
      },
      {
        role: 'assistant',
        thinking: 'Considering nested markdown fences.',
        content: '````markdown\n```js\nconsole.log("hi");\n```\n````\n\nSee [Docs](https://example.com/docs?x=1&y=2).',
        sources: [{ title: 'Ref 1', url: 'https://example.com/ref?a=1&b=2' }]
      }
    ]
  };

  // Default options omitted: thinking, sources, and temporary notice must appear across ALL formats
  const txt = ctx.AI_FORMATS.text.generate(conv);
  assert.match(txt, /Considering nested markdown fences/);
  assert.match(txt, /\[SOURCES\]:/);
  assert.match(txt, /TEMPORARY:\s+YES/);

  const html = ctx.AI_FORMATS.html.generate(conv);
  assert.match(html, /Considering nested markdown fences/);
  assert.match(html, /Sources:/);
  assert.match(html, /Temporary Chat/);
  assert.doesNotMatch(html, /Q&amp;amp;A Bot/, 'Platform name must not be double-escaped');
  assert.match(html, /href="https:\/\/example\.com\/docs\?x=1&amp;y=2"/, 'Link href must not be double-escaped');
  assert.match(html, /console\.log\("hi"\);/, '4-backtick code block must render cleanly in HTML');
  assert.doesNotMatch(html, /````/, '4-backtick fence delimiters must not leak into HTML');

  const pdf = ctx.AI_FORMATS.pdf.generate(conv);
  assert.match(pdf, /window\.print\(\)/);
  assert.match(pdf, /Temporary Chat/);

  const docxBlob = ctx.AI_FORMATS.docx.generate(conv);
  assert.ok(docxBlob instanceof Blob);
  assert.ok(docxBlob.size > 500);

  const jsonNoThinking = JSON.parse(ctx.AI_FORMATS.json.generate(conv, { includeThinking: false, includeSources: false }));
  assert.equal(jsonNoThinking.temporary, true);
  assert.equal(jsonNoThinking.messages[1].thinking, undefined);
  assert.equal(jsonNoThinking.messages[1].sources, undefined);
});

test('content.js saves TempGuard snapshots using messages, propagates temporary flag, and rejects empty chats', async () => {
  const code = fs.readFileSync('content.js', 'utf8');
  let onMessageHandler = null;
  const savedStorage = {};

  const mockWindow = {
    location: { href: 'https://gemini.google.com/app/temp123', pathname: '/app/temp123', search: '?temporary-chat=true' },
    document: {
      title: 'Gemini',
      readyState: 'complete',
      querySelector: () => null,
      querySelectorAll: () => []
    },
    addEventListener: () => {},
    AI_PLATFORMS: {
      gemini: {
        id: 'gemini',
        name: 'Gemini',
        matches: (u) => u.includes('gemini.google.com'),
        detectTemporary: () => ({ temp: true, mode: 'Temporary Chat' }),
        extract: async (opts) => ({
          title: 'Temp Gemini Chat',
          platform: 'Gemini',
          url: 'https://gemini.google.com/app/temp123',
          exportedAt: new Date().toISOString(),
          messages: opts.returnEmpty ? [] : [
            { role: 'user', content: 'hello' },
            { role: 'assistant', content: 'hi', thinking: opts.includeThinking ? 'thought' : null }
          ]
        })
      }
    }
  };

  mockWindow.globalThis = mockWindow;
  mockWindow.window = mockWindow;
  mockWindow.browserAPI = {
    runtime: {
      onMessage: {
        addListener: (fn) => { onMessageHandler = fn; }
      }
    },
    storage: {
      local: {
        get: (keys, cb) => cb && cb({ tempGuardEnabled: false }),
        set: async (obj) => Object.assign(savedStorage, obj)
      }
    }
  };

  const fn = new Function('window', 'globalThis', 'document', code);
  fn(mockWindow, mockWindow, mockWindow.document);

  assert.ok(onMessageHandler, 'Message listener must be registered');

  // 1. Trigger temp snapshot -> must save messages with thinking
  await new Promise((resolve) => {
    onMessageHandler({ action: 'TRIGGER_TEMP_SNAPSHOT' }, {}, (res) => {
      assert.equal(res.success, true);
      resolve();
    });
  });

  const keys = Object.keys(savedStorage).filter(k => k.startsWith('tempguard:chat:'));
  assert.equal(keys.length, 1, 'TempGuard must save snapshot when platform returns messages');
  assert.equal(savedStorage[keys[0]].turnCount, 2);
  assert.equal(savedStorage[keys[0]].messages[1].thinking, 'thought');

  // 2. Extract conversation -> must propagate temporary metadata
  await new Promise((resolve) => {
    onMessageHandler({ action: 'EXTRACT_CONVERSATION', options: { includeThinking: true } }, {}, (res) => {
      assert.equal(res.success, true);
      assert.equal(res.data.temporary, true);
      assert.equal(res.data.temporaryMode, 'Temporary Chat');
      resolve();
    });
  });

  // 3. Empty extraction -> must return NOT_A_CHAT error object
  await new Promise((resolve) => {
    onMessageHandler({ action: 'EXTRACT_CONVERSATION', options: { returnEmpty: true } }, {}, (res) => {
      assert.equal(res.success, false);
      assert.equal(res.error.code, 'NOT_A_CHAT');
      resolve();
    });
  });
});

test('ChatGPT API extractor handles modern thoughts array, code interpreter, multimodal parts, and search citations', () => {
  globalThis.window = globalThis;
  globalThis.window.location = new URL('https://chatgpt.com/c/abc-123');
  globalThis.window.AI_PLATFORMS = {};
  globalThis.document = { title: 'ChatGPT', querySelector: () => null, querySelectorAll: () => [] };

  new Function(fs.readFileSync('platforms/shared.js', 'utf8'))();
  new Function(fs.readFileSync('platforms/chatgpt.js', 'utf8'))();

  const apiPayload = {
    title: 'Reasoning & Search Test',
    current_node: 'node-4',
    mapping: {
      'node-1': {
        id: 'node-1',
        parent: null,
        message: {
          id: 'm1',
          author: { role: 'user' },
          content: {
            content_type: 'multimodal_text',
            parts: [{ content_type: 'image_asset_pointer', asset_pointer: 'file-service://img1' }, 'Analyze this']
          }
        }
      },
      'node-2': {
        id: 'node-2',
        parent: 'node-1',
        message: {
          id: 'm2',
          author: { role: 'assistant' },
          content: {
            content_type: 'thoughts',
            thoughts: [
              { summary: 'Inspecting image', content: 'Looking at chart axes.' }
            ]
          }
        }
      },
      'node-3': {
        id: 'node-3',
        parent: 'node-2',
        message: {
          id: 'm3',
          author: { role: 'assistant' },
          recipient: 'python',
          content: {
            content_type: 'code',
            language: 'python',
            text: 'print(42)'
          }
        }
      },
      'node-4': {
        id: 'node-4',
        parent: 'node-3',
        message: {
          id: 'm4',
          author: { role: 'assistant' },
          content: {
            content_type: 'text',
            parts: ['Answer is 42\ue200cite\ue202turn0search0\ue201.']
          },
          metadata: {
            content_references: [
              {
                matched_text: '\ue200cite\ue202turn0search0\ue201',
                items: [{ title: 'Example Study', url: 'https://example.org/study' }]
              }
            ]
          }
        }
      }
    }
  };

  const res = globalThis.window.AI_PLATFORMS.chatgpt._extractFromApi(apiPayload, { includeThinking: true, includeSources: true });
  assert.equal(res.messages.length, 3);
  assert.match(res.messages[0].content, /\[Attachment: Uploaded Image\]/);
  assert.match(res.messages[0].content, /Analyze this/);
  assert.match(res.messages[1].content, /```python\nprint\(42\)\n```/);
  assert.match(res.messages[2].thinking, /Inspecting image/);
  assert.match(res.messages[2].thinking, /Looking at chart axes/);
  assert.doesNotMatch(res.messages[2].content, /\ue200/);
  assert.match(res.messages[2].content, /\[Example Study\]\(https:\/\/example\.org\/study\)/);
  assert.equal(res.messages[2].sources[0].url, 'https://example.org/study');
});

test('Google AI Mode allows www.google country domains and rejects spoofed hosts', () => {
  globalThis.window = globalThis;
  globalThis.window.AI_PLATFORMS = {};
  new Function(fs.readFileSync('platforms/aimode.js', 'utf8'))();

  const aimode = globalThis.window.AI_PLATFORMS.aimode;
  assert.equal(aimode.matches('https://www.google.co.in/search?q=test&udm=50'), true);
  assert.equal(aimode.matches('https://www.google.co.uk/search?q=test&udm=50'), true);
  assert.equal(aimode.matches('https://www.google.com/ai'), true);
  assert.equal(aimode.matches('https://google.com.evil.example/search?q=test&udm=50'), false);
});

test('Arena.ai keeps user prompts starting with model keywords while still filtering model badges', async () => {
  globalThis.window = globalThis;
  globalThis.window.location = new URL('https://arena.ai/c/test');
  globalThis.window.AI_PLATFORMS = {};
  new Function(fs.readFileSync('platforms/shared.js', 'utf8'))();
  new Function(fs.readFileSync('platforms/arena.js', 'utf8'))();

  // Verify via clean prompt inside mock DOM
  const makeNode = (tag, cls, text) => ({
    nodeType: 1,
    tagName: tag.toUpperCase(),
    className: cls,
    _text: text,
    children: [],
    parentElement: null,
    get textContent() { return this._text || this.children.map(c => c.textContent).join(' '); },
    get innerText() { return this.textContent; },
    get attributes() { return []; },
    getAttribute(n) { return n === 'class' ? this.className : null; },
    hasAttribute(n) { return n === 'class' && Boolean(this.className); },
    setAttribute() {},
    removeAttribute() {},
    contains(o) { return this.children.includes(o); },
    closest() { return null; },
    querySelector(s) { return this.querySelectorAll(s)[0] || null; },
    querySelectorAll(s) {
      const out = [];
      const parts = s.split(',').map(p => p.trim());
      const walk = (n) => {
        for (const c of n.children) {
          for (const p of parts) {
            if ((p === '.prose' && c.className.includes('prose')) ||
                (p.includes('user-prompt') && c.className.includes('user-prompt')) ||
                (p.includes('model-name') && c.className.includes('model-name'))) {
              out.push(c);
              break;
            }
          }
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    cloneNode() {
      const copy = makeNode(tag, this.className, this._text);
      copy.children = this.children.map(c => c.cloneNode(true));
      return copy;
    },
    remove() {}
  });

  const root = makeNode('div', 'chat', '');
  const u = makeNode('div', 'user-prompt', 'chatgpt explain recursion simply');
  const card = makeNode('div', 'card', '');
  const badge = makeNode('span', 'model-name', 'claude-haiku-5.5-high');
  const ans = makeNode('div', 'prose', 'Recursion is when a function calls itself.');
  card.children.push(badge, ans);
  badge.parentElement = card;
  ans.parentElement = card;
  root.children.push(u, card);
  u.parentElement = root;
  card.parentElement = root;

  globalThis.document = {
    title: 'Arena AI',
    body: root,
    querySelector: (s) => root.querySelector(s),
    querySelectorAll: (s) => root.querySelectorAll(s)
  };

  const res = await globalThis.window.AI_PLATFORMS.arena.extract();
  assert.equal(res.messages.length, 2);
  assert.equal(res.messages[0].role, 'user');
  assert.equal(res.messages[0].content, 'chatgpt explain recursion simply');
  assert.equal(res.messages[1].model, 'claude-haiku-5.5-high');
});

test('Firefox Promise-only browser API works without passing callback functions to tabs.sendMessage / downloads.download', async () => {
  let msgHandler = null;
  let downloadedOpts = null;

  const firefoxBrowser = {
    runtime: {
      onInstalled: { addListener: () => {} },
      onStartup: { addListener: () => {} },
      onMessage: { addListener: (fn) => { msgHandler = fn; } },
      sendMessage: async () => ({})
    },
    tabs: {
      sendMessage: async (tabId, msg, opts) => {
        if (typeof opts === 'function') {
          throw new TypeError('Expected object instead of function');
        }
        return {
          success: true,
          data: {
            title: 'Firefox Test',
            platform: 'Claude',
            url: 'https://claude.ai/chat/1',
            exportedAt: '2026-12-01T00:00:00.000Z',
            messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }]
          }
        };
      }
    },
    downloads: {
      download: async (opts, cb) => {
        if (typeof cb === 'function') {
          throw new TypeError('downloads.download takes no callback in browser.*');
        }
        downloadedOpts = opts;
        return 77;
      }
    },
    alarms: { create: () => {}, onAlarm: { addListener: () => {} } },
    storage: { local: { get: async () => ({}), remove: async () => {} } }
  };

  const ctx = vm.createContext({
    browser: firefoxBrowser,
    browserAPI: firefoxBrowser,
    URL: { createObjectURL: () => 'blob:moz-extension://123/abc', revokeObjectURL: () => {} },
    Blob,
    TextEncoder,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    RegExp,
    Map,
    Uint8Array,
    Uint32Array,
    DataView,
    Promise,
    setTimeout,
    clearTimeout,
    console
  });
  ctx.globalThis = ctx;

  for (const f of ['formats/markdown.js', 'formats/json.js', 'formats/text.js', 'formats/html.js', 'formats/pdf.js', 'formats/zip.js', 'formats/docx.js', 'background.js']) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
  }

  assert.ok(msgHandler, 'background.js must register runtime listener');

  await new Promise((resolve) => {
    msgHandler({
      action: 'START_BACKGROUND_EXPORT',
      jobId: 'ff_job_1',
      tabId: 10,
      format: 'markdown',
      options: { includeThinking: true, includeSources: true }
    }, {}, () => resolve());
  });

  // Allow async export pipeline to settle
  await new Promise(r => setTimeout(r, 50));

  assert.ok(downloadedOpts, 'Firefox download must be invoked via Promise without callback argument');
  assert.match(downloadedOpts.filename, /Claude - Firefox Test/);
});


