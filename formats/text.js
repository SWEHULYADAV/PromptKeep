// Plain Text Format Generator (100% Vanilla JS)
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};

  root.AI_FORMATS['text'] = {
    id: 'text',
    name: 'Plain Text',
    extension: '.txt',
    mimeType: 'text/plain;charset=utf-8',

    generate: function(conversation, options) {
      const opts = {
        includeThinking: options?.includeThinking !== false,
        includeSources: options?.includeSources !== false
      };
      const lines = [];

      lines.push('================================================================================');
      lines.push(`CONVERSATION: ${conversation.title || 'Untitled'}`);
      lines.push(`PLATFORM:     ${conversation.platform || 'AI'}`);
      lines.push(`EXPORTED:     ${new Date(conversation.exportedAt || Date.now()).toLocaleString()}`);
      if (conversation.temporary) {
        lines.push(`TEMPORARY:    YES (${conversation.temporaryMode || 'Temporary Chat'} - not in platform history; this file may be the only copy)`);
      }
      if (conversation.url) {
        lines.push(`URL:          ${conversation.url}`);
      }
      lines.push('================================================================================');
      lines.push('');

      (conversation.messages || []).forEach((msg) => {
        const isUser = msg.role === 'user';
        const label = isUser
          ? '[USER]'
          : (msg.model
              ? `[${msg.model.toUpperCase()}]`
              : (msg.roleLabel
                  ? `[${msg.roleLabel.replace(/^[^\w]+/, '').toUpperCase() || (conversation.platform || 'AI').toUpperCase()}]`
                  : `[${(conversation.platform || 'AI').toUpperCase()}]`));

        lines.push(`${label}`);
        lines.push('--------------------------------------------------------------------------------');

        if (opts.includeThinking && msg.thinking) {
          lines.push('[THINKING / REASONING]:');
          lines.push(msg.thinking);
          lines.push('');
        }

        if (msg.content) {
          lines.push(msg.content);
          lines.push('');
        }

        if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
          const extra = msg.attachments
            .map(a => a && a.text)
            .filter(t => t && !(msg.content || '').includes(t));
          if (extra.length > 0) {
            lines.push(extra.join('\n'));
            lines.push('');
          }
        }

        if (opts.includeSources && msg.sources && msg.sources.length > 0) {
          lines.push('[SOURCES]:');
          msg.sources.forEach(s => {
            lines.push(`* ${s.title || s.url} -> ${s.url}`);
          });
          lines.push('');
        }

        lines.push('');
      });

      return lines.join('\n');
    }
  };
})();
