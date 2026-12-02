// AI Chat Exporter - Offscreen Document (100% Vanilla JS)
// Handles Blob creation and download initiation for Chrome MV3 service worker
const api = (typeof globalThis.browserAPI !== 'undefined')
  ? globalThis.browserAPI
  : ((typeof globalThis.browser !== 'undefined' && globalThis.browser.runtime) ? globalThis.browser : globalThis.chrome);

api.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'OFFSCREEN_FORMAT_AND_DOWNLOAD') {
    (async () => {
      try {
        const { conversation, format, options, filename } = request;
        const formats = globalThis.AI_FORMATS || window.AI_FORMATS || {};
        const formatEngine = formats[format];
        if (!formatEngine) {
          sendResponse({
            success: false,
            error: { code: 'SCHEMA', message: `Format engine "${format}" not found.` }
          });
          return;
        }

        const fileContent = await formatEngine.generate(conversation, options);
        const blob = (fileContent instanceof Blob)
          ? fileContent
          : new Blob([fileContent], { type: formatEngine.mimeType });

        const blobUrl = URL.createObjectURL(blob);

        api.downloads.download({
          url: blobUrl,
          filename: filename,
          saveAs: false
        }, (downloadId) => {
          setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
          if (api.runtime.lastError) {
            sendResponse({
              success: false,
              error: { code: 'NETWORK', message: api.runtime.lastError.message }
            });
          } else {
            sendResponse({ success: true, downloadId });
          }
        });
      } catch (err) {
        sendResponse({
          success: false,
          error: { code: 'SCHEMA', message: err.message || 'Formatting error' }
        });
      }
    })();
    return true; // async channel open
  }
});
