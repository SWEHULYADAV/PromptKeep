import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// MockElement class for Node test environment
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

  get attributes() {
    return Object.keys(this.attrs).map(name => ({ name, value: this.attrs[name] }));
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
        if (part.includes('[class*="') && cls.includes(part.match(/class\*="([^"]+)"/)?.[1] || '')) return curr;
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
    if (selector === '*') {
      const traverseAll = (node) => {
        for (const child of node.children) {
          results.push(child);
          traverseAll(child);
        }
      };
      traverseAll(this);
      return results;
    }

    const match = (el) => {
      const cls = (el.className || '').toLowerCase();
      const tag = el.tagName.toLowerCase();
      const parts = selector.split(',').map(s => s.trim());
      for (const part of parts) {
        if (part === '*' || part === tag) return true;
        if (part === '.prose' && cls.includes('prose')) return true;
        if (part === '.markdown' && cls.includes('markdown')) return true;
        if (part === '.content' && cls.includes('content')) return true;
        if (part.includes('[class*="prose"]') && cls.includes('prose')) return true;
        if (part.includes('[class*="markdown"]') && cls.includes('markdown')) return true;
        if (part.includes('[class*="content"]') && cls.includes('content')) return true;
        if (part.includes('[class*="grid-cols-2"]') && cls.includes('grid-cols-2')) return true;
        if (part.includes('[class*="chat-turn"]') && cls.includes('chat-turn')) return true;
        if (part.includes('[class*="user-prompt"]') && cls.includes('user-prompt')) return true;
      }
      return false;
    };

    const traverse = (node) => {
      for (const child of node.children) {
        if (match(child)) results.push(child);
        traverse(child);
      }
    };
    traverse(this);
    return results;
  }

  cloneNode(deep = true) {
    const copy = new MockElement(this.tagName, this.attrs, this._text);
    if (deep) {
      for (const c of this.children) {
        copy.appendChild(c.cloneNode(true));
      }
    }
    return copy;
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

// Setup environment and load modules
globalThis.window = globalThis;
globalThis.window.location = { href: 'https://arena.ai/c/01a22a8a-c3cc-741e-b86e-4fb8dc4bcbd0' };
globalThis.window.AI_PLATFORMS = {};
globalThis.window.AI_FORMATS = {};

const sharedCode = fs.readFileSync('platforms/shared.js', 'utf8');
new Function(sharedCode)();

const arenaCode = fs.readFileSync('platforms/arena.js', 'utf8');
new Function(arenaCode)();

const mdCode = fs.readFileSync('formats/markdown.js', 'utf8');
new Function(mdCode)();

test('Arena.ai Mode 1 (Battle / Side-by-Side) extracts User Prompt, Assistant A, and Assistant B', async () => {
  // Construct DOM matching the user screenshot
  const root = new MockElement('div', { class: 'chat-container' });

  // 1. User Prompt (with toggle chevron 'v')
  const promptContainer = new MockElement('div', { class: 'user-prompt flex items-center' });
  const promptText = new MockElement('span', {}, 'hi , who are you? v');
  promptContainer.appendChild(promptText);
  root.appendChild(promptContainer);

  // 2. Side-by-Side Dual Column Row
  const row = new MockElement('div', { class: 'flex flex-row gap-4' });

  // Assistant A Column
  const cardA = new MockElement('div', { class: 'card-a flex-1 border rounded' });
  const headerA = new MockElement('h4', { class: 'font-semibold' }, 'Assistant A');
  const bodyA = new MockElement('div', { class: 'prose' }, "Hi! I'm ChatGPT, an AI assistant created by OpenAI. I'm here to help answer questions, explain ideas, write, brainstorm, and more. How can I help you today?");
  cardA.appendChild(headerA);
  cardA.appendChild(bodyA);

  // Assistant B Column
  const cardB = new MockElement('div', { class: 'card-b flex-1 border rounded' });
  const headerB = new MockElement('h4', { class: 'font-semibold' }, 'Assistant B');
  const bodyB = new MockElement('div', { class: 'prose' }, "Anthropic. I can help with things like writing, editing text, brainstorming ideas, math or code, and just talking. How can I help you today?");
  cardB.appendChild(headerB);
  cardB.appendChild(bodyB);

  row.appendChild(cardA);
  row.appendChild(cardB);
  root.appendChild(row);

  // Voting Buttons
  const votingBar = new MockElement('div', { class: 'voting-bar' });
  const voteABtn = new MockElement('button', {}, '< A is better');
  const voteTieBtn = new MockElement('button', {}, 'Both are good');
  votingBar.appendChild(voteABtn);
  votingBar.appendChild(voteTieBtn);
  root.appendChild(votingBar);

  // Mock document
  globalThis.document = {
    title: 'Arena AI The Official AI Ranking & LLM Leaderboard',
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['arena'].extract();

  // Verify conversation metadata
  assert.equal(result.platform, 'Arena.ai');
  assert.equal(result.title, 'hi , who are you');

  // Verify messages count and roles
  assert.equal(result.messages.length, 3, 'Battle mode must extract 3 messages (User, Assistant A, Assistant B)');
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[0].content, 'hi , who are you?');

  assert.equal(result.messages[1].role, 'assistant');
  assert.equal(result.messages[1].model, 'Assistant A');
  assert.match(result.messages[1].content, /Hi! I'm ChatGPT/);

  assert.equal(result.messages[2].role, 'assistant');
  assert.equal(result.messages[2].model, 'Assistant B');
  assert.match(result.messages[2].content, /Anthropic/);

  // Verify Markdown generation renders both distinct models
  const md = globalThis.AI_FORMATS.markdown.generate(result);
  assert.match(md, /# hi , who are you/);
  assert.match(md, /### 👤 User\n\nhi , who are you\?/);
  assert.match(md, /### 🤖 Assistant A\n\nHi! I'm ChatGPT/);
  assert.match(md, /### 🤖 Assistant B\n\nAnthropic/);
});

test('Arena.ai Mode 3 (Direct Chat) extracts standard 1-on-1 dialogue', async () => {
  const root = new MockElement('div', { class: 'chat-container' });

  const userTurn = new MockElement('div', { class: 'chat-turn user-message justify-end' });
  const userText = new MockElement('p', {}, 'Write a Python binary search function.');
  userTurn.appendChild(userText);

  const assistantTurn = new MockElement('div', { class: 'chat-turn assistant-message' });
  const assistantProse = new MockElement('div', { class: 'prose' }, '```python\ndef binary_search(arr, target):\n    pass\n```');
  assistantTurn.appendChild(assistantProse);

  root.appendChild(userTurn);
  root.appendChild(assistantTurn);

  globalThis.document = {
    title: 'Python Binary Search - Arena',
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['arena'].extract();
  assert.equal(result.messages.length, 2, 'Direct chat must extract User and Assistant messages');
  assert.equal(result.messages[0].role, 'user');
  assert.match(result.messages[0].content, /binary search/);
  assert.equal(result.messages[1].role, 'assistant');
  assert.match(result.messages[1].content, /def binary_search/);
});

test('Arena.ai reverse DOM ordering (column-reverse) is corrected so 1st message is at top', async () => {
  const root = new MockElement('div', { class: 'chat-container' });

  // DOM has assistant FIRST and user LAST (column-reverse ordering)
  const assistantTurn = new MockElement('div', { class: 'chat-turn assistant-message' });
  const assistantProse = new MockElement('div', { class: 'prose' }, 'I am Assistant B.');
  assistantTurn.appendChild(assistantProse);

  const userTurn = new MockElement('div', { class: 'chat-turn user-message justify-end' });
  const userText = new MockElement('p', {}, 'First question from user');
  userTurn.appendChild(userText);

  // Append in inverted order
  root.appendChild(assistantTurn);
  root.appendChild(userTurn);

  globalThis.document = {
    title: 'Arena AI Chat',
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['arena'].extract();
  assert.equal(result.messages.length, 2);
  assert.equal(result.messages[0].role, 'user', '1st message must be User at top');
  assert.match(result.messages[0].content, /First question from user/);
  assert.equal(result.messages[1].role, 'assistant', 'Last message must be Assistant');
  assert.match(result.messages[1].content, /I am Assistant B/);
});

test('Arena.ai Mode 2 (Revealed Models Multi-Turn) extracts Round 1 and Round 2 with model names', async () => {
  const root = new MockElement('div', { class: 'chat-container' });

  // Round 1 User Prompt
  const p1 = new MockElement('div', { class: 'prompt-row' }, 'hi , who are you? v');
  root.appendChild(p1);

  // Round 1 Revealed Cards
  const r1 = new MockElement('div', { class: 'comparison-row flex' });
  const c1A = new MockElement('div', { class: 'card border' });
  const h1A = new MockElement('h4', { class: 'model-name' }, 'ChatGPT');
  const b1A = new MockElement('div', { class: 'content' }, "Hi! I'm ChatGPT, an AI assistant created by OpenAI.");
  c1A.appendChild(h1A);
  c1A.appendChild(b1A);

  const c1B = new MockElement('div', { class: 'card border' });
  const h1B = new MockElement('h4', { class: 'model-name' }, 'Claude');
  const b1B = new MockElement('div', { class: 'content' }, "Hi! I'm Claude, an AI assistant made by Anthropic.");
  c1B.appendChild(h1B);
  c1B.appendChild(b1B);

  r1.appendChild(c1A);
  r1.appendChild(c1B);
  root.appendChild(r1);

  // Round 2 User Prompt
  const p2 = new MockElement('div', { class: 'prompt-row' }, 'think and answer');
  root.appendChild(p2);

  // Round 2 Revealed Cards
  const r2 = new MockElement('div', { class: 'comparison-row flex' });
  const c2A = new MockElement('div', { class: 'card border' });
  const h2A = new MockElement('h4', { class: 'model-name' }, 'ChatGPT');
  const b2A = new MockElement('div', { class: 'content' }, "I'm ChatGPT, an AI assistant. My previous answer incorrectly said I was Claude.");
  c2A.appendChild(h2A);
  c2A.appendChild(b2A);

  const c2B = new MockElement('div', { class: 'card border' });
  const h2B = new MockElement('h4', { class: 'model-name' }, 'Claude');
  const b2B = new MockElement('div', { class: 'content' }, "Sure, what would you like me to think through?");
  c2B.appendChild(h2B);
  c2B.appendChild(b2B);

  r2.appendChild(c2A);
  r2.appendChild(c2B);
  root.appendChild(r2);

  globalThis.document = {
    title: 'Arena AI The Official AI Ranking & LLM Leaderboard',
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['arena'].extract();

  assert.equal(result.messages.length, 6, 'Must extract all 6 messages across 2 rounds');

  // Round 1
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[0].content, 'hi , who are you?');

  assert.equal(result.messages[1].role, 'assistant');
  assert.equal(result.messages[1].model, 'ChatGPT');
  assert.match(result.messages[1].content, /Hi! I'm ChatGPT/);

  assert.equal(result.messages[2].role, 'assistant');
  assert.equal(result.messages[2].model, 'Claude');
  assert.match(result.messages[2].content, /Hi! I'm Claude/);

  // Round 2
  assert.equal(result.messages[3].role, 'user');
  assert.equal(result.messages[3].content, 'think and answer');

  assert.equal(result.messages[4].role, 'assistant');
  assert.equal(result.messages[4].model, 'ChatGPT');
  assert.match(result.messages[4].content, /incorrectly said I was Claude/);

  assert.equal(result.messages[5].role, 'assistant');
  assert.equal(result.messages[5].model, 'Claude');
  assert.match(result.messages[5].content, /Sure, what would you like me to think through\?/);

  // Markdown rendering
  const md = globalThis.AI_FORMATS.markdown.generate(result);
  assert.match(md, /### 👤 User\n\nhi , who are you\?/);
  assert.match(md, /### 🤖 ChatGPT\n\nHi! I'm ChatGPT/);
  assert.match(md, /### 🤖 Claude\n\nHi! I'm Claude/);
  assert.match(md, /### 👤 User\n\nthink and answer/);
  assert.match(md, /### 🤖 ChatGPT\n\nI'm ChatGPT/);
  assert.match(md, /### 🤖 Claude\n\nSure, what would you like me to think through\?/);
});

test('Arena.ai 3-round conversation filters carousel controls and badges with zero duplicate cards', async () => {
  const root = new MockElement('div', { class: 'chat-container' });

  // Carousel buttons & screen reader junk in DOM
  const prevSlideBtn = new MockElement('button', { 'aria-label': 'Previous slide' }, 'Previous slide');
  const nextSlideBtn = new MockElement('button', { 'aria-label': 'Next slide' }, 'Next slide');
  root.appendChild(prevSlideBtn);
  root.appendChild(nextSlideBtn);

  // Round 1
  const u1 = new MockElement('div', { class: 'user-prompt' }, 'hi , who are you? v');
  const r1 = new MockElement('div', { class: 'comparison-row' });
  const c1A = new MockElement('div', { class: 'card' });
  const h1A = new MockElement('span', { class: 'model-name' }, 'claude-haiku-5.5-xhigh');
  const badge1A = new MockElement('span', { class: 'badge' }, 'Anthropic');
  const b1A = new MockElement('div', { class: 'prose' }, "Hi! I'm Claude, an AI assistant made by Anthropic.");
  c1A.appendChild(h1A);
  c1A.appendChild(badge1A);
  c1A.appendChild(b1A);

  const c1B = new MockElement('div', { class: 'card' });
  const h1B = new MockElement('span', { class: 'model-name' }, 'deepseek-v4.1-flash-max');
  const b1B = new MockElement('div', { class: 'prose' }, "Hi! I'm ChatGPT, an AI assistant created by OpenAI.");
  c1B.appendChild(h1B);
  c1B.appendChild(b1B);

  r1.appendChild(c1A);
  r1.appendChild(c1B);
  root.appendChild(u1);
  root.appendChild(r1);

  // Round 2
  const u2 = new MockElement('div', { class: 'user-prompt' }, 'think and answer v');
  const r2 = new MockElement('div', { class: 'comparison-row' });
  const c2A = new MockElement('div', { class: 'card' });
  const h2A = new MockElement('span', { class: 'model-name' }, 'claude-haiku-5.5-high');
  const b2A = new MockElement('div', { class: 'prose' }, "Sure, what would you like me to think through? Send the question or problem and I'll work through it before answering.");
  c2A.appendChild(h2A);
  c2A.appendChild(b2A);

  const c2B = new MockElement('div', { class: 'card' });
  const h2B = new MockElement('span', { class: 'model-name' }, 'gpt-6-luna-max');
  const b2B = new MockElement('div', { class: 'prose' }, "I'm ChatGPT, an AI assistant. My previous answer incorrectly said I was Claude—sorry about that.");
  c2B.appendChild(h2B);
  c2B.appendChild(b2B);

  r2.appendChild(c2A);
  r2.appendChild(c2B);
  root.appendChild(u2);
  root.appendChild(r2);

  // Round 3
  const u3 = new MockElement('div', { class: 'user-prompt' }, 'Hi again! 😊 What can I do for you? v');
  const r3 = new MockElement('div', { class: 'comparison-row' });
  const c3A = new MockElement('div', { class: 'card' });
  const h3A = new MockElement('span', { class: 'model-name' }, 'Assistant A');
  const b3A = new MockElement('div', { class: 'prose' }, "Hi again! 😊 What can I do for you?");
  c3A.appendChild(h3A);
  c3A.appendChild(b3A);

  const c3B = new MockElement('div', { class: 'card' });
  const h3B = new MockElement('span', { class: 'model-name' }, 'Muse Ember');
  const b3B = new MockElement('div', { class: 'prose' }, "Hi there! I'm Muse Ember. How can I help you today?");
  c3B.appendChild(h3B);
  c3B.appendChild(b3B);

  r3.appendChild(c3A);
  r3.appendChild(c3B);
  root.appendChild(u3);
  root.appendChild(r3);

  globalThis.document = {
    title: 'Arena AI The Official AI Ranking & LLM Leaderboard',
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['arena'].extract();

  // Exactly 9 messages (3 rounds x 3 messages)
  assert.equal(result.messages.length, 9, 'Must extract exactly 9 messages across 3 rounds without duplicates');

  // Verify no junk messages
  for (const msg of result.messages) {
    assert.doesNotMatch(msg.content, /previous slide/i);
    assert.doesNotMatch(msg.content, /next slide/i);
    assert.notEqual(msg.content, 'Anthropic');
    assert.notEqual(msg.content, 'claude-haiku-5.5-high');
  }

  // Round 1
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[0].content, 'hi , who are you?');
  assert.equal(result.messages[1].role, 'assistant');
  assert.equal(result.messages[1].model, 'claude-haiku-5.5-xhigh');
  assert.equal(result.messages[2].role, 'assistant');
  assert.equal(result.messages[2].model, 'deepseek-v4.1-flash-max');

  // Round 2
  assert.equal(result.messages[3].role, 'user');
  assert.equal(result.messages[3].content, 'think and answer');
  assert.equal(result.messages[4].role, 'assistant');
  assert.equal(result.messages[4].model, 'claude-haiku-5.5-high');
  assert.equal(result.messages[5].role, 'assistant');
  assert.equal(result.messages[5].model, 'gpt-6-luna-max');

  // Round 3
  assert.equal(result.messages[6].role, 'user');
  assert.equal(result.messages[6].content, 'Hi again! 😊 What can I do for you?');
  assert.equal(result.messages[7].role, 'assistant');
  assert.equal(result.messages[7].model, 'Assistant A');
  assert.equal(result.messages[8].role, 'assistant');
  assert.equal(result.messages[8].model, 'Muse Ember');
});
