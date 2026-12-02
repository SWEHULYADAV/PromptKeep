// Mistral Le Chat Extractor (100% Vanilla JS)
window.AI_PLATFORMS['mistral'] = {
  id: 'mistral',
  name: 'Mistral Le Chat',

  matches: function(url) {
    return url.includes('chat.mistral.ai');
  },

  detectTemporary: function() {
    let isIncognitoUrl = false;
    try {
      const u = new URL(window.location.href);
      isIncognitoUrl = u.pathname.includes('/incognito') || u.searchParams.get('incognito') === 'true';
    } catch (e) {}
    const badge = document.querySelector('[data-testid*="incognito" i], [aria-label*="Incognito" i][aria-pressed="true"]');
    const temp = isIncognitoUrl || Boolean(badge);
    return { temp: temp, mode: temp ? 'Incognito Chat' : 'Standard Chat', reason: temp ? 'incognito active' : 'mistral standard chat' };
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Mistral');

    // Expand all collapsed thoughts across the entire conversation page
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      '[data-message-author-role], [data-role], [class*="message-wrapper"], [class*="chat-turn"], [class*="chat-message"], [class*="bubble"]'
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
      platform: 'Mistral Le Chat',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
