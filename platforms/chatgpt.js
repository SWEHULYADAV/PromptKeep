// ChatGPT Extractor (100% Vanilla JS - Modern ChatGPT Plus & Thinking Models)
window.AI_PLATFORMS['chatgpt'] = {
  id: 'chatgpt',
  name: 'ChatGPT',

  matches: function(url) {
    return url.includes('chatgpt.com') || url.includes('chat.openai.com');
  },

  detectTemporary: function() {
    try {
      const u = new URL(window.location.href);
      // 1. If URL has a conversation id and no temporary-chat param, it is definitely a saved normal chat!
      if (window.location.pathname.match(/\/(?:c|g\/[^\/]+\/c)\/([a-zA-Z0-9-]+)/) && u.searchParams.get('temporary-chat') !== 'true') {
        return { temp: false, reason: 'saved conversation' };
      }
      // 2. Explicit query parameter (ChatGPT standard state for temporary chat)
      if (u.searchParams.get('temporary-chat') === 'true') {
        return { temp: true, mode: 'Temporary Chat', reason: 'url param' };
      }
      // 3. Explicit temporary chat badge or active banner in the chat conversation container
      const badge = document.querySelector(
        '[data-testid="temporary-chat-badge"], [data-testid="temporary-chat-banner"], button[aria-pressed="true"][aria-label*="temporary" i]'
      );
      if (badge) {
        // Ensure badge is actually visible in the DOM, not hidden in an unmounted menu
        const isVisible = (typeof badge.getBoundingClientRect === 'function')
          ? (badge.getBoundingClientRect().width > 0 && badge.getBoundingClientRect().height > 0)
          : true;
        if (isVisible && !badge.hidden) {
          return { temp: true, mode: 'Temporary Chat', reason: 'badge' };
        }
      }
    } catch (e) {}
    return { temp: false, reason: 'normal chat' };
  },

  _fetchWithTimeout: async function(url, options, timeoutMs = 6000) {
    if (typeof AbortController === 'undefined') {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...(options || {}), signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  },

  extract: async function(options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const tempInfo = this.detectTemporary();
    let isTemp = tempInfo.temp === true;

    // R22: If definitely temp, skip API entirely!
    if (!isTemp) {
      // 1. First try API-first extraction if active conversation ID is in URL
      try {
        const match = window.location.pathname.match(/\/(?:c|g\/[^\/]+\/c)\/([a-zA-Z0-9-]+)/);
        if (match && match[1]) {
          const convId = match[1];
          const sessionRes = await this._fetchWithTimeout('/api/auth/session', { credentials: 'include' }, 5000);
          if (sessionRes.ok) {
            const session = await sessionRes.json();
            if (session && session.accessToken) {
              const convRes = await this._fetchWithTimeout(`/backend-api/conversation/${convId}`, {
                headers: { 'Authorization': `Bearer ${session.accessToken}` },
                credentials: 'include'
              }, 7000);
              if (convRes.status === 404) {
                // 404 from backend: chat does not exist in history -> temporary!
                isTemp = true;
              } else if (convRes.ok) {
                const data = await convRes.json();
                if (data && data.mapping) {
                  const apiResult = this._extractFromApi(data, opts);
                  if (apiResult && apiResult.messages && apiResult.messages.length > 0) {
                    return apiResult;
                  }
                }
              }
            }
          }
        }
      } catch (e) {
        // Seamlessly fall back to DOM extraction
      }
    }

    // 2. Modern ChatGPT Plus DOM extraction (with live toggle expansion)
    const domResult = await this._extractFromDom(opts);
    if (isTemp) {
      domResult.temporary = true;
      domResult.temporaryMode = tempInfo.mode || 'Temporary Chat';
      domResult.capturedFrom = 'dom';
      domResult.warnings = ['Temporary chat: exported from the open tab. Visible content only; this file may be the only copy.'];
    }
    return domResult;
  },

  // Robust DOM extraction for ChatGPT Plus (o1, o3, o3-mini, GPT-4o, etc.)
  _extractFromDom: async function(options) {
    const title = window.AI_UTILS.resolveConversationTitle('ChatGPT');
    let messages = [];

    // Auto-expand thought accordions if requested
    if (options && options.includeThinking) {
      await window.AI_UTILS.expandAllThoughts(document);
    }

    // Find all message turns in the DOM using robust multi-selector evaluation
    const candidateSelectors = [
      '[data-testid^="conversation-turn-"]',
      '[data-message-author-role]',
      'article[data-testid]',
      'article',
      '[class*="agent-turn"], [class*="user-turn"]',
      '[class*="conversation-turn"]'
    ];

    let turns = [];
    for (const sel of candidateSelectors) {
      const nodes = Array.from(document.querySelectorAll(sel));
      const cleaned = window.AI_UTILS.cleanTurns(nodes);
      if (cleaned.length > turns.length) {
        turns = cleaned;
      }
    }

    if (turns.length === 0) {
      const fallbackNodes = Array.from(document.querySelectorAll('[class*="chat-turn"], [class*="message"]'));
      turns = window.AI_UTILS.cleanTurns(fallbackNodes);
    }
    
    for (let idx = 0; idx < turns.length; idx++) {
      const turn = turns[idx];
      const role = window.AI_UTILS.detectRole(turn);
      const isUser = role === 'user';
      const isAssistant = !isUser;

      let thinking = null;
      let content = '';

      if (isAssistant) {
        // Step 1: Detect and extract thinking process if requested
        if (options && options.includeThinking) {
          thinking = window.AI_UTILS.extractThinking(turn);
          if (!thinking) {
            const thoughtTrigger = this._findThoughtTrigger(turn);
            if (thoughtTrigger) {
              const thoughtBox = await this._ensureThoughtExpanded(thoughtTrigger);
              if (thoughtBox) {
                thinking = this._extractThinkingFromBox(thoughtBox, thoughtTrigger);
              }
            }
          }
        }

        // Step 2: Extract assistant main answer
        // Prioritize [data-message-author-role="assistant"] so thinking .markdown blocks are never picked as the main answer
        const assistantBody = turn.querySelector('[data-message-author-role="assistant"]') || turn.querySelector('.markdown, .prose') || turn;
        content = window.AI_UTILS.htmlToMarkdown(assistantBody, true);
        if (!content && assistantBody !== turn) {
          content = window.AI_UTILS.htmlToMarkdown(turn, true);
        }
        if (!content) {
          content = (assistantBody.innerText || assistantBody.textContent || turn.innerText || turn.textContent || '').trim();
        }
      } else {
        // User turn: include any uploaded images or attachment pills!
        const attachments = window.AI_UTILS.detectAttachments(turn);
        const userBody = turn.querySelector('[data-message-author-role="user"], .whitespace-pre-wrap') || turn;
        const textContent = window.AI_UTILS.htmlToMarkdown(userBody, false);
        const attachText = attachments.map(a => a.text).join('\n\n');
        
        content = attachText
          ? (attachText + (textContent ? '\n\n' + textContent : ''))
          : textContent;
        if (!content && userBody !== turn) {
          const fallbackText = window.AI_UTILS.htmlToMarkdown(turn, false);
          content = attachText ? (attachText + '\n\n' + fallbackText) : fallbackText;
        }
      }

      const codeBlocks = window.AI_UTILS.extractCodeBlocks(turn);
      const sources = window.AI_UTILS.extractSources(turn);

      if (content || thinking) {
        messages.push({
          id: 'msg-' + (messages.length + 1),
          role: isUser ? 'user' : 'assistant',
          content: content.trim(),
          thinking: thinking,
          codeBlocks: codeBlocks,
          sources: sources
        });
      }
    }

    window.AI_UTILS.ensureChronologicalOrder(messages);

    return {
      title: title,
      platform: 'ChatGPT',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages
    };
  },

  // Helper: Find thought trigger button in ChatGPT Plus
  _findThoughtTrigger: function(turn) {
    if (!turn) return null;
    const clickables = turn.querySelectorAll('button, [role="button"], summary, div[class*="cursor-pointer"]');
    for (const el of clickables) {
      const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (
        txt.includes('thought for') ||
        txt.includes('reasoned for') ||
        txt.includes('thinking process') ||
        txt.includes('thought process') ||
        txt.includes('thinking...') ||
        txt.startsWith('thought') ||
        txt.startsWith('thinking') ||
        txt === 'thoughts' ||
        txt === 'reasoning'
      ) {
        return el;
      }
    }
    return turn.querySelector('[data-testid*="thought" i], [aria-label*="thought" i], [aria-label*="thinking" i], details');
  },

  // Helper: Auto-expand thought accordion if collapsed
  _ensureThoughtExpanded: async function(thoughtTrigger) {
    if (!thoughtTrigger) return null;

    if (thoughtTrigger.tagName && thoughtTrigger.tagName.toLowerCase() === 'details') {
      thoughtTrigger.open = true;
      return thoughtTrigger;
    }

    let box = this._getThoughtBox(thoughtTrigger);
    const btnText = (thoughtTrigger.innerText || thoughtTrigger.textContent || '').trim();
    const boxText = box ? (box.innerText || box.textContent || '').trim() : '';

    // If box only contains the button header, it is currently folded/collapsed
    if (!box || boxText.length <= btnText.length + 20) {
      try {
        thoughtTrigger.click();
        // Wait 400ms for React/Tailwind drawer to expand
        await window.AI_UTILS.sleep(400);
      } catch (e) {}

      box = this._getThoughtBox(thoughtTrigger);
    }

    return box;
  },

  // Helper: Find the container holding the thinking text
  _getThoughtBox: function(thoughtTrigger) {
    if (!thoughtTrigger) return null;

    let curr = thoughtTrigger.parentElement;
    for (let i = 0; i < 4 && curr && curr !== document.body; i++) {
      if (curr.getAttribute && curr.getAttribute('data-message-author-role')) break;
      const cCls = window.AI_UTILS.getClass(curr);
      const tag = (curr.tagName || '').toLowerCase();
      if (cCls.includes('conversation-turn') || tag === 'article') break;

      const txt = (curr.innerText || curr.textContent || '').trim();
      const btnTxt = (thoughtTrigger.innerText || thoughtTrigger.textContent || '').trim();
      if (txt.length > btnTxt.length + 20) {
        return curr;
      }
      curr = curr.parentElement;
    }

    const next = thoughtTrigger.nextElementSibling || (thoughtTrigger.parentElement && thoughtTrigger.parentElement.nextElementSibling);
    if (next && (next.innerText || next.textContent || '').trim().length > 15) {
      return next;
    }

    return thoughtTrigger.parentElement;
  },

  // Helper: Extract clean thinking text from the thought box
  _extractThinkingFromBox: function(thoughtBox, thoughtTrigger) {
    if (!thoughtBox) return null;

    const clone = thoughtBox.cloneNode(true);

    // Remove buttons, toggle triggers, and SVG icons
    const junk = clone.querySelectorAll('button, [role="button"], summary, svg, [class*="chevron"]');
    junk.forEach(j => {
      const jText = (j.textContent || '').trim().toLowerCase();
      if (j.tagName === 'BUTTON' || j.tagName === 'svg' || j.tagName === 'SUMMARY' || jText.includes('thought') || jText.includes('thinking') || jText.includes('reason')) {
        j.remove();
      }
    });

    // Remove any main markdown answer if it was caught in ancestor
    const mainAnswers = clone.querySelectorAll('.markdown.prose, [class*="agent-turn"] > .markdown');
    mainAnswers.forEach(m => m.remove());

    const td = window.AI_UTILS.getTurndown();
    let md = '';
    if (td && clone.innerHTML) {
      try {
        md = td.turndown(clone.innerHTML).trim();
      } catch (e) {}
    }

    let text = (md || clone.innerText || clone.textContent || '').trim();
    text = text.replace(/^(thought for \d+ seconds?|thinking process|thought process|reasoning process|thoughts?)\s*[:\n-]*/i, '').trim();

    return (text.length > 5) ? text : null;
  },

  // Helper: Parse ChatGPT raw conversation tree if API is available
  _extractFromApi: function(data, options) {
    const opts = options || { includeThinking: true, includeSources: true };
    const title = data.title || window.AI_UTILS.cleanTitle(document.title, 'ChatGPT');
    const mapping = data.mapping || {};
    let currentNode = data.current_node;

    const chain = [];
    while (currentNode && mapping[currentNode]) {
      const node = mapping[currentNode];
      chain.push(node);
      currentNode = node.parent;
    }
    chain.reverse();

    const extractApiSourcesAndCleanText = (rawText, metadata) => {
      let cleanText = rawText || '';
      const sources = [];
      const addSource = (sTitle, sUrl) => {
        if (sUrl && /^https?:\/\//i.test(sUrl) && !sources.some(s => s.url === sUrl)) {
          sources.push({ title: sTitle || sUrl, url: sUrl });
        }
      };

      if (metadata && Array.isArray(metadata.content_references)) {
        for (const ref of metadata.content_references) {
          const items = Array.isArray(ref.items) ? ref.items : [];
          for (const item of items) {
            addSource(item.title || item.attribution || item.url, item.url);
          }
          if (ref.matched_text && cleanText.includes(ref.matched_text)) {
            const firstItem = items[0];
            const replacement = (firstItem && firstItem.url)
              ? ` [${firstItem.title || firstItem.attribution || 'Source'}](${firstItem.url})`
              : '';
            cleanText = cleanText.split(ref.matched_text).join(replacement);
          }
        }
      }

      if (metadata && Array.isArray(metadata.citations)) {
        for (const cit of metadata.citations) {
          const meta = cit.metadata || cit;
          addSource(meta.title || meta.name || meta.url, meta.url);
        }
      }

      if (metadata && Array.isArray(metadata.search_result_groups)) {
        for (const grp of metadata.search_result_groups) {
          const entries = Array.isArray(grp.entries) ? grp.entries : [];
          for (const entry of entries) {
            addSource(entry.title || entry.url, entry.url);
          }
        }
      }

      // Strip any remaining ChatGPT Private Use Area citation/entity tokens (\ue200 ... \ue201)
      cleanText = cleanText.replace(/\ue200[\s\S]*?\ue201/g, '').trim();
      return { cleanText, sources };
    };

    const messages = [];
    let pendingThinking = null;

    chain.forEach(node => {
      const msg = node.message;
      if (!msg || !msg.author) return;

      const role = msg.author.role;
      if (role === 'system') return;

      const contentObj = msg.content || {};
      const contentType = contentObj.content_type || '';

      // 1. Reasoning / Thoughts nodes (o1, o3, o4-mini, GPT-5 Thinking)
      if (contentType === 'thoughts' || contentType === 'reasoning_recap') {
        if (opts.includeThinking) {
          let tText = '';
          if (Array.isArray(contentObj.thoughts)) {
            tText = contentObj.thoughts.map(t => {
              const summary = (t.summary || '').trim();
              const body = (t.content || '').trim();
              if (summary && body) return `**${summary}**\n${body}`;
              return body || summary;
            }).filter(Boolean).join('\n\n');
          } else if (Array.isArray(contentObj.parts)) {
            tText = contentObj.parts.map(p => (typeof p === 'string' ? p : (p.content || p.text || p.summary || ''))).filter(Boolean).join('\n');
          } else if (contentObj.content && contentType === 'reasoning_recap' && !pendingThinking) {
            tText = contentObj.content;
          }
          if (tText && tText.trim()) {
            const cleanT = tText.trim();
            pendingThinking = pendingThinking ? `${pendingThinking}\n\n${cleanT}` : cleanT;
          }
        }
        return;
      }

      if (opts.includeThinking && msg.metadata && msg.metadata.reasoning_recap && !pendingThinking) {
        pendingThinking = String(msg.metadata.reasoning_recap).trim();
      }

      // 2. Skip hidden internal tool routing messages unless code/output
      if (role === 'tool' && contentType !== 'execution_output') {
        return;
      }

      // 3. Extract text / code / multimodal attachments
      let text = '';
      if (contentType === 'code' || contentType === 'execution_output') {
        const rawCode = (contentObj.text || '').trim();
        const lang = contentObj.language || (contentType === 'execution_output' ? 'text' : '');
        if (rawCode) {
          text = '```' + lang + '\n' + rawCode + '\n```';
        }
      } else if (Array.isArray(contentObj.parts)) {
        const partChunks = [];
        for (const p of contentObj.parts) {
          if (typeof p === 'string') {
            if (p) partChunks.push(p);
          } else if (p && typeof p === 'object') {
            if (p.text) {
              partChunks.push(p.text);
            } else if (p.content) {
              partChunks.push(p.content);
            } else if (p.content_type === 'image_asset_pointer' || p.asset_pointer) {
              partChunks.push('[Attachment: Uploaded Image]');
            }
          }
        }
        text = partChunks.join('\n');
      } else if (typeof contentObj.text === 'string') {
        text = contentObj.text;
      }

      if (role === 'assistant') {
        const isToolCall = Boolean(msg.recipient && msg.recipient !== 'all');
        if (isToolCall && !text) {
          return;
        }

        const { cleanText, sources } = extractApiSourcesAndCleanText(text, msg.metadata);
        let thinking = null;
        if (opts.includeThinking && !isToolCall) {
          thinking = pendingThinking || (msg.metadata && msg.metadata.reasoning_recap) || null;
          pendingThinking = null;
        }

        if (cleanText || thinking) {
          messages.push({
            id: msg.id || ('msg-' + (messages.length + 1)),
            role: 'assistant',
            content: cleanText,
            thinking: thinking,
            sources: sources.length > 0 ? sources : undefined
          });
        }
      } else if (role === 'user') {
        const cleanUser = text.trim();
        if (cleanUser) {
          messages.push({
            id: msg.id || ('msg-' + (messages.length + 1)),
            role: 'user',
            content: cleanUser
          });
        }
      }
    });

    // If any pendingThinking wasn't consumed by a final assistant response, attach to the last assistant message
    if (opts.includeThinking && pendingThinking) {
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === 'assistant') {
          messages[i].thinking = messages[i].thinking
            ? `${messages[i].thinking}\n\n${pendingThinking}`
            : pendingThinking;
          break;
        }
      }
    }

    window.AI_UTILS.ensureChronologicalOrder(messages);

    return {
      title: title,
      platform: 'ChatGPT',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      capturedFrom: 'api',
      messages: messages
    };
  }
};
