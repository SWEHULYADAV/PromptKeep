// Universal Browser API Shim (Chrome 121+ & Firefox 128+ MV3)
// Resolves browser namespace cleanly on Firefox, Chrome, Edge, and Brave.
(function() {
  const isFirefox = typeof globalThis.browser !== 'undefined' && Boolean(globalThis.browser.runtime);
  const rawAPI = isFirefox ? globalThis.browser : globalThis.chrome;

  if (!rawAPI) {
    console.error('[AI Exporter Shim] Neither chrome nor browser API namespace found.');
    return;
  }

  // Unified browserAPI reference
  globalThis.browserAPI = rawAPI;
})();
