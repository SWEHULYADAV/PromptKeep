// Arena.ai (LMSYS Chatbot Arena) Extractor (100% Vanilla JS)
// Robustly handles all Arena modes:
// 1. Arena (Battle / Blind Mode): Assistant A vs Assistant B
// 2. Post-Vote / Revealed Comparison: Named models (e.g. ChatGPT vs Claude, DeepSeek vs Claude)
// 3. Multi-turn Follow-ups: Round 1 -> Round 2 -> Round N
// 4. Direct Chat: Single model 1-on-1 chat
window.AI_PLATFORMS['arena'] = {
  id: 'arena',
  name: 'Arena.ai',

  matches: function(url) {
    return url.includes('arena.ai') || url.includes('lmarena.ai') || url.includes('chat.lmsys.org');
  },

  detectTemporary: function() {
    return { temp: false, mode: 'Arena Conversation', reason: 'arena chat' };
  },

  resolveTitle: function(firstPrompt) {
    const rawTitle = (document.title || '').trim();
    const isGeneric = !rawTitle ||
      /arena|leaderboard|official ai ranking/i.test(rawTitle);

    if (!isGeneric) {
      return window.AI_UTILS.cleanTitle(rawTitle, 'Arena');
    }

    // 1. Check active chat in left sidebar
    const activeSidebar = document.querySelector(
      'nav a[aria-current="page"], [class*="active-chat"], [class*="selected"], nav [class*="active"], [class*="sidebar"] a[class*="active"]'
    );
    if (activeSidebar) {
      const txt = (activeSidebar.innerText || activeSidebar.textContent || '').trim().split('\n')[0];
      if (txt && txt.length > 2) {
        return window.AI_UTILS.cleanTitle(txt, 'Arena');
      }
    }

    // 2. Use first user prompt if provided
    if (firstPrompt && firstPrompt.length > 2) {
      return window.AI_UTILS.cleanTitle(firstPrompt.split('\n')[0], 'Arena');
    }

    return 'Arena Conversation';
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };

    if (opts.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    // Helper: Filter out UI controls, badges, and carousel junk
    const isJunkText = (txt) => {
      if (!txt || txt.length < 2) return true;
      const clean = txt.trim();
      // Carousel and pagination controls
      if (/^(?:previous|next)\s*(?:slide|page|item)?$/i.test(clean)) return true;
      if (/^slide\s*\d+(?:\s*of\s*\d+)?$/i.test(clean)) return true;
      // Screen reader announcements
      if (/^message\s+from\s+/i.test(clean)) return true;
      // Company & provider badges
      if (/^(?:anthropic|openai|google|meta|deepseek|mistral|xai|cohere|qwen|alibaba)$/i.test(clean)) return true;
      // Model names & model slugs (which belong in headers, not user prompts)
      if (/^(?:chatgpt|claude|gemini|llama|deepseek|mistral|qwen|muse ember|gpt-[\w.-]+)$/i.test(clean)) return true;
      if (/^(?:claude|chatgpt|gpt|gemini|llama|deepseek|mistral|qwen)-[\w.-]+$/i.test(clean)) return true;
      if (/^(?:assistant|model)\s+[ab]\b/i.test(clean) && clean.length < 30) return true;
      // Action & vote buttons
      if (/^(?:vote|better|tie|both|good|bad|regenerate|retry|clear|copy|share|ask followup)/i.test(clean)) return true;
      return false;
    };

    // Step A: Locate all atomic Assistant response prose elements
    // In Arena, every model response contains a dedicated .prose or .markdown container
    const rawProseList = Array.from(document.querySelectorAll(
      '.prose, [class*="prose"], .markdown, [class*="markdown"], .content, [class*="content"]'
    )).filter(el => {
      if (typeof el.closest === 'function' && el.closest('header, nav, aside, [class*="sidebar"]')) return false;
      const cls = window.AI_UTILS.getClass(el);
      if (cls.includes('user') || cls.includes('user-prompt')) return false;
      const txt = (el.innerText || el.textContent || '').trim();
      return txt.length > 5;
    });

    // Deduplicate: Keep highest-level prose containers (drop inner prose tags)
    const assistantCards = rawProseList.filter((p, i, arr) => {
      return !arr.some((other, j) => i !== j && other.contains(p));
    });

    // Step B: Locate all User prompts
    const candidateUserEls = Array.from(document.querySelectorAll(
      '[class*="user-prompt"], [class*="user-message"], [class*="prompt-row"], [class*="user_message"], [data-role="user"], [class*="accordion"]'
    )).filter(el => {
      if (typeof el.closest === 'function' && el.closest('header, nav, aside, [class*="sidebar"]')) return false;
      if (assistantCards.some(ac => ac.contains(el))) return false;
      const txt = (el.innerText || el.textContent || '').trim();
      return !isJunkText(txt);
    });

    // Fallback: If no candidate user elements found by classes, find prompt containers with chevron or above comparison
    if (candidateUserEls.length === 0) {
      const allDivs = Array.from(document.querySelectorAll('div, p, button')).filter(el => {
        if (el.children && el.children.length > 2) return false;
        if (typeof el.closest === 'function' && el.closest('header, nav, aside, [class*="sidebar"]')) return false;
        if (assistantCards.some(ac => ac.contains(el) || el.contains(ac))) return false;
        const txt = (el.innerText || el.textContent || '').trim();
        if (isJunkText(txt)) return false;
        const cls = window.AI_UTILS.getClass(el);
        return cls.includes('user') || cls.includes('prompt') || /[\s\r\n]+[vV▼⌄]$/.test(txt);
      });
      candidateUserEls.push(...allDivs);
    }

    // Deduplicate User Prompts: Ensure each prompt appears only once
    const userTurns = [];
    const seenUserTexts = new Set();
    for (const el of candidateUserEls) {
      let txt = (el.innerText || el.textContent || '').replace(/[\s\r\n]+[vV▼⌄]$/, '').trim();
      if (txt && !isJunkText(txt) && !seenUserTexts.has(txt)) {
        seenUserTexts.add(txt);
        userTurns.push(el);
      }
    }

    // Step C: Combine turns and sort visually (top-to-bottom reading order)
    const allTurns = [
      ...userTurns.map(el => ({ el, isUser: true })),
      ...assistantCards.map(el => ({ el, isUser: false }))
    ];

    allTurns.sort((a, b) => {
      try {
        const hasRectA = a.el.getBoundingClientRect && (a.el.getBoundingClientRect().top !== 0 || a.el.getBoundingClientRect().left !== 0);
        const hasRectB = b.el.getBoundingClientRect && (b.el.getBoundingClientRect().top !== 0 || b.el.getBoundingClientRect().left !== 0);
        if (hasRectA && hasRectB) {
          const topA = a.el.getBoundingClientRect().top;
          const topB = b.el.getBoundingClientRect().top;
          if (Math.abs(topA - topB) > 20) {
            return topA - topB; // Top-to-bottom reading order
          }
          const leftA = a.el.getBoundingClientRect().left;
          const leftB = b.el.getBoundingClientRect().left;
          return leftA - leftB; // Left-to-right (Model A before Model B)
        }
        if (a.el.compareDocumentPosition) {
          const pos = a.el.compareDocumentPosition(b.el);
          return (pos & 4) ? -1 : 1;
        }
      } catch (e) {}
      return 0;
    });

    // Step D: Build messages
    const messages = [];
    for (let idx = 0; idx < allTurns.length; idx++) {
      const item = allTurns[idx];
      const el = item.el;

      if (item.isUser) {
        let content = el._mockText || window.AI_UTILS.htmlToMarkdown(el, false);
        content = content.replace(/[\s\r\n]+[vV▼⌄]$/, '').trim();
        if (content && !isJunkText(content)) {
          messages.push({
            id: 'msg-' + (messages.length + 1),
            role: 'user',
            content: content
          });
        }
      } else {
        // Assistant message: Detect model label from card header or column position
        let modelLabel = this._detectCardModelLabel(el);
        if (!modelLabel) {
          try {
            const left = el.getBoundingClientRect ? el.getBoundingClientRect().left : 0;
            const mid = (typeof window !== 'undefined' ? window.innerWidth / 2 : 500);
            modelLabel = left < mid ? 'Assistant A' : 'Assistant B';
          } catch (e) {
            modelLabel = 'Assistant';
          }
        }

        let thinking = null;
        if (opts.includeThinking) {
          thinking = window.AI_UTILS.extractThinking(el);
          if (!thinking && el.parentElement && el.parentElement !== document.body) {
            const siblingCards = assistantCards.filter(ac => ac !== el && el.parentElement.contains(ac));
            if (siblingCards.length === 0) {
              thinking = window.AI_UTILS.extractThinking(el.parentElement);
            }
          }
        }

        const clone = el.cloneNode(true);
        // Remove header from clone if captured so model label doesn't repeat in body
        const innerH = clone.querySelector('h1, h2, h3, h4, h5, h6, [class*="header"], [class*="title"], [class*="model"], span');
        if (innerH) {
          const hTxt = (innerH.innerText || innerH.textContent || '').trim();
          if (/^(?:assistant|model)\s+[ab]/i.test(hTxt) || (modelLabel && hTxt.toLowerCase() === modelLabel.toLowerCase())) {
            innerH.remove();
          }
        }

        const content = window.AI_UTILS.htmlToMarkdown(clone, true);
        if (content || thinking) {
          // Guard against duplicate assistant responses
          const lastMsg = messages[messages.length - 1];
          if (!lastMsg || lastMsg.content !== content || lastMsg.model !== modelLabel) {
            messages.push({
              id: 'msg-' + (messages.length + 1),
              role: 'assistant',
              model: modelLabel,
              roleLabel: `🤖 ${modelLabel}`,
              content: content,
              thinking: thinking,
              codeBlocks: window.AI_UTILS.extractCodeBlocks(el),
              sources: window.AI_UTILS.extractSources(el)
            });
          }
        }
      }
    }

    // Step E: Ensure Chronological Order (Fix column-reverse DOM order)
    window.AI_UTILS.ensureChronologicalOrder(messages);

    const firstUserMsg = messages.find(m => m.role === 'user');
    const title = this.resolveTitle(firstUserMsg ? firstUserMsg.content : '');

    return {
      title: title,
      platform: 'Arena.ai',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  },

  // Helper to detect model label from card header (e.g. "Assistant A", "ChatGPT", "Claude", "gpt-6-luna-max")
  _detectCardModelLabel: function(prose) {
    if (!prose) return null;

    let curr = prose;
    for (let i = 0; i < 4 && curr && curr !== document.body; i++) {
      const p = curr.parentElement;
      if (!p) break;
      const headers = p.querySelectorAll('h1, h2, h3, h4, h5, h6, [class*="model-name"], [class*="model"], [class*="header"], [class*="title"], span');
      for (const h of headers) {
        if (!prose.contains(h)) {
          const txt = (h.innerText || h.textContent || '').trim().split('\n')[0].trim();
          if (/^(?:Assistant|Model)\s+[AB]\b/i.test(txt)) return txt;
          if (/^(?:chatgpt|claude|gemini|gpt-|llama|deepseek|mistral|qwen|muse ember)/i.test(txt)) return txt;
        }
      }
      curr = p;
    }

    return null;
  }
};