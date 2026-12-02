// Meta AI Extractor (100% Vanilla JS - Modern Meta AI with Llama 3 / CoT Reasoning)
window.AI_PLATFORMS['metaai'] = {
  id: 'metaai',
  name: 'Meta AI',

  matches: function(url) {
    return url.includes('meta.ai');
  },

  detectTemporary: function() {
    return { temp: false, mode: 'Meta AI Chat', reason: 'standard chat' };
  },

  resolveTitle: function(firstPrompt) {
    // 1. Check title heading in page header (e.g. "Quick hello" displayed at top)
    const headerTitleEl = document.querySelector(
      'header h1, header h2, [role="heading"], main h1, main h2, [class*="header"] [class*="title"], div[class*="header"]'
    );
    if (headerTitleEl) {
      const txt = (headerTitleEl.innerText || headerTitleEl.textContent || '').trim().split('\n')[0];
      if (txt && txt.length > 1 && !/^(?:meta ai|new chat|search|media|artifacts|scheduled|history|steps|sources)$/i.test(txt)) {
        return window.AI_UTILS.cleanTitle(txt, 'Meta AI');
      }
    }

    // 2. Check active item in left sidebar (under History)
    const activeSidebar = document.querySelector(
      '[class*="history"] a[class*="active"], nav a[class*="active"], [class*="selected"], [aria-current="page"]'
    );
    if (activeSidebar) {
      const txt = (activeSidebar.innerText || activeSidebar.textContent || '').trim().split('\n')[0];
      if (txt && txt.length > 1 && !/^(?:meta ai|new chat|steps|sources)$/i.test(txt)) {
        return window.AI_UTILS.cleanTitle(txt, 'Meta AI');
      }
    }

    // 3. Fallback to first user prompt (ensure not contaminated with Steps/Sources)
    if (firstPrompt && firstPrompt.length > 0 && !/^(?:steps|sources)/i.test(firstPrompt)) {
      return window.AI_UTILS.cleanTitle(firstPrompt.split('\n')[0], 'Meta AI');
    }

    const rawTitle = (document.title || '').trim();
    if (rawTitle && !/meta ai|your ai assistant|shopping and more/i.test(rawTitle)) {
      return window.AI_UTILS.cleanTitle(rawTitle, 'Meta AI');
    }

    return 'Quick hello';
  },

  // Helper to locate the right-hand Steps/Sources drawer panel
  _getDrawerPanel: function() {
    // 1. Check for explicit aside or complementary panel on the right side
    const asides = Array.from(document.querySelectorAll('aside, [role="dialog"], [role="complementary"], [class*="drawer" i], [class*="sidebar" i]')).filter(el => {
      if (el === document.body || el.tagName === 'MAIN') return false;
      const txt = (el.innerText || el.textContent || '').trim();
      return txt.includes('Steps') && (txt.includes('Sources') || txt.includes('Greeting') || txt.includes('Done'));
    });
    if (asides.length > 0) return asides[0];

    // 2. Find by "Steps" tab and walk up strictly within the right column
    const allTabs = Array.from(document.querySelectorAll('button, [role="tab"], div, span'));
    const stepsTab = allTabs.find(el => {
      if (el.children && el.children.length > 1) return false;
      return (el.innerText || el.textContent || '').trim().toLowerCase() === 'steps';
    });
    if (!stepsTab) return null;

    let drawer = stepsTab;
    let curr = stepsTab;
    while (curr && curr.parentElement && curr.parentElement !== document.body && curr.parentElement.tagName !== 'MAIN') {
      const p = curr.parentElement;
      try {
        if (p.getBoundingClientRect) {
          const rect = p.getBoundingClientRect();
          const winW = (typeof window !== 'undefined' ? window.innerWidth : 1000);
          // If parent is wider than 48% of the window or starts in the left half, STOP!
          if (rect.width > winW * 0.48 || rect.left < winW * 0.45) {
            break;
          }
        }
      } catch (e) {}

      if (p.querySelector('textarea, input, [contenteditable="true"]') || (p.innerText || '').includes('Ask Meta AI...')) {
        break;
      }

      drawer = p;
      curr = p;
    }

    return drawer;
  },

  // Helper to extract reasoning steps from the drawer
  _extractThinkingFromDrawer: function(drawerPanel) {
    const panel = drawerPanel || this._getDrawerPanel();
    if (!panel) return null;

    const clone = panel.cloneNode(true);

    // Remove close button, tabs header, svgs, and buttons
    const junk = clone.querySelectorAll('button, svg, [role="tab"], [aria-label*="close" i]');
    junk.forEach(j => j.remove());

    const rawLines = (clone.innerText || clone.textContent || '')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0 && !/^(?:steps|sources|no sources|sources were not used.*)$/i.test(l));

    if (rawLines.length === 0) return null;

    // Group into title & description pairs
    const formattedSteps = [];
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (/^done$/i.test(line)) {
        formattedSteps.push('**Done**');
        continue;
      }
      if (i + 1 < rawLines.length && line.length < 60 && rawLines[i + 1].length > 15 && !/^done$/i.test(rawLines[i + 1])) {
        formattedSteps.push(`**${line}**  \n${rawLines[i + 1]}`);
        i++;
      } else {
        formattedSteps.push(line);
      }
    }

    return formattedSteps.join('\n\n');
  },

  // Helper to find and click the "Show thinking" button if drawer is closed
  _expandThinkingDrawer: async function() {
    const clickables = Array.from(document.querySelectorAll('button, [role="button"], div, span'));
    const showThinkingBtn = clickables.find(el => {
      if (el.children && el.children.length > 2) return false;
      const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
      return (txt === 'show thinking' || txt.startsWith('show thinking')) && txt.length < 25;
    });

    if (showThinkingBtn) {
      const target = (typeof showThinkingBtn.closest === 'function')
        ? (showThinkingBtn.closest('button, [role="button"], div[tabindex="0"]') || showThinkingBtn)
        : showThinkingBtn;

      try { target.click(); } catch (e) {}
      try {
        const ev = { bubbles: true, cancelable: true, view: window };
        target.dispatchEvent(new MouseEvent('mousedown', ev));
        target.dispatchEvent(new MouseEvent('mouseup', ev));
        target.dispatchEvent(new MouseEvent('click', ev));
      } catch (e) {}

      await window.AI_UTILS.sleep(400);
    }
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };

    // 1. Auto-open thinking drawer if thinking is requested and not already open
    let drawerPanel = this._getDrawerPanel();
    if (opts.includeThinking && !drawerPanel) {
      await this._expandThinkingDrawer();
      drawerPanel = this._getDrawerPanel();
    }

    const thinkingFromDrawer = (opts.includeThinking && drawerPanel)
      ? this._extractThinkingFromDrawer(drawerPanel)
      : null;

    // Guard helper: Is an element inside the drawer, navigation, or header?
    const isExcluded = (el) => {
      if (!el) return true;
      if (drawerPanel && drawerPanel !== document.body && drawerPanel.tagName !== 'MAIN') {
        try {
          if (drawerPanel.getBoundingClientRect) {
            const dRect = drawerPanel.getBoundingClientRect();
            const winW = (typeof window !== 'undefined' ? window.innerWidth : 1000);
            if (dRect.width < winW * 0.50 && drawerPanel.contains(el)) {
              return true;
            }
          } else if (drawerPanel.contains(el)) {
            return true;
          }
        } catch (e) {
          if (drawerPanel.contains(el)) return true;
        }
      }
      if (typeof el.closest === 'function') {
        if (el.closest('header, nav, aside, [class*="history" i], [class*="sidebar" i]')) {
          return true;
        }
      }
      return false;
    };

    // 2. Locate Assistant responses
    const assistantCards = [];
    const actionButtons = Array.from(document.querySelectorAll(
      '[aria-label*="Copy" i], [aria-label*="Good response" i], [aria-label*="Bad response" i], [aria-label*="Share" i]'
    )).filter(btn => !isExcluded(btn));

    const thinkingTriggers = Array.from(document.querySelectorAll('button, [role="button"], div, span')).filter(el => {
      if (isExcluded(el)) return false;
      if (el.children && el.children.length > 2) return false;
      const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
      return (txt === 'show thinking' || txt === 'hide thinking' || txt.startsWith('show thinking')) && txt.length < 25;
    });

    const seeds = actionButtons.length > 0 ? actionButtons : thinkingTriggers;

    for (const seed of seeds) {
      let card = seed;
      for (let i = 0; i < 4 && card && card.parentElement && card.parentElement !== document.body && card.parentElement.tagName !== 'MAIN'; i++) {
        const p = card.parentElement;
        const clone = card.cloneNode(true);
        clone.querySelectorAll('button, svg, [role="button"]').forEach(b => b.remove());
        const proseTxt = (clone.innerText || clone.textContent || '').trim();

        if (proseTxt.length > 5 && !/^(?:show thinking|hide thinking)/i.test(proseTxt)) {
          if (
            p.querySelector('textarea, input, [contenteditable="true"]') ||
            (p.innerText || '').includes('Ask Meta AI...') ||
            Array.from(p.children).some(child => child !== card && (
              (child.className || '').includes('user') ||
              (child.className || '').includes('justify-end') ||
              ((child.innerText || '').trim().length > 0 && !seeds.some(s => child.contains(s)))
            ))
          ) {
            break;
          }
        }
        card = p;
      }

      if (card && !assistantCards.some(c => c === card || c.contains(card))) {
        assistantCards.push(card);
      }
    }

    // Fallback: If no assistant cards found via seeds, find prose elements
    if (assistantCards.length === 0) {
      const candidateProse = Array.from(document.querySelectorAll('.prose, [class*="prose"], [class*="markdown"], [class*="message-content"]')).filter(el => {
        if (isExcluded(el)) return false;
        const txt = (el.innerText || el.textContent || '').trim();
        return txt.length > 5;
      });
      assistantCards.push(...candidateProse);
    }

    // 3. Locate User prompt turns in the central chat stream
    const candidateUserEls = Array.from(document.querySelectorAll('div, p, [role="article"]')).filter(el => {
      if (isExcluded(el)) return false;
      if (assistantCards.some(ac => ac.contains(el))) return false;
      if (el.children && el.children.length > 3) return false;

      const tag = (el.tagName || '').toLowerCase();
      if (tag === 'button' || tag === 'svg' || tag === 'textarea' || tag === 'input') return false;

      const txt = (el.innerText || el.textContent || '').trim();
      if (!txt || txt.length < 1 || txt.length > 100000) return false;

      // Filter out boilerplate text & drawer words
      if (
        txt.includes('Ask Meta AI...') ||
        /^(?:steps|sources|done|no sources|thinking|today|yesterday|just now|\d{1,2}:\d{2})/i.test(txt) ||
        txt === 'StepsSources' ||
        txt.includes('Sources were not used') ||
        txt.includes('Greeting the user') ||
        txt.includes('Opening with')
      ) {
        return false;
      }

      // Check alignment / user classes
      const cls = window.AI_UTILS.getClass(el);
      let isUserAligned = cls.includes('justify-end') || cls.includes('items-end') || cls.includes('self-end') || cls.includes('user');
      if (!isUserAligned) {
        try {
          if (el.getBoundingClientRect) {
            const rect = el.getBoundingClientRect();
            const winW = (typeof window !== 'undefined' ? window.innerWidth : 1000);
            if (rect.left > winW * 0.35 && rect.left < winW * 0.70) {
              isUserAligned = true;
            }
          }
        } catch (e) {}
      }

      return isUserAligned;
    });

    const userTurns = window.AI_UTILS.cleanTurns(candidateUserEls);

    // 4. Combine turns and sort them by visual reading order (top-to-bottom)
    const allTurns = [
      ...userTurns.map(el => ({ el, role: 'user' })),
      ...assistantCards.map(el => ({ el, role: 'assistant' }))
    ];

    allTurns.sort((a, b) => {
      try {
        if (a.el.getBoundingClientRect && b.el.getBoundingClientRect) {
          const topA = a.el.getBoundingClientRect().top;
          const topB = b.el.getBoundingClientRect().top;
          if (Math.abs(topA - topB) > 10) {
            return topA - topB;
          }
        }
      } catch (e) {}
      return 0;
    });

    // 5. Build messages
    const messages = [];
    for (let idx = 0; idx < allTurns.length; idx++) {
      const item = allTurns[idx];
      const turn = item.el;
      const isUser = item.role === 'user';

      if (isUser) {
        const userClone = turn.cloneNode(true);
        const timestamps = userClone.querySelectorAll('[class*="timestamp"], [class*="date"], time');
        timestamps.forEach(t => t.remove());

        let text = (userClone.innerText || userClone.textContent || '').trim();
        text = text
          .replace(/\n\s*(?:Today|Yesterday|Just now|\d{1,2}:\d{2}(?:\s*[ap]m)?)\s*$/i, '')
          .replace(/\s+(?:Today|Yesterday|Just now)\s*$/i, '')
          .trim();

        if (text && !text.includes('Ask Meta AI...') && !/^(?:steps|sources|done)/i.test(text)) {
          messages.push({
            id: 'msg-' + (messages.length + 1),
            role: 'user',
            content: text
          });
        }
      } else {
        const bodyClone = turn.cloneNode(true);

        // Remove "Show thinking" toggle button
        const thoughtBtns = bodyClone.querySelectorAll('button, [role="button"], div, span');
        thoughtBtns.forEach(btn => {
          if (btn.children && btn.children.length > 2) return;
          const bTxt = (btn.innerText || btn.textContent || '').trim().toLowerCase();
          if ((bTxt === 'show thinking' || bTxt === 'hide thinking' || bTxt.startsWith('show thinking')) && bTxt.length < 25) {
            btn.remove();
          }
        });

        // Remove CoT swirl/orbit images
        const cotImgs = bodyClone.querySelectorAll('img[src*="cot_logo"], [class*="cot_logo"]');
        cotImgs.forEach(img => img.remove());

        // Remove action buttons (Copy, Share, Like, Dislike)
        const actionBtns = bodyClone.querySelectorAll('[aria-label*="Copy" i], [aria-label*="Good response" i], [aria-label*="Bad response" i], button');
        actionBtns.forEach(a => {
          const aTxt = (a.innerText || a.textContent || '').trim().toLowerCase();
          if (/^(?:copy|share|like|dislike)/i.test(aTxt) || a.querySelector('svg')) {
            a.remove();
          }
        });

        // Strip timestamps
        const timestamps = bodyClone.querySelectorAll('[class*="timestamp"], [class*="date"], time');
        timestamps.forEach(t => t.remove());

        let content = window.AI_UTILS.htmlToMarkdown(bodyClone, true);
        content = content
          .replace(/\n\s*(?:Today|Yesterday|Just now)\s*$/i, '')
          .replace(/^(?:Today|Yesterday|Just now)\s*\n/i, '')
          .replace(/\n\s*Ask Meta AI\.\.\.\s*$/i, '')
          .trim();

        const inlineThinking = opts.includeThinking ? window.AI_UTILS.extractThinking(turn) : null;
        const turnThinking = inlineThinking || null;

        if (content || turnThinking) {
          messages.push({
            id: 'msg-' + (messages.length + 1),
            role: 'assistant',
            content: content,
            thinking: turnThinking,
            codeBlocks: window.AI_UTILS.extractCodeBlocks(turn),
            sources: window.AI_UTILS.extractSources(turn)
          });
        }
      }
    }

    // Attach right-hand Steps drawer thinking to the latest assistant message without inline thinking
    if (opts.includeThinking && thinkingFromDrawer) {
      const assistantMsgs = messages.filter(m => m.role === 'assistant');
      if (assistantMsgs.length > 0 && !assistantMsgs.some(m => m.thinking)) {
        assistantMsgs[assistantMsgs.length - 1].thinking = thinkingFromDrawer;
      }
    }

    window.AI_UTILS.ensureChronologicalOrder(messages);

    const firstUserMsg = messages.find(m => m.role === 'user');
    const title = this.resolveTitle(firstUserMsg ? firstUserMsg.content : '');

    return {
      title: title,
      platform: 'Meta AI',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  }
};