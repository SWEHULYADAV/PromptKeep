// Alibaba Qwen & Qianwen Extractor (100% Vanilla JS)
window.AI_PLATFORMS['qwen'] = {
  id: 'qwen',
  name: 'Qwen',

  matches: function (url) {
    return url.includes('chat.qwen.ai') || url.includes('qianwen.com');
  },

  detectTemporary: function () {
    let isTempUrl = false;
    try {
      const u = new URL(window.location.href);
      isTempUrl = u.searchParams.get('temporary') === 'true' || u.searchParams.get('temporary-chat') === 'true';
    } catch (e) {}
    const badge = document.querySelector('[data-testid*="temporary" i], [class*="temporary-chat-banner"]');
    const temp = isTempUrl || Boolean(badge);
    return { temp: temp, mode: temp ? 'Temporary Chat' : 'Standard Chat', reason: temp ? 'temporary active' : 'qwen standard chat' };
  },

  extract: async function (options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Qwen');

    // Expand all collapsed thoughts across the entire conversation page
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      '[class*="chat-message"], [class*="message-item"], [data-role], div[class*="message-wrapper"]'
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
      platform: 'Qwen',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
