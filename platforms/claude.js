// Claude Extractor (100% Vanilla JS)
window.AI_PLATFORMS['claude'] = {
  id: 'claude',
  name: 'Claude',

  matches: function (url) {
    return url.includes('claude.ai');
  },

  detectTemporary: function () {
    try {
      const path = (window.location && window.location.pathname) || '';
      if (path.includes('/incognito')) {
        return { temp: true, mode: 'Incognito Chat', reason: 'incognito url' };
      }
      const badge = document.querySelector('[data-testid="incognito-banner"], [data-testid="incognito-badge"], [aria-label*="Incognito chat" i][aria-pressed="true"]');
      if (badge) {
        return { temp: true, mode: 'Incognito Chat', reason: 'incognito badge' };
      }
    } catch (e) {}
    return {
      temp: false,
      mode: 'Standard Claude Chat',
      reason: 'claude standard conversation'
    };
  },

  extract: async function (options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Claude');

    // Expand all collapsed thoughts across the entire conversation page
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    let rawTurns = document.querySelectorAll(
      '[data-testid="user-message"], [data-testid="assistant-message"], .font-user-message, .font-claude-message, .font-claude-response, [class*="chat-message"], div[data-is-streaming], [class*="ChatMessage"]'
    );

    if (!rawTurns || rawTurns.length === 0) {
      rawTurns = document.querySelectorAll('[class*="font-user"], [class*="font-claude"], div.group');
    }

    const turns = window.AI_UTILS.cleanTurns(rawTurns);

    turns.forEach((el) => {
      const role = window.AI_UTILS.detectRole(el);
      const isUser = role === 'user';
      const isAssistant = !isUser;

      let thinking = null;
      if (isAssistant && opts.includeThinking) {
        thinking = window.AI_UTILS.extractThinking(el);
        // Claude often places Extended Thinking as a sibling block above .font-claude-message inside the turn wrapper
        if (!thinking && el.parentElement && el.parentElement !== document.body) {
          const parentTurnCount = el.parentElement.querySelectorAll
            ? el.parentElement.querySelectorAll('[data-testid="user-message"], .font-user-message').length
            : 0;
          if (parentTurnCount === 0) {
            thinking = window.AI_UTILS.extractThinking(el.parentElement);
          }
        }
      }

      let content = window.AI_UTILS.htmlToMarkdown(el, isAssistant);

      // Preserve attachments for user turns
      if (isUser) {
        const attachments = window.AI_UTILS.detectAttachments(el);
        if (attachments.length > 0) {
          const attachText = attachments.map(a => a.text).join('\n\n');
          content = attachText + (content ? '\n\n' + content : '');
        }
      }

      const codeBlocks = window.AI_UTILS.extractCodeBlocks(el);
      const sources = isAssistant ? window.AI_UTILS.extractSources(el) : [];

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
      platform: 'Claude',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
