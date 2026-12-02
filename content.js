// AI Chat Exporter - Content Script (100% Vanilla JS)
// Cross-browser: Works seamlessly across Chrome 121+ and Firefox 128+
(function() {
  // Prevent duplicate execution if re-injected
  if (window.__AI_EXPORTER_INITIALIZED__) {
    return;
  }
  window.__AI_EXPORTER_INITIALIZED__ = true;

  const api = (typeof globalThis.browserAPI !== 'undefined')
    ? globalThis.browserAPI
    : ((typeof globalThis.browser !== 'undefined' && globalThis.browser.runtime) ? globalThis.browser : globalThis.chrome);

  // Helper to find the active platform based on URL
  function getActivePlatform() {
    if (!window.AI_PLATFORMS) return null;
    const currentUrl = window.location.href;
    for (const key in window.AI_PLATFORMS) {
      const platform = window.AI_PLATFORMS[key];
      // Skip planned / future stubs until flipped to beta/stable
      if (platform && platform.status === 'planned') continue;
      if (platform && typeof platform.matches === 'function' && platform.matches(currentUrl)) {
        return platform;
      }
    }
    return null;
  }

  // Dynamic Title Resolver for Single Page Applications (SPAs)
  // Fixes "ChatGPT" or stale titles when switching conversations in sidebar without page reload
  function resolveDynamicTitle(platform) {
    if (window.AI_UTILS && typeof window.AI_UTILS.resolveConversationTitle === 'function') {
      return window.AI_UTILS.resolveConversationTitle(platform ? platform.name : '');
    }
    return (document.title || 'Conversation').trim();
  }

  // Accurate message count estimator (ignores nested elements)
  function estimateMessageCount() {
    if (window.AI_UTILS && typeof window.AI_UTILS.estimateTurnCount === 'function') {
      return window.AI_UTILS.estimateTurnCount();
    }
    const nodes = document.querySelectorAll('[data-message-author-role], [data-role], [data-testid*="message"], article');
    return nodes.length || 0;
  }

  // ==========================================
  // Section 13.7: Temp Chat Guard Observer
  // ==========================================
  let tempGuardObserver = null;
  let tempGuardPending = false;
  let tempGuardIdleHandle = null;
  let lastObservedUrl = (typeof window !== 'undefined' && window.location) ? window.location.href : '';
  const observedTurnsWeakSet = new WeakSet();

  function isStreamingActive() {
    return Boolean(document.querySelector(
      '.result-streaming, [data-is-streaming="true"], .streaming, button[aria-label*="Stop" i], button[data-testid*="stop" i]'
    ));
  }

  function getTempStorageKey() {
    const slug = (window.location.pathname + window.location.search).replace(/[^a-zA-Z0-9_-]/g, '_');
    return `tempguard:chat:${slug.slice(0, 80)}`;
  }

  async function saveTempSnapshot(platform, conversation) {
    const msgs = conversation && (conversation.messages || conversation.turns);
    if (!msgs || msgs.length === 0) return;

    const storageKey = getTempStorageKey();
    const snapshot = {
      key: storageKey,
      platformId: platform.id,
      platformName: platform.name,
      title: conversation.title || resolveDynamicTitle(platform),
      url: window.location.href,
      turnCount: msgs.length,
      messages: msgs,
      turns: msgs,
      savedAt: Date.now()
    };
    if (api && api.storage && api.storage.local) {
      await api.storage.local.set({ [storageKey]: snapshot });
    }
  }

  async function performTempSnapshot() {
    tempGuardPending = false;
    const platform = getActivePlatform();
    if (!platform || typeof platform.extract !== 'function') return;

    // Do not snapshot during active generation stream
    if (isStreamingActive()) {
      scheduleTempSnapshot();
      return;
    }

    try {
      const conversation = await platform.extract({
        includeThinking: true,
        includeSources: true,
        isTempSnapshot: true
      });
      await saveTempSnapshot(platform, conversation);
    } catch (e) {
      // Non-critical background snapshot failure should not log noise
    }
  }

  function scheduleTempSnapshot() {
    if (tempGuardPending) return;
    tempGuardPending = true;

    if (tempGuardIdleHandle && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(tempGuardIdleHandle);
    }

    const callback = () => {
      tempGuardIdleHandle = null;
      performTempSnapshot();
    };

    if (typeof window.requestIdleCallback === 'function') {
      tempGuardIdleHandle = window.requestIdleCallback(callback, { timeout: 3000 });
    } else {
      tempGuardIdleHandle = setTimeout(callback, 2000);
    }
  }

  function initTempChatGuard() {
    const platform = getActivePlatform();
    if (!platform) return;

    const tempInfo = (typeof platform.detectTemporary === 'function')
      ? platform.detectTemporary()
      : { temp: false };

    // Also check user preference in storage (works on both Chrome callbacks and Firefox Promises)
    if (api && api.storage && api.storage.local && typeof api.storage.local.get === 'function') {
      const applyPref = (res) => {
        const enabled = res?.tempGuardEnabled !== false; // Default true
        if (enabled && tempInfo.temp) {
          startTempGuardObserver();
        } else {
          stopTempGuardObserver();
        }
      };
      const isFirefoxBrowser = typeof globalThis.browser !== 'undefined' && api === globalThis.browser;
      if (isFirefoxBrowser) {
        Promise.resolve(api.storage.local.get(['tempGuardEnabled'])).then(applyPref).catch(() => {
          if (tempInfo.temp) startTempGuardObserver();
        });
      } else {
        api.storage.local.get(['tempGuardEnabled'], applyPref);
      }
    } else if (tempInfo.temp) {
      startTempGuardObserver();
    }
  }

  function startTempGuardObserver() {
    if (tempGuardObserver) return;
    const root = document.querySelector('main, [role="main"], #chat-container, .conversation-container') || document.body;
    if (!root) return;

    tempGuardObserver = new MutationObserver((mutations) => {
      let hasNewContent = false;
      for (const m of mutations) {
        if (m.addedNodes && m.addedNodes.length > 0) {
          for (let i = 0; i < m.addedNodes.length; i++) {
            const node = m.addedNodes[i];
            if (node.nodeType === 1 && !observedTurnsWeakSet.has(node)) {
              observedTurnsWeakSet.add(node);
              hasNewContent = true;
            }
          }
        }
      }
      if (hasNewContent) {
        scheduleTempSnapshot();
      }
    });

    tempGuardObserver.observe(root, { childList: true, subtree: true });
    // Run initial snapshot on start
    scheduleTempSnapshot();
  }

  function stopTempGuardObserver() {
    if (tempGuardObserver) {
      tempGuardObserver.disconnect();
      tempGuardObserver = null;
    }
    if (tempGuardIdleHandle) {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(tempGuardIdleHandle);
      } else {
        clearTimeout(tempGuardIdleHandle);
      }
      tempGuardIdleHandle = null;
    }
    tempGuardPending = false;
  }

  // Pagehide event to flush final snapshot when closing temporary chat tab (H43)
  window.addEventListener('pagehide', () => {
    if (tempGuardObserver) {
      performTempSnapshot();
    }
  });

  // Monitor SPA navigation so TempGuard activates/stops when switching chats without reload
  function handlePotentialSpaNav() {
    const href = (window.location && window.location.href) || '';
    if (href && href !== lastObservedUrl) {
      lastObservedUrl = href;
      setTimeout(initTempChatGuard, 600);
    }
  }
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('popstate', handlePotentialSpaNav);
      window.addEventListener('hashchange', handlePotentialSpaNav);
    }
    if (typeof history !== 'undefined' && history && typeof history.pushState === 'function') {
      const origPush = history.pushState;
      history.pushState = function() {
        const res = origPush.apply(this, arguments);
        handlePotentialSpaNav();
        return res;
      };
      const origReplace = history.replaceState;
      if (typeof origReplace === 'function') {
        history.replaceState = function() {
          const res = origReplace.apply(this, arguments);
          handlePotentialSpaNav();
          return res;
        };
      }
    }
  } catch (e) {}

  // Watch for storage changes to enable/disable guard dynamically
  if (api && api.storage && api.storage.onChanged) {
    api.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.tempGuardEnabled) {
        initTempChatGuard();
      }
    });
  }

  // Run initial check for temp chat mode after document is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTempChatGuard);
  } else {
    setTimeout(initTempChatGuard, 1000);
  }

  // Message listener for popup and background requests
  api.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // 1. Detect platform and basic metadata
    if (request.action === 'DETECT_PLATFORM') {
      const platform = getActivePlatform();
      if (!platform) {
        sendResponse({ supported: false });
        return true;
      }

      const title = resolveDynamicTitle(platform);
      const count = estimateMessageCount();

      // Check temporary / incognito chat mode
      const tempInfo = (typeof platform.detectTemporary === 'function')
        ? platform.detectTemporary()
        : { temp: false };

      if (tempInfo.temp) {
        initTempChatGuard();
      }

      sendResponse({
        supported: true,
        platformId: platform.id,
        platformName: platform.name,
        title: title,
        url: window.location.href,
        messageCount: count,
        isTemporary: tempInfo.temp === true,
        tempMode: tempInfo.mode || 'Temporary Chat'
      });
      return true;
    }

    // 2. Extract complete conversation
    if (request.action === 'EXTRACT_CONVERSATION') {
      const platform = getActivePlatform();
      if (!platform) {
        sendResponse({
          success: false,
          error: { code: 'NOT_A_CHAT', message: 'Platform extractor not found for this URL.' }
        });
        return true;
      }

      (async () => {
        try {
          const extractOpts = {
            includeThinking: request.options?.includeThinking !== false,
            includeSources: request.options?.includeSources !== false,
            ...(request.options || {})
          };
          const conversation = await platform.extract(extractOpts);

          if (!conversation || !Array.isArray(conversation.messages) || conversation.messages.length === 0) {
            sendResponse({
              success: false,
              error: {
                code: 'NOT_A_CHAT',
                message: 'No messages found in this conversation. Open an active chat thread and try again.'
              }
            });
            return;
          }

          // Ensure title is filled
          if (!conversation.title) {
            conversation.title = resolveDynamicTitle(platform);
          }

          // Ensure temporary chat metadata is propagated for ALL platforms
          const tempInfo = (typeof platform.detectTemporary === 'function')
            ? platform.detectTemporary()
            : { temp: false };
          if (tempInfo.temp && !conversation.temporary) {
            conversation.temporary = true;
            conversation.temporaryMode = tempInfo.mode || 'Temporary Chat';
            conversation.capturedFrom = conversation.capturedFrom || 'dom';
          }

          // Defense-in-depth: Enforce chronological order across all platforms
          if (window.AI_UTILS && typeof window.AI_UTILS.ensureChronologicalOrder === 'function') {
            conversation.messages = window.AI_UTILS.ensureChronologicalOrder(conversation.messages);
          }

          // Persist backup snapshot if temporary chat
          if (conversation.temporary) {
            saveTempSnapshot(platform, conversation).catch(() => {});
          }

          sendResponse({ success: true, data: conversation });
        } catch (err) {
          console.error('[Universal AI Exporter] Extraction error:', err);
          sendResponse({
            success: false,
            error: {
              code: (err && err.code) || 'SCHEMA',
              message: (err && err.message) || 'Failed to extract messages.'
            }
          });
        }
      })();
      return true; // Keep channel open for async response
    }

    // 3. Query or trigger temporary chat snapshot
    if (request.action === 'TRIGGER_TEMP_SNAPSHOT') {
      performTempSnapshot().then(() => {
        sendResponse({ success: true });
      }).catch(err => {
        sendResponse({ success: false, error: err.message });
      });
      return true;
    }
  });
})();
