// Google NotebookLM Extractor (100% Vanilla JS)
window.AI_PLATFORMS['notebooklm'] = {
  id: 'notebooklm',
  name: 'NotebookLM',

  matches: function(url) {
    return url.includes('notebooklm.google.com');
  },

  detectTemporary: function() {
    return { temp: false, mode: 'Saved in Notebook', reason: 'notebooklm persistent note' };
  },

  resolveTitle: function(firstPrompt) {
    const rawTitle = (document.title || '').trim();
    const isGeneric = !rawTitle || /notebooklm/i.test(rawTitle);

    if (!isGeneric) {
      return window.AI_UTILS.cleanTitle(rawTitle, 'NotebookLM');
    }

    const heading = document.querySelector('h1, [class*="notebook-title"], [aria-label*="notebook title" i]');
    if (heading && (heading.innerText || heading.textContent || '').trim().length > 1) {
      return window.AI_UTILS.cleanTitle((heading.innerText || heading.textContent || '').trim(), 'NotebookLM');
    }

    if (firstPrompt && firstPrompt.length > 1) {
      return window.AI_UTILS.cleanTitle(firstPrompt.split('\n')[0], 'NotebookLM');
    }

    return 'NotebookLM Notes';
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };

    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    const messages = [];
    const rawTurns = document.querySelectorAll('chat-message, [class*="chat-message"], [class*="message-card"], [data-role]');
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
      const sources = isAssistant ? window.AI_UTILS.extractSources(turn) : [];
      const codeBlocks = window.AI_UTILS.extractCodeBlocks(turn);

      if (content || thinking) {
        messages.push({
          id: 'msg-' + (messages.length + 1),
          role: isUser ? 'user' : 'assistant',
          content: content,
          thinking: thinking,
          sources: sources,
          codeBlocks: codeBlocks
        });
      }
    });

    window.AI_UTILS.ensureChronologicalOrder(messages);

    const firstUserMsg = messages.find(m => m.role === 'user');
    const title = this.resolveTitle(firstUserMsg ? firstUserMsg.content : '');

    return {
      title: title,
      platform: 'NotebookLM',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};
