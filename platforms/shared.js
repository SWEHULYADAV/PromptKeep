// Shared helper utilities for AI Chat Extractors (100% Vanilla JS)
window.AI_PLATFORMS = window.AI_PLATFORMS || {};

window.AI_UTILS = {
  _td: null,

  // 1. Safe helper to extract lowercase class string (handles SVGs, elements, and nulls)
  getClass: function(el) {
    if (!el) return '';
    if (typeof el.className === 'string') return el.className.toLowerCase();
    if (el.className && typeof el.className.baseVal === 'string') return el.className.baseVal.toLowerCase();
    if (el.getAttribute) return (el.getAttribute('class') || '').toLowerCase();
    return '';
  },

  // 2. Universal Parent-Child & Duplicate Deduplication
  // Eliminates duplicate extraction where parent container (.conversation-turn)
  // and child message bubble (.user-query / .model-response) are both selected.
  cleanTurns: function(nodes) {
    if (!nodes || nodes.length === 0) return [];
    const raw = Array.from(nodes).filter(el => Boolean(el && el.nodeType === 1));

    // Exclude elements that are action bars, toolbars, buttons, or controls
    const arr = raw.filter(el => {
      const tag = (el.tagName || '').toLowerCase();
      if (tag === 'button' || tag === 'svg' || tag === 'nav' || tag === 'header' || tag === 'footer') {
        return false;
      }
      const cls = this.getClass(el);
      if (
        cls.includes('action-bar') ||
        cls.includes('toolbar') ||
        cls.includes('button-group') ||
        cls.includes('controls') ||
        cls.includes('feedback') ||
        cls.includes('actions')
      ) {
        return false;
      }
      return true;
    });

    // Rule: Filter out container wrappers and inner formatting tags so each turn is captured exactly once.
    const atomic = arr.filter((el, idx, all) => {
      const elHasRole = el.hasAttribute && (el.hasAttribute('data-message-author-role') || el.hasAttribute('data-role'));

      // If el does NOT have a role attribute, but is contained inside another element in 'all' that DOES have a role -> el is inner prose/tag
      if (!elHasRole) {
        const parentHasRole = all.some((other, oIdx) => {
          if (idx === oIdx) return false;
          if (!other.contains(el)) return false;
          return other.hasAttribute && (other.hasAttribute('data-message-author-role') || other.hasAttribute('data-role'));
        });
        if (parentHasRole) return false;
      }

      // If el contains another element in 'all':
      const isWrapper = all.some((other, oIdx) => {
        if (idx === oIdx) return false;
        if (!el.contains(other)) return false;

        // If el has role and other doesn't, el is the rightful turn container, not a wrapper to discard
        const otherHasRole = other.hasAttribute && (other.hasAttribute('data-message-author-role') || other.hasAttribute('data-role'));
        if (elHasRole && !otherHasRole) {
          return false;
        }

        return true;
      });

      return !isWrapper;
    });

    // Remove duplicates
    const unique = Array.from(new Set(atomic));

    // Ensure turns are ordered chronologically (top-to-bottom visual reading order)
    if (unique.length > 1) {
      try {
        const first = unique[0];
        const last = unique[unique.length - 1];
        if (first.getBoundingClientRect && last.getBoundingClientRect) {
          const topFirst = first.getBoundingClientRect().top;
          const topLast = last.getBoundingClientRect().top;
          if (typeof topFirst === 'number' && typeof topLast === 'number' && (topFirst !== 0 || topLast !== 0) && topFirst > topLast + 5) {
            // Container uses column-reverse: DOM order is reverse of visual reading order!
            unique.reverse();
          }
        }
      } catch (e) {}
    }

    return unique;
  },

  // 3. Multi-Signal Role Engine (Weighted User vs Assistant Detector)
  // Fixes flipped roles across modern Tailwind, React, and single-page apps
  detectRole: function(turn) {
    if (!turn) return 'assistant';

    // Signal A: Explicit semantic data attributes (Highest Confidence)
    let authorRole = (
      (turn.getAttribute && (turn.getAttribute('data-message-author-role') || turn.getAttribute('data-role') || turn.getAttribute('data-turn-role') || turn.getAttribute('data-content'))) || ''
    ).toLowerCase().trim();

    // Check inner element if turn is an outer wrapper (e.g. <article>)
    if (!authorRole && turn.querySelector) {
      const innerRoleEl = turn.querySelector('[data-message-author-role], [data-role], [data-turn-role], [data-content="user-message"], [data-content="ai-message"]');
      if (innerRoleEl) {
        authorRole = (
          innerRoleEl.getAttribute('data-message-author-role') ||
          innerRoleEl.getAttribute('data-role') ||
          innerRoleEl.getAttribute('data-turn-role') ||
          innerRoleEl.getAttribute('data-content') || ''
        ).toLowerCase().trim();
      }
    }

    if (authorRole === 'user' || authorRole === 'human' || authorRole === 'user-message') return 'user';
    if (authorRole === 'assistant' || authorRole === 'bot' || authorRole === 'model' || authorRole === 'ai-message') return 'assistant';

    // Signal B: Testid indicators
    let testId = (turn.getAttribute && (turn.getAttribute('data-testid') || '')).toLowerCase();
    if (!testId && turn.querySelector) {
      const innerTestId = turn.querySelector('[data-testid*="user"], [data-testid*="assistant"], [data-testid*="model"], [data-testid*="ai-message"]');
      if (innerTestId) {
        testId = (innerTestId.getAttribute('data-testid') || '').toLowerCase();
      }
    }
    if (testId.includes('user-message') || testId.includes('user-query') || testId.includes('human')) return 'user';
    if (testId.includes('assistant-message') || testId.includes('ai-message') || testId.includes('model-response') || testId.includes('bot')) return 'assistant';

    // Signal C: Tag name inspection
    const tag = (turn.tagName || '').toLowerCase();
    if (tag === 'user-query' || tag.includes('user')) return 'user';
    if (tag === 'model-response' || tag.includes('model') || tag.includes('assistant')) return 'assistant';

    // Signal D: CSS class names
    const cls = this.getClass(turn);
    if (cls.includes('user-query') || cls.includes('user-message') || cls.includes('font-user-message')) return 'user';
    if (cls.includes('model-response') || cls.includes('assistant-message') || cls.includes('ai-message') || cls.includes('font-claude-message') || cls.includes('font-claude-response')) return 'assistant';

    // Signal E: Layout alignment (Users are consistently right-aligned in modern chat UIs)
    let alignCheck = turn;
    for (let d = 0; d < 4 && alignCheck && alignCheck !== document.body; d++) {
      const cCls = this.getClass(alignCheck);
      if (
        cCls.includes('justify-end') ||
        cCls.includes('items-end') ||
        cCls.includes('self-end') ||
        cCls.includes('flex-row-reverse') ||
        cCls.includes('text-right')
      ) {
        return 'user';
      }
      try {
        const style = window.getComputedStyle(alignCheck);
        if (style.justifyContent === 'flex-end' || style.alignItems === 'flex-end' || style.alignSelf === 'flex-end') {
          return 'user';
        }
      } catch (e) {}
      alignCheck = alignCheck.parentElement;
    }

    // Signal F: Avatar / Header inspection inside turn
    const userMarker = turn.querySelector(
      '[data-testid*="user"], [aria-label="You"], [aria-label="User"], [aria-label^="You said" i], [aria-label^="User message" i], [class*="user-avatar"], [class*="UserAvatar"]'
    );
    if (userMarker) return 'user';

    const botMarker = turn.querySelector(
      '[data-testid*="assistant"], [data-testid*="bot"], [class*="model-avatar"], [class*="bot-avatar"], [class*="gpt-avatar"]'
    );
    if (botMarker) return 'assistant';

    // Default fallback based on presence of 'user' keyword in class
    return cls.includes('user') ? 'user' : 'assistant';
  },

  // 4. Pristine KaTeX & MathJax LaTeX Pre-Processor
  // Fixes broken math formulas by extracting the exact LaTeX from <annotation>
  processMathAndLatex: function(clone) {
    if (!clone) return;
    try {
      // Display / Block math ($$ ... $$)
      const displayMath = clone.querySelectorAll('.katex-display, [class*="math-display"], div[class*="math"]');
      displayMath.forEach(el => {
        const annotation = el.querySelector('annotation[encoding*="tex"]');
        if (annotation && annotation.textContent) {
          const tex = annotation.textContent.trim();
          el.replaceWith(document.createTextNode(`\n\n$$\n${tex}\n$$\n\n`));
        }
      });

      // Inline math ($ ... $)
      const inlineMath = clone.querySelectorAll('.katex:not(.katex-display), [class*="math-inline"], span[class*="math"]');
      inlineMath.forEach(el => {
        const annotation = el.querySelector('annotation[encoding*="tex"]');
        if (annotation && annotation.textContent) {
          const tex = annotation.textContent.trim();
          el.replaceWith(document.createTextNode(` $${tex}$ `));
        }
      });
    } catch (e) {}
  },

  // 5. Code Block Sanitizer
  // Removes "Copy code", language tag duplicates, and button junk inside <pre>
  sanitizeCodeBlocks: function(clone) {
    if (!clone) return;
    try {
      const pres = clone.querySelectorAll('pre');
      pres.forEach(pre => {
        // Remove copy buttons, sound icons, toolbars inside <pre>
        const junk = pre.querySelectorAll('button, svg, [class*="copy"], [class*="header"], [class*="toolbar"], [aria-label*="copy" i]');
        junk.forEach(j => j.remove());
      });
    } catch (e) {}
  },

  // 6. User Attachments & Uploaded Image Detector
  // Ensures prompts containing only screenshots or files are never dropped!
  detectAttachments: function(turn) {
    if (!turn) return [];
    const attachments = [];
    const seen = new Set();
    try {
      // User uploaded images
      const imgs = turn.querySelectorAll('img[src]');
      imgs.forEach(img => {
        const src = img.getAttribute('src') || '';
        const alt = img.getAttribute('alt') || 'Uploaded Image';
        const isSmallIcon = typeof img.width === 'number' && img.width > 0 && img.width <= 24;
        // Exclude system avatar icons, CoT logos & emojis
        if (
          src &&
          !src.includes('avatar') &&
          !src.includes('emoji') &&
          !src.includes('favicon') &&
          !src.includes('cot_logo') &&
          !isSmallIcon
        ) {
          const itemText = `![${alt}](${src})`;
          if (!seen.has(itemText)) {
            seen.add(itemText);
            attachments.push({ type: 'image', text: itemText });
          }
        }
      });

      // File attachment pills
      const files = turn.querySelectorAll('[class*="attachment"], [class*="file-name"], [data-testid*="file"]');
      files.forEach(f => {
        const fText = (f.innerText || f.textContent || '').trim();
        if (fText && fText.length > 2 && fText.length < 100) {
          const itemText = `📎 [Attachment: ${fText}]`;
          if (!seen.has(itemText)) {
            seen.add(itemText);
            attachments.push({ type: 'file', text: itemText });
          }
        }
      });
    } catch (e) {}
    return attachments;
  },

  // 7. Dynamic Title Resolver for Single Page Applications (SPAs)
  resolveConversationTitle: function(brandSuffix) {
    let title = (document.title || '').trim();

    // Check if title is generic
    const isGeneric = !title ||
      /^(chatgpt|claude|gemini|deepseek|perplexity|new chat|conversation|grok|copilot|mistral|kimi|doubao|qwen|qianwen|meta ai|meta|arena|lmarena|z\.ai|infinall|ai studio|notebooklm|yuanbao)/i.test(title);

    if (isGeneric) {
      // Priority 1: Selected active item in left sidebar
      const activeLink = document.querySelector(
        'nav a[aria-current="page"], nav [class*="selected"], [class*="active-chat"], [class*="chat-item-active"], [data-active="true"]'
      );
      if (activeLink) {
        const linkTxt = (activeLink.innerText || activeLink.textContent || '').trim().split('\n')[0];
        if (linkTxt && linkTxt.length > 2 && !/^(?:new chat|chat|history|conversation|meta ai|steps|sources)$/i.test(linkTxt)) {
          return this.cleanTitle(linkTxt, brandSuffix);
        }
      }

      // Priority 2: Text of the first user prompt in conversation (first 45 chars)
      const firstUserTurn = document.querySelector(
        '[data-message-author-role="user"], [data-role="user"], .user-query, [data-testid*="user-query"], [data-testid*="user-message"], .font-user-message, [class*="user-message"]'
      );
      if (firstUserTurn) {
        const promptTxt = (firstUserTurn.innerText || firstUserTurn.textContent || '').trim().split('\n')[0];
        if (promptTxt && promptTxt.length > 2 && !/^(?:steps|sources|done)/i.test(promptTxt)) {
          const snippet = promptTxt.slice(0, 45).trim();
          return this.cleanTitle(snippet, brandSuffix);
        }
      }
    }

    return this.cleanTitle(title, brandSuffix);
  },

  // 8. Estimate Turn Count without double-counting wrappers
  estimateTurnCount: function() {
    try {
      // Priority 1: Semantic custom elements (Gemini, Copilot, AI Studio, NotebookLM)
      const semanticTurns = document.querySelectorAll(
        'user-query, model-response, ms-chat-turn, ms-prompt-chunk, chat-message, cib-turn, .cib-message-main'
      );
      if (semanticTurns.length > 0) return semanticTurns.length;

      // Priority 2: Standard articles (modern ChatGPT, Claude web)
      const articles = document.querySelectorAll('article');
      if (articles.length > 0) return articles.length;

      // Priority 3: Explicit message role / turn indicators (ChatGPT, Claude, DeepSeek, Mistral, Copilot, Infinall)
      const roleEls = document.querySelectorAll(
        '[data-message-author-role="user"], [data-message-author-role="assistant"], [data-testid^="conversation-turn-"], [data-role="user"], [data-role="assistant"], [data-content="user-message"], [data-content="ai-message"]'
      );
      if (roleEls.length > 0) return roleEls.length;

      // Priority 4: Testid message indicators (Perplexity, Grok, Claude, ChatGPT)
      const testidMessages = document.querySelectorAll(
        '[data-testid="user-message"], [data-testid="assistant-message"], [data-testid="ai-message"], [data-testid*="user-query"], [data-testid*="answer"]'
      );
      if (testidMessages.length > 0) return testidMessages.length;

      // Priority 5: Arena.ai comparative cards or standard turns
      const isArena = typeof window !== 'undefined' && window.location && (window.location.hostname.includes('arena.ai') || window.location.hostname.includes('lmarena.ai'));
      if (isArena) {
        const arenaHeaders = document.querySelectorAll('h1, h2, h3, h4, h5, h6, [class*="header"], [class*="title"], span, div');
        let modelCount = 0;
        for (const el of arenaHeaders) {
          if (el.children && el.children.length > 2) continue;
          const txt = (el.innerText || el.textContent || '').trim();
          if (/^(?:Assistant|Model)\s+[AB]\b/i.test(txt) || /^(?:chatgpt|claude|gemini|gpt-4|llama|deepseek|mistral|qwen)/i.test(txt)) {
            modelCount++;
          }
        }
        if (modelCount > 0) {
          return modelCount + Math.max(1, Math.ceil(modelCount / 2));
        }
      }

      // Priority 6: Standard chat classes (DeepSeek, Kimi, Doubao, Copilot, Grok, Z.ai, Yuanbao, Meta AI)
      const chatTurns = document.querySelectorAll(
        '.ds-message, [class*="chat-turn"], [class*="message-bubble"], [class*="message-row"], [class*="chat-message"], [class*="message-wrapper"], [class*="msg-item"], [class*="bubble-container"], div[class*="segment-wrapper"], .font-user-message, .font-claude-message, .font-claude-response'
      );
      if (chatTurns.length > 0) {
        const cleaned = this.cleanTurns(chatTurns);
        if (cleaned.length > 0) return cleaned.length;
      }

      // Priority 7: Prose blocks fallback
      const proseBlocks = document.querySelectorAll('.prose, [class*="prose"], .markdown, [class*="markdown"]');
      if (proseBlocks.length > 0) return proseBlocks.length;
    } catch (e) {}

    return 0;
  },

  // 8b. Universal Chronological Order Enforcer (Fixes reverse DOM or column-reverse ordering across platforms)
  ensureChronologicalOrder: function(messages) {
    if (!messages || messages.length < 2) return messages;

    // Check 1: If first message is assistant and last is user -> inverted array
    const first = messages[0];
    const last = messages[messages.length - 1];
    if (first.role === 'assistant' && last.role === 'user') {
      messages.reverse();
    }

    // Check 2: If the first message is assistant but there is an initial user prompt misplaced
    const firstUserIdx = messages.findIndex(m => m.role === 'user');
    if (firstUserIdx > 0) {
      const uMsg = messages.splice(firstUserIdx, 1)[0];
      messages.unshift(uMsg);
    }

    return messages;
  },

  // 9. Base temporary chat detection
  detectTemporary: function(platform) {
    if (platform && typeof platform.detectTemporary === 'function') {
      try {
        const res = platform.detectTemporary();
        return {
          temp: res && res.temp === true,
          mode: res?.mode || 'Normal Chat',
          reason: res?.reason || 'platform detector'
        };
      } catch (e) {}
    }
    return { temp: false, mode: 'Normal Chat', reason: 'base default' };
  },

  // 10. Initialize offline Turndown Markdown converter
  getTurndown: function() {
    if (!this._td && typeof window.TurndownService !== 'undefined') {
      this._td = new window.TurndownService({
        headingStyle: 'atx',
        codeBlockStyle: 'fenced',
        fence: '```',
        emDelimiter: '*'
      });
      if (typeof window.turndownPluginGfm !== 'undefined' && window.turndownPluginGfm.gfm) {
        this._td.use(window.turndownPluginGfm.gfm);
      }

      // Dynamic backtick fence rule (FINDING-15 / H22)
      // Handles <pre> even when <code> is wrapped in a container div or preceded by whitespace
      this._td.addRule('fencedCodeBlockDynamic', {
        filter: function(node, options) {
          return (
            options.codeBlockStyle === 'fenced' &&
            node.nodeName === 'PRE'
          );
        },
        replacement: function(content, node, options) {
          const codeNode = (node.firstChild && node.firstChild.nodeName === 'CODE')
            ? node.firstChild
            : ((node.querySelector && node.querySelector('code')) || node);
          const className = (codeNode.getAttribute && codeNode.getAttribute('class')) ||
            (node.getAttribute && node.getAttribute('class')) || '';
          const language = (className.match(/language-(\S+)/) || [null, ''])[1];
          const rawCode = codeNode.textContent || '';

          const backtickMatches = rawCode.match(/`+/g) || [];
          let maxBackticks = 2;
          for (const m of backtickMatches) {
            if (m.length > maxBackticks) maxBackticks = m.length;
          }
          const fence = '`'.repeat(Math.max(3, maxBackticks + 1));
          return '\n\n' + fence + language + '\n' + rawCode.replace(/\n$/, '') + '\n' + fence + '\n\n';
        }
      });
    }
    return this._td;
  },

  // 11. Auto-expand all collapsed or folded thought accordions safely
  expandAllThoughts: async function(root) {
    const container = root || document;
    let clickedAny = false;

    try {
      // 1. Open all native <details> elements
      const details = container.querySelectorAll('details:not([open])');
      details.forEach(d => {
        d.open = true;
        clickedAny = true;
      });

      // 2. Select potential toggle buttons
      const selectors = [
        'summary',
        '.ds-thought-title',
        '[data-testid*="thought"]',
        '[data-testid="thinking-block"] button',
        '[class*="thought"] button',
        '[class*="thinking"] button',
        '[class*="think"] button',
        '[class*="reasoning"] button',
        'model-thoughts button',
        'ms-thought-chunk button',
        '.thought-container button',
        '[class*="StepList"] button'
      ];

      const buttons = container.querySelectorAll(selectors.join(', '));
      buttons.forEach(btn => {
        const txt = (btn.innerText || btn.textContent || '').toLowerCase().trim();
        const ariaLabel = (btn.getAttribute ? (btn.getAttribute('aria-label') || '') : '').toLowerCase();
        const ariaExpanded = btn.getAttribute ? btn.getAttribute('aria-expanded') : null;

        // CRITICAL SAFETY: Never click an already-open accordion! (Clicking collapses it)
        if (ariaExpanded === 'true') return;
        if (txt.includes('hide') || txt.includes('collapse') || txt.includes('收起') || ariaLabel.includes('hide') || ariaLabel.includes('collapse')) return;

        const combined = txt + ' ' + ariaLabel;
        const isThoughtTrigger =
          combined.includes('thought for') ||
          combined.includes('reasoned for') ||
          combined.includes('thinking for') ||
          combined.includes('thinking process') ||
          combined.includes('thought process') ||
          combined.includes('reasoning process') ||
          combined.includes('show thinking') ||
          combined.includes('show thought') ||
          combined.includes('view thinking') ||
          txt === 'thoughts' ||
          txt === 'thinking' ||
          txt === 'reasoning' ||
          txt.startsWith('thought') ||
          combined.includes('思考') ||
          combined.includes('深度思考') ||
          combined.includes('推理');

        if (isThoughtTrigger) {
          try {
            btn.click();
            clickedAny = true;
          } catch (e) {}
        }
      });

      if (clickedAny) {
        await this.sleep(350);
      }
    } catch (err) {}
  },

  // 12. Non-Destructive Thinking Harvester (Extracts without collapsing live UI)
  extractThinking: function(turn) {
    if (!turn) return null;

    const thoughtSelectors = [
      '.ds-thought-content',
      '.ds-think-content',
      '.ds-thought',
      '[data-testid*="thought"]',
      '[data-testid="thinking-block"]',
      'model-thoughts',
      'ms-thought-chunk',
      '.thought-container',
      '[class*="thought-container"]',
      '[class*="thinking-container"]',
      '[class*="think-content"]',
      '[class*="think-block"]',
      '[class*="StepList"]',
      '[class*="reasoning-steps"]',
      '[class*="thought_message"]',
      '[class*="reasoning-content"]',
      '[class*="reasoning"]',
      'details'
    ];

    let targets = [];
    for (const sel of thoughtSelectors) {
      const matches = Array.from(turn.querySelectorAll(sel));
      if (matches.length > 0) {
        // Keep top-level non-nested matches for this selector
        const topMatches = matches.filter((el, i) => !matches.some((other, j) => i !== j && other.contains(el)));
        targets = topMatches.map(el => {
          const inner = el.querySelector('.ds-thought-content, .ds-think-content, [class*="thought-content"], [class*="thinking-content"], [class*="think-content"], [class*="content"]');
          if (inner && (inner.textContent || '').trim().length > 5) {
            return inner;
          }
          return el;
        });
        break;
      }
    }

    if (targets.length === 0) {
      const allDivs = turn.querySelectorAll('div, section, details, ms-thought-chunk');
      for (const d of allDivs) {
        const cls = this.getClass(d);
        const tag = (d.tagName || '').toLowerCase();
        if (cls.includes('thought') || cls.includes('thinking') || cls.includes('reasoning') || tag.includes('thought')) {
          targets.push(d);
          break;
        }
      }
    }

    if (targets.length === 0) return null;

    const td = this.getTurndown();
    const parts = [];

    for (const target of targets) {
      // Clone element so live DOM is NEVER altered
      const clone = target.cloneNode(true);

      // Force visibility in clone
      if (clone.style) {
        clone.style.display = 'block';
        clone.style.visibility = 'visible';
      }
      clone.removeAttribute('hidden');
      const allNodes = clone.querySelectorAll('*');
      allNodes.forEach(node => {
        if (node.style) {
          node.style.display = 'block';
          node.style.visibility = 'visible';
        }
        node.removeAttribute('hidden');
      });

      // Remove toggle buttons, chevrons, SVGs, and thought header bars
      const headers = clone.querySelectorAll(
        'button, svg, summary, [class*="chevron"], [class*="thought-title"], [class*="thinking-title"], [class*="thought-header"], [class*="thinking-header"]'
      );
      headers.forEach(h => h.remove());

      let text = '';
      if (td && clone.innerHTML) {
        try {
          text = td.turndown(clone.innerHTML).trim();
        } catch (e) {}
      }
      if (!text) {
        text = (clone.textContent || '').trim();
      }

      text = text
        .replace(/^(thinking process|thought process|thought for \d+ seconds?|thinking for \d+ seconds?|reasoned for \d+ seconds?|reasoning process|thoughts?|已深度思考[^:\n]*|思考过程|深度思考|推理过程)\s*[:\n-]*/i, '')
        .trim();
      if (text && text.length > 5 && !parts.includes(text)) {
        parts.push(text);
      }
    }

    return parts.length > 0 ? parts.join('\n\n') : null;
  },

  // 13. Convert HTML element to clean Markdown with full KaTeX & Code sanitization
  htmlToMarkdown: function(el, excludeThinking = true) {
    if (!el) return '';
    const td = this.getTurndown();
    
    try {
      // Clone to avoid modifying live page DOM
      const clone = el.cloneNode(true);

      // Pre-Process 1: KaTeX / MathJax equations into clean LaTeX
      this.processMathAndLatex(clone);

      // Pre-Process 2: Code blocks cleanup (removes copy buttons inside <pre>)
      this.sanitizeCodeBlocks(clone);

      // Pre-Process 3: Remove interactive action buttons & audio icons
      const junk = clone.querySelectorAll(
        'button, svg, [aria-label*="Copy" i], [aria-label*="Listen" i], [aria-label*="Share" i], [aria-label*="Like" i], [aria-label*="Dislike" i], [aria-label*="Good response" i], [aria-label*="Bad response" i], [class*="action-button"], [class*="feedback"], [class*="copy-button"]'
      );
      junk.forEach(j => j.remove());

      // Pre-Process 3b: Remove timestamps and date metadata (Today, Yesterday, time tags)
      const timeEls = clone.querySelectorAll('time, [class*="timestamp"], [class*="time-stamp"], [class*="message-time"], [class*="date-header"]');
      timeEls.forEach(t => t.remove());

      // Pre-Process 4: Remove thought block from main body to avoid duplicate text
      if (excludeThinking) {
        const thoughts = clone.querySelectorAll(
          '.ds-thought, .ds-thought-content, .ds-think-content, [class*="thought"], [class*="thinking"], [class*="think-content"], [class*="think-block"], [class*="reasoning"], [class*="StepList"], [data-testid*="thought"], [data-testid="thinking-block"], .thought-container, model-thoughts, ms-thought-chunk, details'
        );
        thoughts.forEach(t => {
          if (t === clone) return;
          // Never remove an element that wraps or contains the main assistant markdown/prose answer!
          if (t.querySelector && t.querySelector('.markdown, .prose, .ds-markdown, [data-message-author-role="assistant"]')) {
            return;
          }
          t.remove();
        });
      }

      // Pre-Process 5: Strip all inline event handlers (on*), scripts, and jsaction to prevent CSP violations
      const allEls = clone.querySelectorAll('*');
      allEls.forEach(node => {
        if (node.nodeName === 'SCRIPT' || node.nodeName === 'STYLE' || node.nodeName === 'NOSCRIPT') {
          node.remove();
          return;
        }
        const attrs = Array.from(node.attributes || []);
        for (const attr of attrs) {
          const name = attr.name.toLowerCase();
          if (name.startsWith('on') || name === 'jsaction' || name === 'jscontroller' || name === 'jsdata') {
            node.removeAttribute(attr.name);
          }
        }
      });

      let markdown = '';
      if (td) {
        let rawHtml = clone.innerHTML || clone.innerText || '';
        rawHtml = rawHtml
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/\s+on[a-zA-Z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        markdown = td.turndown(rawHtml).trim();
      }

      // Safety fallback: if Turndown returned empty but clone has text, never drop text!
      if (!markdown && clone.textContent) {
        markdown = clone.textContent.trim();
      }

      return markdown;
    } catch (e) {
      return (el.innerText || el.textContent || '').trim();
    }
  },

  // 14. Clean window/document title
  cleanTitle: function(rawTitle, brandSuffix) {
    let t = rawTitle || 'Conversation';
    if (brandSuffix) {
      t = t.replace(new RegExp(`\\s*[-|–—:]\\s*${brandSuffix}.*`, 'i'), '');
    }
    t = t.replace(/[<>:"/\\|?*]/g, '').trim();
    return t || 'Conversation';
  },

  // 15. Extract code snippets
  extractCodeBlocks: function(container) {
    const blocks = [];
    if (!container) return blocks;
    const codes = container.querySelectorAll('pre code, pre');
    codes.forEach(c => {
      const cCls = this.getClass(c);
      const langMatch = cCls.match(/language-([A-Za-z0-9_-]+)/);
      const language = langMatch ? langMatch[1] : '';
      const code = (c.innerText || c.textContent || '').trim();
      if (code) {
        blocks.push({ language: language, code: code });
      }
    });
    return blocks;
  },

  // 16. Extract source citations
  extractSources: function(container) {
    const sources = [];
    if (!container) return sources;
    const links = container.querySelectorAll(
      'a[href*="http"], [class*="source"] a, [class*="citation"] a, [data-testid*="source"] a'
    );
    links.forEach(l => {
      const href = l.getAttribute('href');
      const text = (l.innerText || l.textContent || '').trim();
      if (href && /^https?:\/\//i.test(href) && !sources.some(s => s.url === href)) {
        sources.push({ title: text || href, url: href });
      }
    });
    return sources;
  },

  // 17. Synchronize inline citation markers [1], [2] with extracted sources list (FINDING-17 / H31)
  syncCitations: function(content, sources) {
    if (!content || !sources || sources.length === 0) return content;
    let synced = content;
    sources.forEach((src, idx) => {
      if (src.url) {
        const escapedUrl = src.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const linkRegex = new RegExp(`\\[([^\\]]+)\\]\\(${escapedUrl}\\)`, 'g');
        synced = synced.replace(linkRegex, `[${idx + 1}](${src.url})`);
      }
    });
    return synced;
  },

  // 18. Schema Validation Guard (FINDING-07 / H15)
  validate: function(payload, schema) {
    if (!payload || typeof payload !== 'object') return false;
    if (!schema || typeof schema !== 'object') return true;
    for (const key in schema) {
      const rule = schema[key];
      const val = payload[key];
      if (rule === 'required' && (val === undefined || val === null)) {
        return false;
      }
      if (typeof rule === 'string' && rule !== 'required') {
        if (typeof val !== rule) return false;
      }
    }
    return true;
  },

  // 19. Offline Image Inlining into Base64 (FINDING-18 / H32)
  convertImagesToBase64: async function(container) {
    if (!container) return;
    const imgs = container.querySelectorAll('img[src]');
    for (const img of imgs) {
      const src = img.getAttribute('src');
      if (src && (src.startsWith('http://') || src.startsWith('https://'))) {
        try {
          const resp = await fetch(src, { credentials: 'include' });
          if (resp.ok) {
            const blob = await resp.blob();
            const dataUrl = await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result);
              reader.readAsDataURL(blob);
            });
            if (dataUrl) {
              img.setAttribute('src', dataUrl);
            }
          }
        } catch (e) {
          // If cross-origin or auth restricts fetch, retain original src
        }
      }
    }
  },

  sleep: function(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
};
