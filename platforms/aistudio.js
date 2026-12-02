// Google AI Studio Extractor (100% Vanilla JS)
window.AI_PLATFORMS['aistudio'] = {
  id: 'aistudio',
  name: 'Google AI Studio',

  matches: function(url) {
    return url.includes('aistudio.google.com');
  },

  detectTemporary: function() {
    return { temp: false, mode: 'Google AI Studio', reason: 'standard prompt session' };
  },

  resolveTitle: function(firstPrompt) {
    const rawTitle = (document.title || '').trim();
    const isGeneric = !rawTitle || /google ai studio|ai studio/i.test(rawTitle);

    if (!isGeneric) {
      return window.AI_UTILS.cleanTitle(rawTitle, 'AI Studio');
    }

    // Check prompt name input or heading
    const titleInput = document.querySelector('input[aria-label*="title" i], [class*="prompt-title"]');
    if (titleInput && titleInput.value && titleInput.value.trim().length > 1) {
      return window.AI_UTILS.cleanTitle(titleInput.value.trim(), 'AI Studio');
    }

    if (firstPrompt && firstPrompt.length > 1) {
      return window.AI_UTILS.cleanTitle(firstPrompt.split('\n')[0], 'AI Studio');
    }

    return 'AI Studio Prompt';
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };

    // Expand all collapsed thoughts across the entire conversation page
    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll(
      'ms-chat-turn, ms-prompt-chunk, [class*="chat-turn"], [class*="prompt-turn"], [class*="turn-container"], [class*="chat-message"], [data-role]'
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
    const title = this.resolveTitle(firstUserMsg ? firstUserMsg.content : '');

    return {
      title: title,
      platform: 'Google AI Studio',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
