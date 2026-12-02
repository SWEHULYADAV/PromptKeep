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
      const role = curr.getAttribute ? curr.getAttribute('role') : '';

      for (const part of parts) {
        if (part === tag) return curr;
        if (part.includes('[role="button"]') && role === 'button') return curr;
        if (part.includes('[tabindex="0"]') && curr.getAttribute('tabindex') === '0') return curr;
        if (part.startsWith('.') && cls.includes(part.slice(1))) return curr;
      }
      curr = curr.parentElement;
    }
    return null;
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
      const src = (el.getAttribute('src') || '').toLowerCase();

      const parts = selector.split(',').map(s => s.trim());
      for (const part of parts) {
        if (part === '*' || part === tag) return true;
        if (part === 'h1' || part === 'h2' || part === 'h3' || part === 'header' || part === 'nav' || part === 'main') {
          if (tag === part) return true;
        }
        if (part.includes('header h2') && tag === 'h2' && el.parentElement && el.parentElement.tagName === 'HEADER') return true;
        if (part.includes('header h1') && tag === 'h1' && el.parentElement && el.parentElement.tagName === 'HEADER') return true;
        if (part.includes('nav a') && tag === 'a' && el.parentElement && el.parentElement.tagName === 'NAV') return true;
        if (part.includes('[role="article"]') && el.getAttribute('role') === 'article') return true;
        if (part.includes('[data-testid*="message"]') && (el.getAttribute('data-testid') || '').includes('message')) return true;
        if (part.includes('img[src*="cot_logo"]') && tag === 'img' && src.includes('cot_logo')) return true;
        if (part.includes('[class*="timestamp"]') && cls.includes('timestamp')) return true;
        if (part.includes('[class*="message"]') && cls.includes('message')) return true;
        if (part.includes('[class*="bubble"]') && cls.includes('bubble')) return true;
        if (part.includes('aria-label') && (el.getAttribute('aria-label') || '').toLowerCase().includes('copy')) return true;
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
globalThis.window.location = { href: 'https://meta.ai/prompt/5279836c-8429-4a7b-99e1-2db9fa24e39c' };
globalThis.window.AI_PLATFORMS = {};
globalThis.window.AI_FORMATS = {};

const sharedCode = fs.readFileSync('platforms/shared.js', 'utf8');
new Function(sharedCode)();

const metaCode = fs.readFileSync('platforms/metaai.js', 'utf8');
new Function(metaCode)();

const mdCode = fs.readFileSync('formats/markdown.js', 'utf8');
new Function(mdCode)();

test('Meta AI extraction eliminates duplicates, strips CoT logo & timestamps, and detects user vs assistant', async () => {
  const root = new MockElement('div', { class: 'conversation-stream' });

  // 1. Nested User Turn: Outer container + Bubble + Timestamp ("Today")
  const userOuter = new MockElement('div', { role: 'article', class: 'message-row user-row justify-end' });
  const userBubble = new MockElement('div', { 'data-testid': 'chat-message', class: 'message-bubble' }, 'hi');
  const userTimestamp = new MockElement('div', { class: 'message-timestamp' }, 'Today');
  userOuter.appendChild(userBubble);
  userOuter.appendChild(userTimestamp);
  root.appendChild(userOuter);

  // 2. Nested Assistant Turn: Outer container + "Show thinking" + Body + Copy
  const botOuter = new MockElement('div', { role: 'article', class: 'message-row assistant-row' });
  const cotLogo = new MockElement('img', { src: '/images/cot_logo_static/orbit.png', class: 'cot_logo' });
  const thinkBtn = new MockElement('button', { class: 'thought-toggle' }, 'Show thinking');
  const botBody = new MockElement('div', { class: 'message-content prose' }, 'Hey! Morning, happy Monday. What are we getting into today?');
  const botCopyBtn = new MockElement('button', { 'aria-label': 'Copy' }, 'Copy');

  botOuter.appendChild(cotLogo);
  botOuter.appendChild(thinkBtn);
  botOuter.appendChild(botBody);
  botOuter.appendChild(botCopyBtn);
  root.appendChild(botOuter);

  // 3. Right-hand Steps Drawer (as in Meta AI UI)
  const drawerPanel = new MockElement('aside', { class: 'meta-cot-drawer' });
  const tabsRow = new MockElement('div', { class: 'tabs-row' });
  const stepsTab = new MockElement('button', { role: 'tab' }, 'Steps');
  const sourcesTab = new MockElement('button', { role: 'tab' }, 'Sources');
  tabsRow.appendChild(stepsTab);
  tabsRow.appendChild(sourcesTab);

  const stepsList = new MockElement('div', { class: 'steps-container' }, 'Greeting the user warmly\nI\'m crafting a friendly hello in English.\nDone');
  drawerPanel.appendChild(tabsRow);
  drawerPanel.appendChild(stepsList);
  root.appendChild(drawerPanel);

  // Mock document
  globalThis.document = {
    title: 'Meta AI - Your AI Assistant for Images, Shopping and More',
    body: root,
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    querySelector: (sel) => root.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['metaai'].extract();

  // 1. Verify Title resolved to prompt "hi", NOT marketing tagline
  assert.equal(result.title, 'hi');

  // 2. Verify exactly 2 messages extracted (zero duplicates!)
  assert.equal(result.messages.length, 2, 'Must extract exactly 2 messages (1 User, 1 Assistant)');

  // 3. Verify User message
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[0].content, 'hi');
  assert.doesNotMatch(result.messages[0].content, /Today/i, 'Timestamp "Today" must be stripped');

  // 4. Verify Assistant message and thinking extraction from Steps drawer
  assert.equal(result.messages[1].role, 'assistant');
  assert.match(result.messages[1].content, /Hey! Morning, happy Monday/);
  assert.ok(result.messages[1].thinking, 'Assistant message must have thinking extracted from Steps drawer');
  assert.match(result.messages[1].thinking, /Greeting the user warmly/);
  assert.doesNotMatch(result.messages[1].content, /orbit\.png/, 'CoT logo image must be stripped');
  assert.doesNotMatch(result.messages[1].content, /show thinking/i, 'Toggle button text must not be in body');

  // 5. Verify Markdown export output includes details thinking block
  const md = globalThis.AI_FORMATS.markdown.generate(result);
  assert.match(md, /# hi/);
  assert.match(md, /### 👤 User\n\nhi/);
  assert.match(md, /### 🤖 Meta AI/);
  assert.match(md, /<details open>/);
  assert.match(md, /<summary>💭 Thinking \/ Reasoning Process<\/summary>/);
  assert.match(md, /Greeting the user warmly/);
  assert.match(md, /Hey! Morning, happy Monday/);
  assert.doesNotMatch(md, /orbit\.png/);
});

test('Meta AI extraction handles div-based layout with Steps drawer, Quick hello title, and no leaking drawer text', async () => {
  // Simulates the exact DOM hierarchy shown in the user screenshot
  const pageRoot = new MockElement('div', { class: 'meta-ai-app' });

  // 1. Sidebar Nav
  const sidebar = new MockElement('nav', { class: 'history-sidebar' });
  const activeChat = new MockElement('a', { class: 'chat-item active' }, 'Quick hello');
  sidebar.appendChild(activeChat);
  pageRoot.appendChild(sidebar);

  // 2. Main content area
  const main = new MockElement('main', { class: 'main-chat-container' });

  // Header
  const header = new MockElement('header', { class: 'chat-header' });
  const headerTitle = new MockElement('h2', {}, 'Quick hello');
  header.appendChild(headerTitle);
  main.appendChild(header);

  // Center column: Chat Stream
  const chatStream = new MockElement('div', { class: 'chat-stream' });

  // User message turn
  const userRow = new MockElement('div', { class: 'flex justify-end' });
  const userBubble = new MockElement('div', { class: 'bubble' }, 'hi');
  const userTime = new MockElement('span', { class: 'timestamp' }, 'Today');
  userRow.appendChild(userBubble);
  userRow.appendChild(userTime);
  chatStream.appendChild(userRow);

  // Assistant message turn
  const botRow = new MockElement('div', { class: 'bot-message-wrapper' });
  const cotImg = new MockElement('img', { src: '/images/cot_logo_static/orbit.png', class: 'cot_logo' });
  const thinkBtn = new MockElement('button', { class: 'show-thinking-btn' }, 'Show thinking >');
  const botText = new MockElement('div', { class: 'prose' }, 'Hey! Morning, happy Monday. What are we getting into today?');
  const actionsRow = new MockElement('div', { class: 'actions-row' });
  const thumbsUp = new MockElement('button', { 'aria-label': 'Good response' }, '👍');
  const thumbsDown = new MockElement('button', { 'aria-label': 'Bad response' }, '👎');
  const copyBtn = new MockElement('button', { 'aria-label': 'Copy' }, 'Copy');
  const shareBtn = new MockElement('button', { 'aria-label': 'Share' }, 'Share');
  actionsRow.appendChild(thumbsUp);
  actionsRow.appendChild(thumbsDown);
  actionsRow.appendChild(copyBtn);
  actionsRow.appendChild(shareBtn);

  botRow.appendChild(cotImg);
  botRow.appendChild(thinkBtn);
  botRow.appendChild(botText);
  botRow.appendChild(actionsRow);
  chatStream.appendChild(botRow);

  main.appendChild(chatStream);

  // Input footer
  const footer = new MockElement('footer', { class: 'chat-input-footer' });
  const inputEl = new MockElement('input', { type: 'text', placeholder: 'Ask Meta AI...' }, 'Ask Meta AI...');
  footer.appendChild(inputEl);
  main.appendChild(footer);

  pageRoot.appendChild(main);

  // 3. Right-side Thinking Drawer (Div-based, exactly like screenshot red box)
  const drawerPanel = new MockElement('div', { class: 'right-side-panel' });
  const closeBtn = new MockElement('button', { 'aria-label': 'Close' }, '✕');
  const tabsRow = new MockElement('div', { class: 'tabs' });
  const stepsTab = new MockElement('button', { role: 'tab' }, 'Steps');
  const sourcesTab = new MockElement('button', { role: 'tab' }, 'Sources');
  tabsRow.appendChild(stepsTab);
  tabsRow.appendChild(sourcesTab);

  const stepsContent = new MockElement('div', { class: 'steps-body' });
  const step1 = new MockElement('div', { class: 'step-item' }, 'Greeting the user warmly\nI\'m crafting a friendly hello in English and keeping the tone light and conversational for the morning.');
  const step2 = new MockElement('div', { class: 'step-item' }, 'Opening with a warm greeting\nI\'m sending a friendly good morning and checking in to see what the user wants to talk about today.');
  const step3 = new MockElement('div', { class: 'step-item' }, 'Done');
  stepsContent.appendChild(step1);
  stepsContent.appendChild(step2);
  stepsContent.appendChild(step3);

  drawerPanel.appendChild(closeBtn);
  drawerPanel.appendChild(tabsRow);
  drawerPanel.appendChild(stepsContent);

  pageRoot.appendChild(drawerPanel);

  globalThis.document = {
    title: 'Meta AI - Your AI Assistant for Images, Shopping and More',
    body: pageRoot,
    querySelectorAll: (sel) => pageRoot.querySelectorAll(sel),
    querySelector: (sel) => pageRoot.querySelector(sel)
  };

  const result = await globalThis.window.AI_PLATFORMS['metaai'].extract();

  // 1. Verify Title resolved to "Quick hello", NOT "StepsSources" or "Meta AI"
  assert.equal(result.title, 'Quick hello');

  // 2. Verify exactly 2 messages extracted (User prompt and Assistant response)
  // ZERO fake user messages from the Steps drawer!
  assert.equal(result.messages.length, 2, 'Must extract exactly 2 messages');

  // 3. Verify User message
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[0].content, 'hi');

  // 4. Verify Assistant message
  assert.equal(result.messages[1].role, 'assistant');
  assert.match(result.messages[1].content, /Hey! Morning, happy Monday\. What are we getting into today\?/);
  assert.doesNotMatch(result.messages[1].content, /hi/);

  // 5. Verify Thinking was extracted from the Steps drawer
  assert.ok(result.messages[1].thinking, 'Must have thinking extracted');
  assert.match(result.messages[1].thinking, /Greeting the user warmly/);
  assert.match(result.messages[1].thinking, /I'm crafting a friendly hello in English/);
  assert.match(result.messages[1].thinking, /Opening with a warm greeting/);
  assert.match(result.messages[1].thinking, /Done/);

  // 6. Verify Markdown output
  const md = globalThis.AI_FORMATS.markdown.generate(result);
  assert.match(md, /# Quick hello/);
  assert.match(md, /### 👤 User\n\nhi/);
  assert.match(md, /### 🤖 Meta AI/);
  assert.match(md, /<details open>/);
  assert.match(md, /<summary>💭 Thinking \/ Reasoning Process<\/summary>/);
  assert.match(md, /Hey! Morning, happy Monday/);
  assert.doesNotMatch(md, /StepsSources/);
  assert.doesNotMatch(md, /### 👤 User\n\nGreeting the user warmly/);
});
