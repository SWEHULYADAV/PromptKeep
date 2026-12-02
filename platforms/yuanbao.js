// Tencent Yuanbao Extractor (100% Vanilla JS)
window.AI_PLATFORMS['yuanbao'] = {
  id: 'yuanbao',
  name: 'Tencent Yuanbao',

  matches: function(url) {
    return url.includes('yuanbao.tencent.com');
  },

  detectTemporary: function() {
    return { temp: false, mode: 'Yuanbao Chat', reason: 'standard chat' };
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };

    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      '[class*="chat-message"], [class*="msg-item"], [data-role], [class*="bubble"]'
    );
    const turns = window.AI_UTILS.cleanTurns(rawTurns);

    turns.forEach((turn) => {
      const role = window.AI_UTILS.detectRole(turn);
      const isUser = role === 'user';
      const isAssistant = !isUser;

      let thinking = null;
      if (isAssistant && opts.includeThinking) {
        thinking = window.AI_UTILS.extractThinking(turn);
      }

      let content = window.AI_UTILS.htmlToMarkdown(turn, isAssistant);
      if (isUser) {
        const attachments = window.AI_UTILS.detectAttachments(turn);
        if (attachments.length > 0) {
          const attachText = attachments.map(a => a.text).join('\n\n');
          content = attachText + (content ? '\n\n' + content : '');
        }
      }
      const codeBlocks = window.AI_UTILS.extractCodeBlocks(turn);
      const sources = isAssistant ? window.AI_UTILS.extractSources(turn) : [];

      if (content || thinking) {
        messages.push({
          id: 'msg-' + (messages.length + 1),
          role: isUser ? 'user' : 'assistant',
          content: content,
          thinking: thinking,
          codeBlocks: codeBlocks,
          sources: sources
        });
      }
    });

    window.AI_UTILS.ensureChronologicalOrder(messages);

    const firstUserMsg = messages.find(m => m.role === 'user');
    const title = (firstUserMsg && firstUserMsg.content)
      ? window.AI_UTILS.cleanTitle(firstUserMsg.content.split('\n')[0], 'Yuanbao')
      : window.AI_UTILS.cleanTitle(document.title, 'Yuanbao');

    return {
      title: title,
      platform: 'Tencent Yuanbao',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
