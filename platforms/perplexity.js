// Perplexity Extractor (100% Vanilla JS)
window.AI_PLATFORMS['perplexity'] = {
  id: 'perplexity',
  name: 'Perplexity',

  matches: function(url) {
    return url.includes('perplexity.ai');
  },

  detectTemporary: function() {
    let isIncognitoUrl = false;
    try {
      const u = new URL(window.location.href);
      isIncognitoUrl = u.searchParams.get('incognito') === 'true';
    } catch (e) {}
    const isIncognito = isIncognitoUrl || Boolean(document.querySelector(
      '[data-testid="incognito-badge"], [aria-label="Incognito mode"][aria-checked="true"], [aria-label*="incognito" i][aria-pressed="true"]'
    ));
    return {
      temp: isIncognito,
      mode: 'Incognito',
      reason: isIncognito ? 'incognito badge' : 'normal chat'
    };
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Perplexity');

    // Expand reasoning / steps if requested
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];

    // Query both queries and answers in true document order
    const rawTurns = document.querySelectorAll(
      '[data-testid*="user-query"], [data-testid*="answer"], [class*="query-text"], [class*="answer-text"], [class*="prose"], [class*="chat-message"], [data-role]'
    );
    const turns = window.AI_UTILS.cleanTurns(rawTurns);

    turns.forEach((turn) => {
      const cls = window.AI_UTILS.getClass(turn);
      const testId = (turn.getAttribute ? (turn.getAttribute('data-testid') || '') : '').toLowerCase();
      const detectedRole = window.AI_UTILS.detectRole(turn);
      const isUser = detectedRole === 'user' || cls.includes('query') || testId.includes('user-query');
      const isAssistant = !isUser;

      let thinking = null;
      if (isAssistant && opts.includeThinking) {
        thinking = window.AI_UTILS.extractThinking(turn) ||
          (turn.parentElement ? window.AI_UTILS.extractThinking(turn.parentElement) : null);
      }

      const sources = isAssistant ? window.AI_UTILS.extractSources(turn) : [];
      const codeBlocks = window.AI_UTILS.extractCodeBlocks(turn);
      let content = window.AI_UTILS.htmlToMarkdown(turn, isAssistant);
      if (isUser) {
        const attachments = window.AI_UTILS.detectAttachments(turn);
        if (attachments.length > 0) {
          const attachText = attachments.map(a => a.text).join('\n\n');
          content = attachText + (content ? '\n\n' + content : '');
        }
      }
      if (content && sources.length > 0) {
        content = window.AI_UTILS.syncCitations(content, sources);
      }

      if (content || thinking) {
        messages.push({
          id: 'msg-' + (messages.length + 1),
          role: isUser ? 'user' : 'assistant',
          content: content,
          thinking: thinking,
          codeBlocks: codeBlocks,
          sources: sources.length > 0 ? sources : null
        });
      }
    });

    window.AI_UTILS.ensureChronologicalOrder(messages);

    return {
      title: title,
      platform: 'Perplexity',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
