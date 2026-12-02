// AI Chat Exporter - Popup Logic (100% Vanilla JS)
// R0-3: 0 innerHTML calls (pure DOM methods)
// R0-6: Typed error codes (AUTH, RATE_LIMIT, SCHEMA, NOT_A_CHAT, NETWORK) & inline SVG icons
// R0-7: Detached background export coordination via background service worker & offscreen
document.addEventListener('DOMContentLoaded', async () => {
  const api = (typeof globalThis.browserAPI !== 'undefined')
    ? globalThis.browserAPI
    : ((typeof globalThis.browser !== 'undefined' && globalThis.browser.runtime) ? globalThis.browser : globalThis.chrome);

  const isFirefoxBrowser = typeof globalThis.browser !== 'undefined' && api === globalThis.browser;

  function sendTabMessage(tabId, message) {
    if (isFirefoxBrowser) {
      return Promise.resolve(api.tabs.sendMessage(tabId, message));
    }
    return new Promise((resolve, reject) => {
      try {
        api.tabs.sendMessage(tabId, message, (res) => {
          if (api.runtime && api.runtime.lastError) {
            reject(new Error(api.runtime.lastError.message));
          } else {
            resolve(res);
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function sendRuntimeMessage(message) {
    if (isFirefoxBrowser) {
      return Promise.resolve(api.runtime.sendMessage(message));
    }
    return new Promise((resolve, reject) => {
      try {
        api.runtime.sendMessage(message, (res) => {
          if (api.runtime && api.runtime.lastError) {
            reject(new Error(api.runtime.lastError.message));
          } else {
            resolve(res);
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  // DOM Elements
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const convMeta = document.getElementById('convMeta');
  const convTitle = document.getElementById('convTitle');
  const msgCountBadge = document.getElementById('msgCountBadge');
  const exportPanel = document.getElementById('exportPanel');
  const unsupportedPanel = document.getElementById('unsupportedPanel');
  const builtinPanel = document.getElementById('builtinPanel');
  const tempChatCard = document.getElementById('tempChatCard');
  const stateCard = document.getElementById('stateCard');
  
  const formatChips = document.querySelectorAll('.chip');
  const optThinking = document.getElementById('optThinking');
  const optSources = document.getElementById('optSources');
  
  const btnExport = document.getElementById('btnExport');
  const btnExportText = document.getElementById('btnExportText');
  const btnCopy = document.getElementById('btnCopy');
  const btnCopyText = document.getElementById('btnCopyText');
  const btnCancel = document.getElementById('btnCancel');
  
  const noticeBanner = document.getElementById('noticeBanner');
  const noticeProgress = document.getElementById('noticeProgress');
  const progressBarFill = document.getElementById('progressBarFill');
  const noticePercent = document.getElementById('noticePercent');
  const noticeText = document.getElementById('noticeText');

  let activeTab = null;
  let detectedPlatform = null;
  let selectedFormat = 'markdown';
  let progressTimer = null;
  let activeJobId = null;
  let hasOptionalPermission = true;

  // Restore saved user preferences (format, thinking, sources)
  if (api && api.storage && api.storage.local) {
    try {
      const prefs = await api.storage.local.get(['selectedFormat', 'includeThinking', 'includeSources']);
      if (prefs) {
        if (typeof prefs.includeThinking === 'boolean' && optThinking) {
          optThinking.checked = prefs.includeThinking;
        }
        if (typeof prefs.includeSources === 'boolean' && optSources) {
          optSources.checked = prefs.includeSources;
        }
        if (prefs.selectedFormat) {
          const matchingChip = Array.from(formatChips).find(c => c.getAttribute('data-format') === prefs.selectedFormat);
          if (matchingChip) {
            formatChips.forEach(c => c.classList.remove('active'));
            matchingChip.classList.add('active');
            selectedFormat = prefs.selectedFormat;
          }
        }
      }
    } catch (e) {}
  }

  if (optThinking) {
    optThinking.addEventListener('change', () => {
      if (api?.storage?.local) {
        api.storage.local.set({ includeThinking: optThinking.checked }).catch(() => {});
      }
    });
  }
  if (optSources) {
    optSources.addEventListener('change', () => {
      if (api?.storage?.local) {
        api.storage.local.set({ includeSources: optSources.checked }).catch(() => {});
      }
    });
  }

  // Helper to construct inline SVG icon elements (R0-6: replaces all emojis)
  function createSvgIcon(code) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.style.marginRight = '6px';
    svg.style.flexShrink = '0';
    svg.style.display = 'inline-block';
    svg.style.verticalAlign = 'text-bottom';

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');

    if (code === 'AUTH') {
      // Lock icon
      path.setAttribute('d', 'M10 2a4 4 0 00-4 4v2H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-1V6a4 4 0 00-4-4zm-2 4a2 2 0 114 0v2H8V6z');
    } else if (code === 'RATE_LIMIT') {
      // Clock icon
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('d', 'M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z');
    } else if (code === 'SCHEMA') {
      // Warning triangle icon
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('d', 'M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z');
    } else if (code === 'NOT_A_CHAT') {
      // Chat bubble icon
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('d', 'M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z');
    } else {
      // Network / Wifi icon
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('d', 'M17.778 8.222c-4.296-4.296-11.26-4.296-15.556 0A1 1 0 01.808 6.808c5.076-5.077 13.308-5.077 18.384 0a1 1 0 01-1.414 1.414zM14.95 11.05a7 7 0 00-9.9 0 1 1 0 01-1.414-1.414 9 9 0 0112.728 0 1 1 0 01-1.414 1.414zM10 13a2 2 0 100 4 2 2 0 000-4z');
    }

    svg.appendChild(path);
    return svg;
  }

  // Safe DOM builder replacing all innerHTML usage (R0-3)
  function showStateCard(type, code, titleText, messageText) {
    if (!stateCard) return;
    stateCard.className = `state-card ${type}`;
    stateCard.replaceChildren();

    const titleEl = document.createElement('div');
    titleEl.className = 'state-card-title';
    titleEl.appendChild(createSvgIcon(code));

    const spanText = document.createElement('span');
    spanText.textContent = titleText;
    titleEl.appendChild(spanText);

    const msgEl = document.createElement('div');
    msgEl.textContent = messageText;

    stateCard.appendChild(titleEl);
    stateCard.appendChild(msgEl);
    stateCard.style.display = 'block';
  }

  function hideStateCard() {
    if (stateCard) {
      stateCard.style.display = 'none';
      stateCard.replaceChildren();
    }
  }

  // Helper to update progress bar and status text (using textContent only)
  function setProgress(percent, text, isError = false) {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }

    if (!noticeBanner) return;
    noticeBanner.style.display = 'flex';
    noticeBanner.classList.toggle('error', isError);

    if (isError) {
      if (noticeText) noticeText.textContent = text;
      if (noticePercent) noticePercent.textContent = '!';
      if (noticeProgress) noticeProgress.style.display = 'none';
      return;
    }

    if (noticeProgress) noticeProgress.style.display = 'block';
    if (noticeText) noticeText.textContent = text;
    const clamped = Math.min(100, Math.max(0, Math.round(percent)));
    if (noticePercent) noticePercent.textContent = `${clamped}%`;
    if (progressBarFill) progressBarFill.style.width = `${clamped}%`;
  }

  function simulateProgress(startPercent, endPercent, text, durationMs = 800) {
    setProgress(startPercent, text);
    const startTime = Date.now();
    if (progressTimer) clearInterval(progressTimer);

    progressTimer = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const current = startPercent + (endPercent - startPercent) * progress;
      setProgress(current, text);
      if (progress >= 1) {
        clearInterval(progressTimer);
        progressTimer = null;
      }
    }, 40);
  }

  function hideNotice() {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
    if (noticeBanner) noticeBanner.style.display = 'none';
  }

  function resetActionButtons() {
    btnExport.disabled = false;
    btnCopy.disabled = false;
    btnExportText.textContent = (detectedPlatform && detectedPlatform.isTemporary) ? 'Export now' : 'Export Chat';
    btnCopyText.textContent = 'Copy Markdown';
    if (btnCancel) btnCancel.style.display = 'none';
    activeJobId = null;
  }

  // Typed Error Code Handler (R0-6: AUTH, RATE_LIMIT, SCHEMA, NOT_A_CHAT, NETWORK)
  function handleTypedError(errObj) {
    const isStr = typeof errObj === 'string';
    const code = (!isStr && errObj?.code) || 'NETWORK';
    const message = (isStr ? errObj : errObj?.message) || 'Extraction failed.';

    if (code === 'AUTH') {
      showStateCard('warning', 'AUTH', 'Signed Out', message || 'You are signed out of this platform. Please sign in to your account in this tab, then try exporting again.');
      setProgress(0, 'Authentication required.', true);
    } else if (code === 'RATE_LIMIT') {
      showStateCard('warning', 'RATE_LIMIT', 'Rate Limited', message || 'This platform is rate limiting requests. Please wait a minute and try exporting again.');
      setProgress(0, 'Rate limit encountered.', true);
    } else if (code === 'SCHEMA') {
      showStateCard('error', 'SCHEMA', 'Export Issue', message);
      setProgress(0, `Error: ${message}`, true);
    } else if (code === 'NOT_A_CHAT') {
      showStateCard('warning', 'NOT_A_CHAT', 'Not a Conversation', message || 'No active chat thread was found on this page. Please open a chat conversation to export.');
      setProgress(0, 'Not an active chat.', true);
    } else {
      showStateCard('error', 'NETWORK', 'Connection Issue', message);
      setProgress(0, `Error: ${message}`, true);
    }
  }

  // Listen for background export progress (R0-7)
  if (api && api.runtime && api.runtime.onMessage) {
    api.runtime.onMessage.addListener((msg) => {
      if (msg.action === 'EXPORT_PROGRESS' && (!activeJobId || msg.jobId === activeJobId)) {
        if (msg.status === 'formatting') {
          setProgress(75, 'Formatting output document...');
        } else if (msg.status === 'complete') {
          setProgress(100, '✓ Export complete! Saved to Downloads.');
          resetActionButtons();
          setTimeout(hideNotice, 3500);
        } else if (msg.status === 'failed') {
          handleTypedError(msg.error);
          resetActionButtons();
        }
      }
    });
  }

  // Format selection chips
  formatChips.forEach(chip => {
    chip.addEventListener('click', () => {
      formatChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      selectedFormat = chip.getAttribute('data-format') || 'markdown';
      if (api?.storage?.local) {
        api.storage.local.set({ selectedFormat }).catch(() => {});
      }
    });
  });

  // Query Active Browser Tab
  try {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0];
  } catch (err) {
    console.error('Failed to get active tab:', err);
  }

  if (!activeTab || !activeTab.id || !activeTab.url) {
    showUnsupportedState('Could not access active browser tab.');
    return;
  }

  // Non-web browser page check
  if (!/^https?:/i.test(activeTab.url)) {
    showBuiltinPanelState();
    return;
  }

  // Active in-scope platform scripts for auto-injection (parked platforms excluded per R0-4)
  const scriptFiles = [
    'shim.js',
    'lib/turndown.js',
    'lib/turndown-plugin-gfm.js',
    'platforms/shared.js',
    'platforms/chatgpt.js',
    'platforms/claude.js',
    'platforms/gemini.js',
    'platforms/deepseek.js',
    'platforms/perplexity.js',
    'platforms/grok.js',
    'platforms/copilot.js',
    'platforms/arena.js',
    'platforms/kimi.js',
    'platforms/doubao.js',
    'platforms/qwen.js',
    'platforms/yuanbao.js',
    'platforms/zai.js',
    'platforms/mistral.js',
    'platforms/metaai.js',
    'platforms/aistudio.js',
    'platforms/notebooklm.js',
    'platforms/infinall.js',
    'platforms/aimode.js',
    'platforms/v1_1_stubs.js',
    'content.js'
  ];

  async function detectPlatform(allowRetry = true) {
    let response = null;
    try {
      response = await sendTabMessage(activeTab.id, { action: 'DETECT_PLATFORM' });
    } catch (e) {
      response = null;
    }

    if (!response || !response.supported) {
      if (allowRetry && activeTab.id) {
        try {
          await api.scripting.executeScript({
            target: { tabId: activeTab.id },
            files: scriptFiles
          });
          await detectPlatform(false);
          return;
        } catch (injectErr) {}
      }
      showUnsupportedState('No supported AI chat detected on this page.');
      return;
    }

    detectedPlatform = response;
    statusDot.className = 'status-dot connected';
    statusText.textContent = `Connected: ${response.platformName}`;

    convTitle.textContent = response.title || 'Active Conversation';
    msgCountBadge.textContent = `${response.messageCount || 0} messages`;
    convMeta.style.display = 'flex';

    // Pre-check optional permissions without consuming user gesture (H17)
    if (detectedPlatform.platformId === 'aimode') {
      try {
        const origin = new URL(activeTab.url).origin + '/*';
        hasOptionalPermission = await api.permissions.contains({ origins: [origin] });
      } catch (e) {
        hasOptionalPermission = false;
      }
    } else {
      hasOptionalPermission = true;
    }

    // Temporary chat mode handling
    if (response.isTemporary) {
      if (tempChatCard) {
        tempChatCard.style.display = 'flex';
        const bodyEl = tempChatCard.querySelector('.temp-card-body');
        if (bodyEl) {
          bodyEl.textContent = `This chat is not saved in ${response.platformName} history. Export it before you close this tab, or it is gone.`;
        }
      }
      btnExportText.textContent = 'Export now';
    } else {
      if (tempChatCard) tempChatCard.style.display = 'none';
      btnExportText.textContent = 'Export Chat';
    }

    exportPanel.style.display = 'block';
    unsupportedPanel.style.display = 'none';
    if (builtinPanel) builtinPanel.style.display = 'none';
  }

  detectPlatform(true);

  function showUnsupportedState(msg) {
    statusDot.className = 'status-dot unsupported';
    statusText.textContent = 'Unsupported Page';
    convMeta.style.display = 'none';
    exportPanel.style.display = 'none';
    unsupportedPanel.style.display = 'block';
    if (builtinPanel) builtinPanel.style.display = 'none';
  }

  function showBuiltinPanelState() {
    statusDot.className = 'status-dot unsupported';
    statusText.textContent = 'Browser Built-in Panel';
    convMeta.style.display = 'none';
    exportPanel.style.display = 'none';
    unsupportedPanel.style.display = 'none';
    if (builtinPanel) builtinPanel.style.display = 'block';
  }

  // Cancel Button Handler
  if (btnCancel) {
    btnCancel.addEventListener('click', () => {
      if (activeJobId) {
        api.runtime.sendMessage({ action: 'CANCEL_EXPORT', jobId: activeJobId });
      }
      setProgress(0, 'Export cancelled by user.');
      resetActionButtons();
      setTimeout(hideNotice, 2000);
    });
  }

  // Export Button Click Handler (R0-7: dispatches to background service worker)
  btnExport.addEventListener('click', async () => {
    if (!activeTab || !activeTab.id) return;
    hideStateCard();

    // H17 User Gesture preservation
    if (!hasOptionalPermission && detectedPlatform && detectedPlatform.platformId === 'aimode') {
      try {
        const origin = new URL(activeTab.url).origin + '/*';
        const granted = await api.permissions.request({ origins: [origin] });
        if (!granted) {
          setProgress(0, 'Permission declined. Export is not possible without it.', true);
          return;
        }
        hasOptionalPermission = true;
      } catch (err) {
        setProgress(0, 'Permission request failed.', true);
        return;
      }
    }

    btnExport.disabled = true;
    btnCopy.disabled = true;
    btnExportText.textContent = 'Exporting...';
    if (btnCancel) btnCancel.style.display = 'block';

    simulateProgress(10, 50, 'Extracting messages & reasoning...', 1000);

    const options = {
      includeThinking: optThinking.checked,
      includeSources: optSources.checked
    };

    activeJobId = 'job_' + Date.now();

    // Completely hand off export execution to background (R0-7)
    try {
      const resp = await sendRuntimeMessage({
        action: 'START_BACKGROUND_EXPORT',
        jobId: activeJobId,
        tabId: activeTab.id,
        format: selectedFormat,
        options: options
      });
      if (!resp || !resp.success) {
        handleTypedError(resp?.error || { code: 'NETWORK', message: 'Could not start export job.' });
        resetActionButtons();
      }
    } catch (err) {
      handleTypedError({ code: 'NETWORK', message: err.message });
      resetActionButtons();
    }
  });

  // Copy Markdown to Clipboard Handler
  btnCopy.addEventListener('click', async () => {
    if (!activeTab || !activeTab.id) return;
    hideStateCard();

    if (!hasOptionalPermission && detectedPlatform && detectedPlatform.platformId === 'aimode') {
      try {
        const origin = new URL(activeTab.url).origin + '/*';
        const granted = await api.permissions.request({ origins: [origin] });
        if (!granted) {
          setProgress(0, 'Permission declined. Export is not possible without it.', true);
          return;
        }
        hasOptionalPermission = true;
      } catch (err) {
        setProgress(0, 'Permission request failed.', true);
        return;
      }
    }

    btnCopy.disabled = true;
    btnExport.disabled = true;
    btnCopyText.textContent = 'Copying...';

    simulateProgress(15, 60, 'Extracting chat for clipboard...', 800);

    const options = {
      includeThinking: optThinking.checked,
      includeSources: optSources.checked
    };

    let res;
    try {
      res = await sendTabMessage(activeTab.id, { action: 'EXTRACT_CONVERSATION', options });
    } catch (err) {
      handleTypedError({ code: 'NOT_A_CHAT', message: err.message || 'Could not reach active tab.' });
      resetActionButtons();
      return;
    }

    if (!res || !res.success || !res.data) {
      handleTypedError(res?.error || { code: 'NOT_A_CHAT', message: 'Extraction failed.' });
      resetActionButtons();
      return;
    }

    simulateProgress(65, 85, 'Converting to clean Markdown...', 300);

    const mdEngine = window.AI_FORMATS && window.AI_FORMATS['markdown'];
    let markdown = '';
    try {
      markdown = mdEngine ? mdEngine.generate(res.data, options) : (res.data.messages || []).map(m => m.content).join('\n\n');
    } catch (e) {
      markdown = (res.data.messages || []).map(m => m.content).join('\n\n');
    }

    simulateProgress(88, 98, 'Writing to clipboard...', 200);

    try {
      await copyTextToClipboard(markdown);
      setProgress(100, '✓ Copied to clipboard!');
      btnCopyText.textContent = '✓ Copied!';
      btnCopy.disabled = false;
      btnExport.disabled = false;
      setTimeout(() => { btnCopyText.textContent = 'Copy Markdown'; }, 2500);
      setTimeout(hideNotice, 3000);
    } catch (e) {
      handleTypedError({ code: 'SCHEMA', message: 'Could not write to clipboard. Try downloading Markdown instead.' });
      resetActionButtons();
    }
  });

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch (err) {
        // Fall through to execCommand fallback if user gesture expired during async extraction
      }
    }

    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) {
      throw new Error('Clipboard copy failed');
    }
  }
});
