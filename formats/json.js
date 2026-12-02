// JSON Format Generator (100% Vanilla JS)
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};

  root.AI_FORMATS['json'] = {
    id: 'json',
    name: 'JSON',
    extension: '.json',
    mimeType: 'application/json;charset=utf-8',

    generate: function(conversation, options) {
      const opts = {
        includeThinking: options?.includeThinking !== false,
        includeSources: options?.includeSources !== false
      };

      const messages = (conversation.messages || []).map(msg => {
        const copy = { ...msg };
        if (!opts.includeThinking) {
          delete copy.thinking;
        }
        if (!opts.includeSources) {
          delete copy.sources;
        }
        return copy;
      });

      const payload = {
        schemaVersion: 1,
        exporter: (root.BRAND && root.BRAND.NAME) || 'AI Chat Exporter',
        title: conversation.title,
        platform: conversation.platform,
        url: conversation.url,
        exportedAt: conversation.exportedAt,
        temporary: Boolean(conversation.temporary),
        temporaryMode: conversation.temporaryMode || undefined,
        capturedFrom: conversation.capturedFrom || 'dom',
        messageCount: messages.length,
        messages: messages
      };

      return JSON.stringify(payload, null, 2);
    }
  };
})();
