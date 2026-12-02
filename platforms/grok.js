// Grok Extractor (100% Vanilla JS)
window.AI_PLATFORMS['grok'] = {
  id: 'grok',
  name: 'Grok',

  matches: function (url) {
    return url.includes('grok.com') || url.includes('x.com/i/grok');
  },

  detectTemporary: function () {
    let isPrivateUrl = false;
    try {
      const u = new URL(window.location.href);
      isPrivateUrl = u.pathname.includes('/private') || u.searchParams.get('private') === 'true';
    } catch (e) {}
    const isPrivate = isPrivateUrl || Boolean(document.querySelector(
      '[data-testid="incognito-badge"], [data-testid="private-chat-badge"], button[aria-label="Incognito mode"][aria-checked="true"], [aria-label*="private" i][aria-pressed="true"]'
    ));
    return {
      temp: isPrivate,
      mode: 'Private Chat',
      reason: isPrivate ? 'incognito active' : 'normal chat'
    };
  },

  extract: async function (options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Grok');

    // Expand all collapsed thoughts across the entire conversation page (e.g. Grok 3 DeepSearch & Think)
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      '[data-testid*="message"], [class*="message-bubble"], [class*="chat-turn"], [class*="chat-message"], [class*="message-row"], [data-role], div[class*="response-message"]'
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
      platform: 'Grok',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
