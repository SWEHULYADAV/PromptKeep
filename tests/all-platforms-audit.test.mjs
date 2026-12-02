import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Mock DOM elements for multi-platform unit tests
class MockElement {
  constructor(tagName, attrs = {}, text = '') {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.attrs = { ...attrs };
    this.className = attrs.class || '';
    this._text = text;
    this.children = [];
    this.parentElement = null;
  }

  get textContent() {
    if (this._text) return this._text;
    return this.children.map(c => c.textContent).join(' ');
  }

  set textContent(val) {
    this._text = val;
  }

  get innerText() {
    return this.textContent;
  }

  getAttribute(name) {
    if (name === 'class') return this.className || '';
    return this.attrs[name] !== undefined ? this.attrs[name] : null;
  }

  hasAttribute(name) {
    if (name === 'class') return Boolean(this.className);
    return this.attrs[name] !== undefined;
  }

  setAttribute(name, val) {
    this.attrs[name] = val;
    if (name === 'class') this.className = val;
  }

  removeAttribute(name) {
    delete this.attrs[name];
    if (name === 'class') this.className = '';
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  contains(other) {
    if (!other) return false;
    let curr = other.parentElement;
    while (curr) {
      if (curr === this) return true;
      curr = curr.parentElement;
    }
    return false;
  }

  closest(selector) {
    let curr = this;
    while (curr) {
      const parts = selector.split(',').map(s => s.trim().toLowerCase());
      const tag = curr.tagName ? curr.tagName.toLowerCase() : '';
      const cls = curr.className ? curr.className.toLowerCase() : '';
      for (const part of parts) {
        if (part === tag) return curr;
        if (part.startsWith('.') && cls.includes(part.slice(1))) return curr;
      }
      curr = curr.parentElement;
    }
    return null;
  }

  compareDocumentPosition(other) {
    if (this === other) return 0;
    let root = this;
    while (root.parentElement) root = root.parentElement;
    const all = [];
    const traverse = (n) => {
      all.push(n);
      for (const c of n.children) traverse(c);
    };
    traverse(root);
    const idxA = all.indexOf(this);
    const idxB = all.indexOf(other);
    return idxA < idxB ? 4 : 2;
  }

  querySelector(selector) {
    const all = this.querySelectorAll(selector);
    return all.length > 0 ? all[0] : null;
  }

  querySelectorAll(selector) {
    const results = [];
    const parts = selector.split(',').map(s => s.trim().toLowerCase());

    const matches = (node) => {
      const tag = node.tagName ? node.tagName.toLowerCase() : '';
      const cls = node.className ? node.className.toLowerCase() : '';

      for (const part of parts) {
        if (part === '*') return true;
        if (part === tag) return true;
        if (part.startsWith('.') && cls.includes(part.slice(1))) return true;
        // Standard CSS Attribute selector matching [attr], [attr="val"], [attr*="val"]
        if (part.startsWith('[') && part.endsWith(']')) {
          const attrMatch = part.slice(1, -1).match(/^([a-zA-Z0-9_-]+)(?:([*^$]?=)"?([^"]*)"?)?$/);
          if (attrMatch) {
            const attrName = attrMatch[1];
            const op = attrMatch[2];
            const val = attrMatch[3];
            if (node.hasAttribute(attrName)) {
              if (!op) return true;
              const actualVal = (node.getAttribute(attrName) || '').toLowerCase();
              const expectedVal = (val || '').toLowerCase();
              if (op === '=' && actualVal === expectedVal) return true;
              if (op === '*=' && actualVal.includes(expectedVal)) return true;
              if (op === '^=' && actualVal.startsWith(expectedVal)) return true;
              if (op === '$=' && actualVal.endsWith(expectedVal)) return true;
            }
          }
        }
      }
      return false;
    };

    const traverse = (n) => {
      for (const c of n.children) {
        if (matches(c)) results.push(c);
        traverse(c);
      }
    };
    traverse(this);
    return results;
  }

  cloneNode(deep = true) {
    const clone = new MockElement(this.tagName, this.attrs, this._text);
    if (deep) {
      for (const c of this.children) {
        clone.appendChild(c.cloneNode(true));
      }
    }
    return clone;
  }

  remove() {
    if (this.parentElement) {
      const idx = this.parentElement.children.indexOf(this);
      if (idx !== -1) {
        this.parentElement.children.splice(idx, 1);
      }
      this.parentElement = null;
    }
  }
}

// Setup Environment
globalThis.window = globalThis;
globalThis.window.AI_PLATFORMS = {};
globalThis.window.AI_FORMATS = {};

const load = (f) => {
  const code = fs.readFileSync(f, 'utf8');
  new Function(code)();
};

load('shim.js');
load('lib/turndown.js');
load('lib/turndown-plugin-gfm.js');
load('platforms/shared.js');
load('formats/markdown.js');

const platforms = [
  { id: 'claude', file: 'platforms/claude.js', url: 'https://claude.ai/chat/123' },
  { id: 'copilot', file: 'platforms/copilot.js', url: 'https://copilot.microsoft.com/chats/123' },
  { id: 'deepseek', file: 'platforms/deepseek.js', url: 'https://chat.deepseek.com/c/123' },
  { id: 'doubao', file: 'platforms/doubao.js', url: 'https://doubao.com/chat/123' },
  { id: 'gemini', file: 'platforms/gemini.js', url: 'https://gemini.google.com/app/123' },
  { id: 'grok', file: 'platforms/grok.js', url: 'https://grok.com/chat/123' },
  { id: 'kimi', file: 'platforms/kimi.js', url: 'https://kimi.com/chat/123' },
  { id: 'mistral', file: 'platforms/mistral.js', url: 'https://chat.mistral.ai/chat/123' },
  { id: 'notebooklm', file: 'platforms/notebooklm.js', url: 'https://notebooklm.google.com/notebook/123' },
  { id: 'perplexity', file: 'platforms/perplexity.js', url: 'https://perplexity.ai/search/123' },
  { id: 'qwen', file: 'platforms/qwen.js', url: 'https://chat.qwen.ai/c/123' },
  { id: 'yuanbao', file: 'platforms/yuanbao.js', url: 'https://yuanbao.tencent.com/chat/123' },
  { id: 'zai', file: 'platforms/zai.js', url: 'https://chat.z.ai/c/123' },
  { id: 'aistudio', file: 'platforms/aistudio.js', url: 'https://aistudio.google.com/prompts/123' },
  { id: 'infinall', file: 'platforms/infinall.js', url: 'https://infinall.ai/chat/123' }
];

platforms.forEach(p => load(p.file));

test('Comprehensive Audit: All 15 standard platform extractors extract clean dialogue with correct roles', async () => {
  for (const pInfo of platforms) {
    const extractor = globalThis.window.AI_PLATFORMS[pInfo.id];
    assert.ok(extractor, `Extractor for ${pInfo.id} must be registered`);

    // 1. Matches URL
    assert.equal(extractor.matches(pInfo.url), true, `${pInfo.id} must match its URL`);

    // 2. Normal chat is NOT temporary
    const tempRes = extractor.detectTemporary();
    assert.equal(tempRes.temp, false, `${pInfo.id} must return temp: false for normal chat`);

    // 3. Construct chat DOM with User Turn and Assistant Turn
    const root = new MockElement('div', { class: 'chat-container' });

    // User message
    const userTurn = new MockElement('div', { class: 'chat-message user-query justify-end', 'data-role': 'user' });
    const userText = new MockElement('p', {}, `Explain photosynthesis on ${pInfo.id}`);
    userTurn.appendChild(userText);

    // Assistant message
    const botTurn = new MockElement('div', { class: 'chat-message model-response', 'data-role': 'assistant' });
    const botText = new MockElement('div', { class: 'prose content' }, `Photosynthesis is the process used by plants.`);
    botTurn.appendChild(botText);

    root.appendChild(userTurn);
    root.appendChild(botTurn);

    globalThis.window.location = new URL(pInfo.url);
    globalThis.document = {
      title: `${extractor.name} Chat`,
      body: root,
      querySelectorAll: (sel) => root.querySelectorAll(sel),
      querySelector: (sel) => root.querySelector(sel)
    };

    const result = await extractor.extract();

    assert.ok(result, `${pInfo.id} extract() must return a result`);
    assert.equal(result.messages.length, 2, `${pInfo.id} must extract exactly 2 messages (1 User, 1 Assistant)`);

    // Turn 1: User
    assert.equal(result.messages[0].role, 'user', `${pInfo.id} message 0 must be role user`);
    assert.match(result.messages[0].content, /photosynthesis/i, `${pInfo.id} user content must match`);

    // Turn 2: Assistant
    assert.equal(result.messages[1].role, 'assistant', `${pInfo.id} message 1 must be role assistant`);
    assert.match(result.messages[1].content, /process used by plants/i, `${pInfo.id} assistant content must match`);

    // Markdown Export Validation
    const md = globalThis.AI_FORMATS.markdown.generate(result);
    assert.match(md, /### 👤 User/, `${pInfo.id} markdown must have user header`);
    assert.match(md, /### 🤖/, `${pInfo.id} markdown must have assistant header`);
  }
});
