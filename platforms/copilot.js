// Microsoft Copilot Extractor (100% Vanilla JS)
window.AI_PLATFORMS['copilot'] = {
  id: 'copilot',
  name: 'Microsoft Copilot',

  matches: function(url) {
    return url.includes('copilot.microsoft.com');
  },

  detectTemporary: function() {
    return { temp: false, reason: 'copilot standard chat' };
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Copilot');

    // Expand all collapsed thoughts across the entire conversation page
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      '[data-content="user-message"], [data-content="ai-message"], [data-testid*="message"], [data-role], [class*="message-item"], .cib-message-main, cib-turn, [class*="turn-container"], [class*="chat-message"], [class*="message-bubble"]'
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

      // Preserve attachments on user queries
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

    return {
      title: title,
      platform: 'Microsoft Copilot',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
