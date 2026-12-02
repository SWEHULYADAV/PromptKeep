import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('content.js: re-injection is a strict no-op with zero duplicate listeners (R0-8)', () => {
  const code = fs.readFileSync('content.js', 'utf8');

  let runtimeListeners = 0;
  let domListeners = 0;

  const mockWindow = {
    location: { href: 'https://chatgpt.com/c/test' },
    document: {
      title: 'Test',
      querySelector: () => null,
      querySelectorAll: () => []
    },
    addEventListener: () => { domListeners++; }
  };

  const mockApi = {
    runtime: {
      onMessage: {
        addListener: () => { runtimeListeners++; }
      }
    }
  };

  mockWindow.globalThis = mockWindow;
  mockWindow.window = mockWindow;
  mockWindow.browserAPI = mockApi;

  // First injection
  const run1 = new Function('window', 'globalThis', 'document', code);
  run1(mockWindow, mockWindow, mockWindow.document);

  assert.equal(mockWindow.__AI_EXPORTER_INITIALIZED__, true, 'Guard flag should be set');
  const listenersAfterFirstRun = runtimeListeners;
  const domListenersAfterFirstRun = domListeners;
  assert.equal(listenersAfterFirstRun, 1, 'Exactly one runtime onMessage listener added on first run');

  // Second injection
  const run2 = new Function('window', 'globalThis', 'document', code);
  run2(mockWindow, mockWindow, mockWindow.document);

  assert.equal(runtimeListeners, listenersAfterFirstRun, 'Runtime listeners must remain exactly 1 after second run');
  assert.equal(domListeners, domListenersAfterFirstRun, 'DOM listeners must not increase on second injection');
});
