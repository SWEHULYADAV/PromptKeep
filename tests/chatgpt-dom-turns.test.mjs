import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Lightweight MockElement for testing DOM algorithms without full browser environment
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

      // Check simple selectors
      const parts = selector.split(',').map(s => s.trim());
      for (const part of parts) {
        if (part === '*' || part === tag) return true;
        if (part === '.markdown' && cls.includes('markdown')) return true;
        if (part === '.prose' && cls.includes('prose')) return true;
        if (part === '.whitespace-pre-wrap' && cls.includes('whitespace-pre-wrap')) return true;
        if (part.includes('[data-message-author-role="assistant"]') && el.getAttribute('data-message-author-role') === 'assistant') return true;
        if (part.includes('[data-message-author-role="user"]') && el.getAttribute('data-message-author-role') === 'user') return true;
        if (part === '[data-message-author-role]' && el.hasAttribute('data-message-author-role')) return true;
        if (part.startsWith('[data-testid^="conversation-turn-"]') && (el.getAttribute('data-testid') || '').startsWith('conversation-turn-')) return true;
        if (part.includes('[class*="action-button"]') && cls.includes('action-button')) return true;
        if (part.includes('[class*="conversation-turn"]') && cls.includes('conversation-turn')) return true;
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

// Setup environment and load shared utilities
globalThis.window = globalThis;
globalThis.window.location = { href: 'https://chatgpt.com/c/6b0cefb7-0adc-83e8-b94f-e0b9f5a64117?temporary-chat=true' };
globalThis.window.AI_PLATFORMS = {};

const sharedCode = fs.readFileSync('platforms/shared.js', 'utf8');
new Function(sharedCode)();

const chatgptCode = fs.readFileSync('platforms/chatgpt.js', 'utf8');
new Function(chatgptCode)();

test('ChatGPT DOM extraction extracts both User prompt and Assistant response', async () => {
  // Construct DOM representing modern ChatGPT (with action bars inside assistant turn)
  const userArticle = new MockElement('article', { 'data-testid': 'conversation-turn-2' });
  const userRoleDiv = new MockElement('div', { 'data-message-author-role': 'user' });
  const userTextDiv = new MockElement('div', { class: 'whitespace-pre-wrap' }, 'hi bro');
  userRoleDiv.appendChild(userTextDiv);
  userArticle.appendChild(userRoleDiv);

  const assistantArticle = new MockElement('article', { 'data-testid': 'conversation-turn-3' });
  const assistantRoleDiv = new MockElement('div', { 'data-message-author-role': 'assistant' });
  const assistantMarkdown = new MockElement('div', { class: 'markdown prose' }, 'Hello! How can I help you today?');
  const actionBar = new MockElement('div', { class: 'conversation-turn-action-bar' });
  const copyBtn = new MockElement('button', { 'aria-label': 'Copy' }, 'Copy');
  actionBar.appendChild(copyBtn);
  assistantRoleDiv.appendChild(assistantMarkdown);
  assistantRoleDiv.appendChild(actionBar);
  assistantArticle.appendChild(assistantRoleDiv);

  // 1. Verify cleanTurns excludes action bars and does not drop assistant turn
  const testNodes = [userArticle, userRoleDiv, assistantArticle, assistantRoleDiv, actionBar];
  const cleaned = window.AI_UTILS.cleanTurns(testNodes);
  assert.ok(!cleaned.includes(actionBar), 'cleanTurns must never keep action bars');
  assert.ok(cleaned.some(n => n === assistantArticle || n === assistantRoleDiv), 'cleanTurns must preserve assistant turn');

  // 2. Verify detectRole correctly identifies roles even when article is the turn container
  assert.equal(window.AI_UTILS.detectRole(userArticle), 'user', 'userArticle must be detected as user');
  assert.equal(window.AI_UTILS.detectRole(assistantArticle), 'assistant', 'assistantArticle must be detected as assistant');
  assert.equal(window.AI_UTILS.detectRole(userRoleDiv), 'user', 'userRoleDiv must be detected as user');
  assert.equal(window.AI_UTILS.detectRole(assistantRoleDiv), 'assistant', 'assistantRoleDiv must be detected as assistant');

  // 3. Mock document.querySelectorAll to return the articles
  const mockDoc = {
    querySelectorAll: (sel) => {
      if (sel === 'article') return [userArticle, assistantArticle];
      if (sel.includes('data-message-author-role')) return [userRoleDiv, assistantRoleDiv];
      return [];
    }
  };
  globalThis.document = mockDoc;

  // Mock resolveConversationTitle
  window.AI_UTILS.resolveConversationTitle = () => 'hi bro';

  // 4. Run DOM extraction
  const result = await window.AI_PLATFORMS['chatgpt']._extractFromDom({ includeThinking: true });

  assert.equal(result.messages.length, 2, 'Must extract exactly 2 messages (User and Assistant)');
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[0].content, 'hi bro');
  assert.equal(result.messages[1].role, 'assistant');
  assert.equal(result.messages[1].content, 'Hello! How can I help you today?');

  // 5. Test Markdown export produces full dialog
  const mdModuleCode = fs.readFileSync('formats/markdown.js', 'utf8');
  new Function(mdModuleCode)();
  const md = globalThis.AI_FORMATS.markdown.generate(result);

  assert.match(md, /### 👤 User/);
  assert.match(md, /hi bro/);
  assert.match(md, /### 🤖 (?:ChatGPT|Assistant)/);
  assert.match(md, /Hello! How can I help you today\?/);
});
