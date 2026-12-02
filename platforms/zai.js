// Z.ai Extractor (100% Vanilla JS)
window.AI_PLATFORMS['zai'] = {
  id: 'zai',
  name: 'Z.ai',

  matches: function (url) {
    return url.includes('chat.z.ai');
  },

  detectTemporary: function () {
    return { temp: false, mode: 'Z.ai Chat', reason: 'standard chat' };
  },

  extract: async function (options) {
    const opts = options || { includeThinking: true, includeSources: true };

    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      '[class*="chat-message"], [class*="message-item"], [data-role], [class*="bubble"]'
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
      ? window.AI_UTILS.cleanTitle(firstUserMsg.content.split('\n')[0], 'Z.ai')
      : window.AI_UTILS.cleanTitle(document.title, 'Z.ai');

    return {
      title: title,
      platform: 'Z.ai',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
