// Markdown Format Generator (100% Vanilla JS)
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};

  root.AI_FORMATS['markdown'] = {
    id: 'markdown',
    name: 'Markdown',
    extension: '.md',
    mimeType: 'text/markdown;charset=utf-8',

    generate: function(conversation, options) {
      const opts = {
        includeThinking: options?.includeThinking !== false,
        includeSources: options?.includeSources !== false
      };
      const lines = [];

      // Header metadata
      lines.push(`# ${conversation.title || 'AI Chat Export'}`);
      lines.push('');
      lines.push(`> **Platform:** ${conversation.platform || 'AI'}  `);
      lines.push(`> **Exported:** ${new Date(conversation.exportedAt || Date.now()).toLocaleString()}  `);
      if (conversation.url) {
        lines.push(`> **URL:** [${conversation.url}](${conversation.url})  `);
      }
      if (conversation.temporary) {
        lines.push(`> **Mode:** ${conversation.temporaryMode || 'Temporary Chat'} (Not saved in platform history)  `);
      }
      lines.push('');
      lines.push('---');
      lines.push('');

      // Messages
      (conversation.messages || []).forEach(msg => {
        const isUser = msg.role === 'user';
        const roleLabel = isUser ? '👤 User' : (msg.roleLabel || (msg.model ? `🤖 ${msg.model}` : `🤖 ${conversation.platform || 'AI'}`));
        lines.push(`### ${roleLabel}`);
        lines.push('');

        // Optional Thinking / Reasoning Process
        if (opts.includeThinking && msg.thinking) {
          lines.push('<details open>');
          lines.push('<summary>💭 Thinking / Reasoning Process</summary>');
          lines.push('');
          lines.push('> ' + String(msg.thinking).replace(/\r\n/g, '\n').replace(/\n/g, '\n> '));
          lines.push('');
          lines.push('</details>');
          lines.push('');
        }

        // Content
        if (msg.content) {
          lines.push(msg.content);
          lines.push('');
        }

        // Attachments if stored separately and not already in content
        if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
          const extra = msg.attachments
            .map(a => a && a.text)
            .filter(t => t && !(msg.content || '').includes(t));
          if (extra.length > 0) {
            lines.push(extra.join('\n\n'));
            lines.push('');
          }
        }

        // Optional Web Sources / Citations
        if (opts.includeSources && msg.sources && msg.sources.length > 0) {
          lines.push('**Sources & References:**');
          msg.sources.forEach(s => {
            lines.push(`- [${s.title || s.url}](${s.url})`);
          });
          lines.push('');
        }

        lines.push('---');
        lines.push('');
      });

      // Temporary chat disclaimer footer
      if (conversation.temporary) {
        lines.push('');
        lines.push(`> *Exported from a temporary chat on ${conversation.platform || 'this platform'}. This chat was not in the platform's history; this file may be the only copy.*`);
        lines.push('');
      }

      return lines.join('\n');
    }
  };
})();
