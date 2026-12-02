import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Setup environment
globalThis.window = globalThis;
globalThis.window.AI_PLATFORMS = {};

const loadScript = (file) => {
  const code = fs.readFileSync(file, 'utf8');
  new Function(code)();
};

loadScript('platforms/shared.js');
loadScript('platforms/chatgpt.js');
loadScript('platforms/claude.js');
loadScript('platforms/gemini.js');
loadScript('platforms/grok.js');
loadScript('platforms/perplexity.js');
loadScript('platforms/notebooklm.js');
loadScript('platforms/arena.js');
loadScript('platforms/copilot.js');
loadScript('platforms/deepseek.js');
loadScript('platforms/doubao.js');
loadScript('platforms/kimi.js');
loadScript('platforms/metaai.js');
loadScript('platforms/mistral.js');
loadScript('platforms/qwen.js');
loadScript('platforms/yuanbao.js');
loadScript('platforms/zai.js');
loadScript('platforms/aistudio.js');
loadScript('platforms/infinall.js');

test('ChatGPT detectTemporary distinguishes normal saved chats from temporary chats', () => {
  // 1. Normal saved chat URL
  globalThis.window.location = new URL('https://chatgpt.com/c/6b0cefb7-0adc-83e8-b94f-e0b9f5a64117');
  globalThis.document = {
    querySelector: () => null,
    querySelectorAll: () => []
  };

  const normalRes = globalThis.window.AI_PLATFORMS['chatgpt'].detectTemporary();
  assert.equal(normalRes.temp, false, 'Normal ChatGPT conversation must NOT be flagged as temporary');

  // 2. Normal saved chat even if UI contains a "Temporary chat" menu switch button!
  globalThis.document = {
    querySelector: (sel) => null,
    querySelectorAll: (sel) => [
      { tagName: 'BUTTON', innerText: 'Temporary chat', textContent: 'Temporary chat' }
    ]
  };
  const menuRes = globalThis.window.AI_PLATFORMS['chatgpt'].detectTemporary();
  assert.equal(menuRes.temp, false, 'UI menu button must not falsely flag normal chat as temporary');

  // 3. Genuine Temporary Chat via query param
  globalThis.window.location = new URL('https://chatgpt.com/c/6b0cefb7-0adc-83e8-b94f-e0b9f5a64117?temporary-chat=true');
  const tempParamRes = globalThis.window.AI_PLATFORMS['chatgpt'].detectTemporary();
  assert.equal(tempParamRes.temp, true, 'Genuine temporary chat URL param must be detected as temporary');

  // 4. Genuine Temporary Chat via badge element
  globalThis.window.location = new URL('https://chatgpt.com/');
  globalThis.document = {
    querySelector: (sel) => sel.includes('temporary-chat-badge') ? {} : null,
    querySelectorAll: () => []
  };
  const tempBadgeRes = globalThis.window.AI_PLATFORMS['chatgpt'].detectTemporary();
  assert.equal(tempBadgeRes.temp, true, 'Genuine temporary chat badge must be detected as temporary');
});

test('Claude detectTemporary does not trigger on standard ghost UI buttons', () => {
  globalThis.document = {
    querySelector: (sel) => sel.includes('ghost') ? { className: 'btn-ghost' } : null
  };
  const res = globalThis.window.AI_PLATFORMS['claude'].detectTemporary();
  assert.equal(res.temp, false, 'Claude standard chat must never falsely flag ghost buttons as temporary');
});

test('All platforms detectTemporary return false for normal chats', () => {
  const platforms = [
    'claude', 'gemini', 'grok', 'notebooklm', 'arena',
    'copilot', 'deepseek', 'doubao', 'kimi', 'metaai',
    'mistral', 'qwen', 'yuanbao', 'zai', 'aistudio', 'infinall'
  ];

  globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
  globalThis.window.location = new URL('https://example.com/chat/123');

  for (const pid of platforms) {
    const p = globalThis.window.AI_PLATFORMS[pid];
    assert.ok(p, `Platform ${pid} must exist`);
    const res = p.detectTemporary();
    assert.equal(res.temp, false, `Platform ${pid} must return temp: false for normal chat`);
  }
});

test('Universal Chronological Order Enforcer fixes reversed or misplaced turns', () => {
  // Scenario 1: Completely reversed (column-reverse)
  const inverted = [
    { role: 'assistant', content: 'Answer to question 2' },
    { role: 'user', content: 'Question 2' },
    { role: 'assistant', content: 'Answer to question 1' },
    { role: 'user', content: 'Question 1' }
  ];
  const fixed = globalThis.window.AI_UTILS.ensureChronologicalOrder([...inverted]);
  assert.equal(fixed[0].role, 'user', '1st message must be user');
  assert.equal(fixed[0].content, 'Question 1');
  assert.equal(fixed[3].role, 'assistant');
  assert.equal(fixed[3].content, 'Answer to question 2');

  // Scenario 2: Already correct order
  const correct = [
    { role: 'user', content: 'Hello' },
    { role: 'assistant', content: 'Hi there' }
  ];
  const untouched = globalThis.window.AI_UTILS.ensureChronologicalOrder([...correct]);
  assert.equal(untouched[0].role, 'user');
  assert.equal(untouched[1].role, 'assistant');

  // Scenario 3: Misplaced first user turn
  const misplaced = [
    { role: 'assistant', content: 'Here is the code' },
    { role: 'user', content: 'Can you write code?' }
  ];
  const reordered = globalThis.window.AI_UTILS.ensureChronologicalOrder([...misplaced]);
  assert.equal(reordered[0].role, 'user');
  assert.equal(reordered[0].content, 'Can you write code?');
  assert.equal(reordered[1].role, 'assistant');
});

test('estimateTurnCount accurately counts message turns across diverse platforms', () => {
  // Mock Copilot turns
  globalThis.document = {
    querySelectorAll: (sel) => {
      if (sel.includes('cib-turn')) return [{ nodeType: 1 }, { nodeType: 1 }, { nodeType: 1 }];
      return [];
    }
  };
  assert.equal(globalThis.window.AI_UTILS.estimateTurnCount(), 3, 'Must count 3 Copilot turns');

  // Mock AI Studio prompt turns
  globalThis.document = {
    querySelectorAll: (sel) => {
      if (sel.includes('ms-chat-turn')) return [{ nodeType: 1 }, { nodeType: 1 }];
      return [];
    }
  };
  assert.equal(globalThis.window.AI_UTILS.estimateTurnCount(), 2, 'Must count 2 AI Studio turns');

  // Mock Perplexity testid messages
  globalThis.document = {
    querySelectorAll: (sel) => {
      if (sel.includes('[data-testid*="user-query"]')) return [{ nodeType: 1 }, { nodeType: 1 }];
      return [];
    }
  };
  assert.equal(globalThis.window.AI_UTILS.estimateTurnCount(), 2, 'Must count 2 Perplexity messages');
});
