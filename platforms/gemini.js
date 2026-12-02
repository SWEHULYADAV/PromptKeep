// Google Gemini Extractor (100% Vanilla JS)
window.AI_PLATFORMS['gemini'] = {
  id: 'gemini',
  name: 'Gemini',

  matches: function(url) {
    return url.includes('gemini.google.com');
  },

  detectTemporary: function() {
    let isTempUrl = false;
    try {
      const u = new URL(window.location.href);
      isTempUrl = u.searchParams.get('temporary-chat') === 'true' || u.pathname.includes('/temporary');
    } catch (e) {}
    const isPaused = Boolean(document.querySelector(
      '[aria-label*="Activity is off" i], [aria-label*="Activity paused" i], [data-test-id="temporary-chat-banner"], [aria-label*="Temporary chat" i][aria-pressed="true"]'
    ));
    const temp = isTempUrl || isPaused;
    return {
      temp: temp,
      mode: temp ? (isTempUrl ? 'Temporary Chat' : 'Activity Paused / Temporary') : 'Saved in Activity',
      reason: temp ? 'temporary or activity paused' : 'normal chat'
    };
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = window.AI_UTILS.resolveConversationTitle('Gemini');

    // Expand all collapsed thoughts across the entire conversation page
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      'user-query, model-response, .user-query, .model-response, [class*="conversation-turn"]'
    );

    // CRITICAL: Clean out parent wrappers so individual messages are not duplicated!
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
      platform: 'Gemini',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
