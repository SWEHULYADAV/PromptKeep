// AI Chat Exporter - Background Service Worker (100% Vanilla JS)
// Uses universal browserAPI from shim.js & Offscreen Document for downloads (R0-7)

try {
  if (typeof importScripts === 'function') {
    importScripts(
      'shim.js',
      'formats/markdown.js',
      'formats/json.js',
      'formats/text.js',
      'formats/html.js',
      'formats/pdf.js',
      'formats/zip.js',
      'formats/docx.js'
    );
  }
} catch (e) {
  console.error('[AI Exporter Background] importScripts error:', e);
}

const api = (typeof globalThis.browserAPI !== 'undefined')
  ? globalThis.browserAPI
  : ((typeof globalThis.browser !== 'undefined' && globalThis.browser.runtime) ? globalThis.browser : globalThis.chrome);

const isFirefoxBrowser = typeof globalThis.browser !== 'undefined' && api === globalThis.browser;

function sendTabMessageAsync(tabId, message) {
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

function downloadAsync(options) {
  if (isFirefoxBrowser) {
    return Promise.resolve(api.downloads.download(options));
  }
  return new Promise((resolve, reject) => {
    try {
      api.downloads.download(options, (downloadId) => {
        if (api.runtime && api.runtime.lastError) {
          reject(new Error(api.runtime.lastError.message));
        } else {
          resolve(downloadId);
        }
      });
    } catch (err) {
      reject(err);
    }
  });
}

// Helper to ensure offscreen document exists in Chrome MV3
async function ensureOffscreenDocument() {
  if (typeof chrome !== 'undefined' && chrome.offscreen && chrome.offscreen.createDocument) {
    try {
      const existing = await chrome.offscreen.hasDocument?.();
      if (!existing) {
        await chrome.offscreen.createDocument({
          url: 'offscreen.html',
          reasons: ['BLOBS'],
          justification: 'Create Blob URL for file export download'
        });
      }
    } catch (e) {
      if (!String(e?.message || '').toLowerCase().includes('single offscreen')) {
        throw e;
      }
    }
  }
}

// Clean illegal filename characters for Windows / macOS / Linux
// Protects multi-byte Unicode surrogate pairs (H26)
function sanitizeFilename(name) {
  let clean = (name || '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').trim();
  // Strip Windows reserved filenames (H28)
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  if (reserved.test(clean)) {
    clean = '_' + clean;
  }
  // Safe Unicode surrogate-pair slicing (H26)
  const chars = Array.from(clean);
  if (chars.length > 120) {
    clean = chars.slice(0, 120).join('');
  }
  return clean || 'ai-chat-export';
}

// 1. Zero-Refresh Auto-Injector on Extension Load / Update
api.runtime.onInstalled.addListener(async () => {
  try {
    const manifest = api.runtime.getManifest();
    const contentScripts = manifest.content_scripts || [];
    
    for (const cs of contentScripts) {
      const matches = cs.matches || [];
      const jsFiles = cs.js || [];
      if (jsFiles.length === 0) continue;

      for (const pattern of matches) {
        try {
          const tabs = await api.tabs.query({ url: pattern });
          for (const tab of tabs) {
            if (!tab.id || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) continue;
            try {
              await api.scripting.executeScript({
                target: { tabId: tab.id },
                files: jsFiles
              });
            } catch (tabErr) {}
          }
        } catch (queryErr) {}
      }
    }
  } catch (err) {
    console.error('[AI Exporter Background] Auto-injection failed:', err);
  }
});

// Active background export jobs tracked in memory + storage.session (R0-7)
const activeJobs = new Map();

async function setJobSessionState(jobId, state) {
  activeJobs.set(jobId, state);
  if (api.storage && api.storage.session) {
    try {
      await api.storage.session.set({ ['job:' + jobId]: state });
    } catch (e) {}
  }
}

// 2. Message Listener for Downloads, Job Control & Tab Printing
api.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Download execution direct fallback
  if (request.action === 'DOWNLOAD_FILE') {
    const filename = sanitizeFilename(request.filename || 'export.md');
    let targetUrl = request.blobUrl;
    
    if (!targetUrl && request.content) {
      const mimeType = request.mimeType || 'text/plain;charset=utf-8';
      targetUrl = `data:${mimeType},${encodeURIComponent(request.content)}`;
    }

    if (!targetUrl) {
      sendResponse({ success: false, error: { code: 'SCHEMA', message: 'No content or download URL provided.' } });
      return true;
    }

    try {
      downloadAsync({
        url: targetUrl,
        filename: filename,
        saveAs: false
      }).then((downloadId) => {
        sendResponse({ success: true, downloadId });
      }).catch((err) => {
        sendResponse({ success: false, error: { code: 'NETWORK', message: err.message } });
      });
    } catch (err) {
      sendResponse({ success: false, error: { code: 'NETWORK', message: err.message } });
    }
    return true;
  }

  // Background Export Coordinator (R0-7: runs completely detached from popup)
  if (request.action === 'START_BACKGROUND_EXPORT') {
    const jobId = request.jobId || ('job_' + Date.now());
    const jobData = {
      status: 'extracting',
      tabId: request.tabId,
      format: request.format || 'markdown',
      options: request.options || {},
      startedAt: Date.now()
    };

    setJobSessionState(jobId, jobData);

    (async () => {
      try {
        // Send extract command to tab content script (Promise-safe for both Chrome & Firefox)
        let res;
        try {
          res = await sendTabMessageAsync(request.tabId, {
            action: 'EXTRACT_CONVERSATION',
            options: request.options
          });
        } catch (tabErr) {
          res = { success: false, error: { code: 'NOT_A_CHAT', message: tabErr.message || 'Extraction failed.' } };
        }

        if (!activeJobs.has(jobId)) return; // Cancelled while extracting

        if (!res || !res.success || !res.data) {
          const rawErr = res?.error;
          const errObj = (rawErr && typeof rawErr === 'object')
            ? rawErr
            : {
                code: 'NOT_A_CHAT',
                message: (typeof rawErr === 'string' && rawErr) || 'Extraction failed.'
              };
          await setJobSessionState(jobId, { status: 'failed', error: errObj });
          api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'failed', error: errObj }).catch(() => {});
          return;
        }

        const conversation = res.data;
        await setJobSessionState(jobId, { status: 'formatting', dataCount: conversation.messages?.length || 0 });
        api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'formatting' }).catch(() => {});

        const datePart = new Date().toISOString().slice(0, 10);
        const cleanTitle = (conversation.title || 'chat').replace(/[<>:"/\\|?*\x00-\x1F]/g, '').trim() || 'chat';
        const formats = globalThis.AI_FORMATS || {};
        const formatEngine = formats[request.format];
        if (!formatEngine) {
          const schemaErr = { code: 'SCHEMA', message: `Format engine "${request.format}" not found.` };
          await setJobSessionState(jobId, { status: 'failed', error: schemaErr });
          api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'failed', error: schemaErr }).catch(() => {});
          return;
        }

        const ext = formatEngine.extension || `.${request.format}`;
        const filename = sanitizeFilename(`${conversation.platform || 'AI'} - ${cleanTitle} (${datePart})${ext}`);

        if (!activeJobs.has(jobId)) return; // Cancelled before output

        // PDF Mode: opens printable preview tab (works in both Firefox & Chrome MV3 Service Worker)
        if (request.format === 'pdf') {
          const fileContent = await formatEngine.generate(conversation, request.options);
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            const blob = new Blob([fileContent], { type: 'text/html;charset=utf-8' });
            const blobUrl = URL.createObjectURL(blob);
            await api.tabs.create({ url: blobUrl });
            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
            await setJobSessionState(jobId, { status: 'complete', completedAt: Date.now() });
            api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'complete' }).catch(() => {});
            return;
          }

          // Chrome MV3 Service Worker: open printable data: URL tab (bypasses extension CSP blocking inline print script)
          try {
            const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(fileContent)}`;
            await api.tabs.create({ url: dataUrl });
            await setJobSessionState(jobId, { status: 'complete', completedAt: Date.now() });
            api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'complete' }).catch(() => {});
            return;
          } catch (tabErr) {
            // Fallback for oversized conversations: download printable HTML via offscreen
          }
        }

        // Chrome: Offscreen document path for Blob creation & download
        if (typeof chrome !== 'undefined' && chrome.offscreen) {
          await ensureOffscreenDocument();
          if (!activeJobs.has(jobId)) return;
          api.runtime.sendMessage({
            action: 'OFFSCREEN_FORMAT_AND_DOWNLOAD',
            conversation,
            format: request.format,
            options: request.options,
            filename
          }, async (offRes) => {
            if (offRes && offRes.success) {
              await setJobSessionState(jobId, { status: 'complete', downloadId: offRes.downloadId, completedAt: Date.now() });
              api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'complete' }).catch(() => {});
            } else {
              const failErr = offRes?.error || { code: 'SCHEMA', message: api.runtime.lastError?.message || 'Download failed in offscreen document.' };
              await setJobSessionState(jobId, { status: 'failed', error: failErr });
              api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'failed', error: failErr }).catch(() => {});
            }
          });
        } else {
          // Firefox event page path (direct DOM/Blob access)
          const fileContent = await formatEngine.generate(conversation, request.options);
          if (!activeJobs.has(jobId)) return;
          const blob = (fileContent instanceof Blob)
            ? fileContent
            : new Blob([fileContent], { type: formatEngine.mimeType });
          const blobUrl = URL.createObjectURL(blob);

          try {
            const downloadId = await downloadAsync({
              url: blobUrl,
              filename: filename,
              saveAs: false
            });
            setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
            await setJobSessionState(jobId, { status: 'complete', downloadId, completedAt: Date.now() });
            api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'complete' }).catch(() => {});
          } catch (dlErrObj) {
            setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
            const dlErr = { code: 'NETWORK', message: dlErrObj.message || 'Download failed.' };
            await setJobSessionState(jobId, { status: 'failed', error: dlErr });
            api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'failed', error: dlErr }).catch(() => {});
          }
        }
      } catch (err) {
        const errObj = { code: 'NETWORK', message: err.message };
        await setJobSessionState(jobId, { status: 'failed', error: errObj });
        api.runtime.sendMessage({ action: 'EXPORT_PROGRESS', jobId, status: 'failed', error: errObj }).catch(() => {});
      }
    })();

    sendResponse({ success: true, jobId });
    return true;
  }

  // Query background job status (retains state across popup closing)
  if (request.action === 'GET_JOB_STATUS') {
    const job = activeJobs.get(request.jobId) || { status: 'none' };
    sendResponse(job);
    return true;
  }

  // Cancel background export job (H39)
  if (request.action === 'CANCEL_EXPORT') {
    if (request.jobId) {
      activeJobs.delete(request.jobId);
      if (api.storage && api.storage.session) {
        api.storage.session.remove('job:' + request.jobId).catch(() => {});
      }
    }
    sendResponse({ success: true });
    return true;
  }
});

// 3. Temp chat guard auto-purge alarm (purges snapshots older than 24h)
try {
  api.alarms.create('tempguard-purge', { periodInMinutes: 30 });
  api.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'tempguard-purge') {
      purgeExpiredTempChats();
    }
  });
  api.runtime.onStartup.addListener(() => {
    purgeExpiredTempChats();
  });
} catch (e) {}

async function purgeExpiredTempChats() {
  try {
    const all = await api.storage.local.get(null);
    const now = Date.now();
    const dead = Object.entries(all)
      .filter(([k, v]) => k.startsWith('tempguard:chat:') && (now - (v?.savedAt || 0) > 24 * 60 * 60 * 1000))
      .map(([k]) => k);
    if (dead.length > 0) {
      await api.storage.local.remove(dead);
    }
  } catch (e) {}
}
