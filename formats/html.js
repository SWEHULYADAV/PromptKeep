// Standalone Styled HTML Viewer Generator (100% Vanilla JS)
// R0-2: Offline data: URL images only, never remote src, all attributes escaped
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function sanitizeHref(url) {
    if (!url) return '#';
    const clean = String(url).trim();
    if (/^https?:\/\//i.test(clean) || clean.startsWith('data:')) {
      return escapeAttr(clean);
    }
    return '#';
  }

  root.AI_FORMATS['html'] = {
    id: 'html',
    name: 'HTML Document',
    extension: '.html',
    mimeType: 'text/html;charset=utf-8',

    generate: function(conversation, options) {
      const opts = {
        includeThinking: options?.includeThinking !== false,
        includeSources: options?.includeSources !== false
      };
      const rawPlatform = conversation.platform || 'AI';
      const title = escapeHtml(conversation.title || 'AI Chat Export');
      const dateStr = escapeHtml(new Date(conversation.exportedAt || Date.now()).toLocaleString());
      const platformName = escapeHtml(rawPlatform);

      const tempBannerHtml = conversation.temporary
        ? `<div class="temp-banner">⚠️ <strong>${escapeHtml(conversation.temporaryMode || 'Temporary Chat')}:</strong> Exported from a temporary chat on ${platformName}. This chat was not in the platform's history; this file may be the only copy.</div>`
        : '';

      let messagesHtml = '';
      (conversation.messages || []).forEach(msg => {
        const isUser = msg.role === 'user';
        const roleClass = isUser ? 'user-msg' : 'assistant-msg';
        const roleLabel = isUser
          ? '👤 User'
          : escapeHtml(msg.roleLabel || (msg.model ? `🤖 ${msg.model}` : `🤖 ${rawPlatform}`));

        let thinkingHtml = '';
        if (opts.includeThinking && msg.thinking) {
          thinkingHtml = `
            <details class="thinking-box" open>
              <summary>💭 Thinking / Reasoning Process</summary>
              <div class="thinking-content">${escapeHtml(msg.thinking)}</div>
            </details>
          `;
        }

        let sourcesHtml = '';
        if (opts.includeSources && msg.sources && msg.sources.length > 0) {
          sourcesHtml = '<div class="sources-box"><strong>Sources:</strong><ul>';
          msg.sources.forEach(s => {
            const safeUrl = sanitizeHref(s.url);
            const safeTitle = escapeHtml(s.title || s.url);
            sourcesHtml += `<li><a href="${safeUrl}" target="_blank" rel="noopener">${safeTitle}</a></li>`;
          });
          sourcesHtml += '</ul></div>';
        }

        // Attachments (data: images or safe placeholder boxes, never remote src)
        let attachmentsHtml = '';
        if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
          attachmentsHtml = '<div class="attachments-box" style="margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px;">';
          msg.attachments.forEach(att => {
            if (att.type === 'image') {
              const match = (att.text || '').match(/!\[(.*?)\]\((.*?)\)/);
              if (match) {
                const alt = escapeAttr(match[1] || 'Attached Image');
                const src = match[2];
                if (src && src.startsWith('data:image/')) {
                  attachmentsHtml += `<img src="${escapeAttr(src)}" alt="${alt}" style="max-width: 320px; max-height: 240px; border-radius: 8px; border: 1px solid var(--border);" loading="lazy"/>`;
                } else {
                  attachmentsHtml += `<div class="img-placeholder" style="border: 1px dashed var(--border); padding: 8px 12px; border-radius: 8px; color: var(--text-muted); font-size: 11px; background: rgba(255,255,255,0.02);">⚠️ [Image: ${alt} could not be inlined offline]</div>`;
                }
              }
            } else {
              attachmentsHtml += `<span style="font-size: 12px; background: rgba(255,255,255,0.06); padding: 4px 8px; border-radius: 4px;">${escapeHtml(att.text)}</span>`;
            }
          });
          attachmentsHtml += '</div>';
        }

        // Extract and preserve code blocks (supports dynamic 3+ backtick fences)
        const tokens = [];
        const addToken = (html) => {
          const id = `@@HTML_TOKEN_${tokens.length}@@`;
          tokens.push(html);
          return id;
        };

        let bodyText = String(msg.content || '').replace(/\r\n/g, '\n');
        bodyText = bodyText.replace(/(`{3,})([a-z0-9_-]*)\n([\s\S]*?)\n\1(?=\n|$)/gi, (match, fence, lang, code) => {
          return addToken(`<pre style="background: #090B0E; padding: 12px; border-radius: 6px; overflow-x: auto; margin: 8px 0; border: 1px solid var(--border); font-family: Consolas, monospace; font-size: 13px;"><code>${escapeHtml(code)}</code></pre>`);
        });

        // Tokenize markdown images before escapeHtml so URLs & alt attributes are not double-escaped
        bodyText = bodyText.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (match, alt, src) => {
          const safeAlt = escapeAttr(alt || 'Image');
          if (src && src.startsWith('data:image/')) {
            return addToken(`<img src="${escapeAttr(src)}" alt="${safeAlt}" style="max-width: 100%; max-height: 480px; border-radius: 8px; margin: 8px 0; display: block;" loading="lazy"/>`);
          }
          return addToken(`<div class="img-placeholder" style="border: 1px dashed var(--border); padding: 10px 14px; border-radius: 8px; color: var(--text-muted); font-size: 12px; margin: 8px 0; background: rgba(255,255,255,0.02);">⚠️ [Image: ${safeAlt} could not be inlined offline - remote URLs are forbidden]</div>`);
        });

        // Tokenize markdown links before escapeHtml so query params (&) are not double-escaped
        bodyText = bodyText.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, text, href) => {
          return addToken(`<a href="${sanitizeHref(href)}" target="_blank" rel="noopener" style="color: #A78BFA; text-decoration: underline;">${escapeHtml(text)}</a>`);
        });

        // Escape HTML in remaining prose
        let cleanContent = escapeHtml(bodyText);

        // Convert paragraphs
        cleanContent = cleanContent
          .replace(/\n\n/g, '</p><p>')
          .replace(/\n/g, '<br/>');

        // Re-insert tokenized code blocks, images, and links
        for (let idx = tokens.length - 1; idx >= 0; idx--) {
          cleanContent = cleanContent.replace(`@@HTML_TOKEN_${idx}@@`, () => tokens[idx]);
        }

        messagesHtml += `
          <div class="message-card ${roleClass}">
            <div class="role-badge">${roleLabel}</div>
            ${thinkingHtml}
            <div class="message-body"><p>${cleanContent}</p></div>
            ${attachmentsHtml}
            ${sourcesHtml}
          </div>
        `;
      });

      return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} - ${platformName} Export</title>
  <style>
    :root {
      --bg: #0D0F15;
      --card-user: #1E2330;
      --card-ai: #161922;
      --text: #F3F4F6;
      --text-muted: #9CA3AF;
      --accent: #6B3FE7;
      --border: #262B3A;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
      padding: 30px 20px;
    }
    .container {
      max-width: 840px;
      margin: 0 auto;
    }
    .header {
      padding-bottom: 24px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 24px;
    }
    .title {
      font-size: 24px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .meta {
      font-size: 13px;
      color: var(--text-muted);
    }
    .temp-banner {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: 8px;
      background: rgba(209, 67, 67, 0.12);
      border: 1px solid rgba(209, 67, 67, 0.45);
      color: #FCA5A5;
      font-size: 13px;
    }
    .message-card {
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 16px;
      border: 1px solid var(--border);
    }
    .user-msg {
      background: var(--card-user);
      border-color: #374151;
    }
    .assistant-msg {
      background: var(--card-ai);
    }
    .role-badge {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--text-muted);
      margin-bottom: 12px;
    }
    .message-body {
      font-size: 15px;
      word-break: break-word;
    }
    .message-body p {
      margin-bottom: 12px;
    }
    .message-body p:last-child {
      margin-bottom: 0;
    }
    .thinking-box {
      background: rgba(107, 63, 231, 0.08);
      border: 1px solid rgba(107, 63, 231, 0.3);
      border-radius: 8px;
      padding: 12px 16px;
      margin-bottom: 14px;
      font-size: 13px;
    }
    .thinking-box summary {
      cursor: pointer;
      font-weight: 600;
      color: #A78BFA;
    }
    .thinking-content {
      margin-top: 10px;
      color: var(--text-muted);
      white-space: pre-wrap;
      font-style: italic;
    }
    .sources-box {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px dashed var(--border);
      font-size: 12px;
      color: var(--text-muted);
    }
    .sources-box ul {
      margin-top: 6px;
      padding-left: 20px;
    }
    .sources-box a {
      color: #8B5CF6;
      text-decoration: none;
    }
    .sources-box a:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header">
      <h1 class="title">${title}</h1>
      <div class="meta">
        <span>Platform: <strong>${platformName}</strong></span> • 
        <span>Exported: ${dateStr}</span>
      </div>
      ${tempBannerHtml}
    </header>
    <main>
      ${messagesHtml}
    </main>
  </div>
</body>
</html>`;
    }
  };
})();
