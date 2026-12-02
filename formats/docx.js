// DOCX Document Generator (100% Vanilla JS - OpenXML Standard)
// Zero external dependencies; creates native Microsoft Word (.docx) files
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};

  // XML 1.0 Safe Escaper (Eliminates unreadable control chars H25)
  function escapeXml(str) {
    if (!str) return '';
    return String(str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  // Format paragraph helper
  function makeParagraph(text, options) {
    const opts = options || {};

    const pPr = [];
    if (opts.style) pPr.push(`<w:pStyle w:val="${opts.style}"/>`);
    if (opts.indent) pPr.push(`<w:ind w:left="${opts.indent}" w:right="${opts.indentRight || 0}"/>`);
    if (opts.spacingAfter) pPr.push(`<w:spacing w:after="${opts.spacingAfter}"/>`);
    if (opts.shd) pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shd}"/>`);

    const rPr = [];
    if (opts.bold) rPr.push('<w:b/>');
    if (opts.italic) rPr.push('<w:i/>');
    if (opts.size) rPr.push(`<w:sz w:val="${opts.size}"/>`);
    if (opts.color) rPr.push(`<w:color w:val="${opts.color}"/>`);
    if (opts.font) rPr.push(`<w:rFonts w:ascii="${opts.font}" w:hAnsi="${opts.font}"/>`);

    const pPrXml = pPr.length > 0 ? `<w:pPr>${pPr.join('')}</w:pPr>` : '';
    const rPrXml = rPr.length > 0 ? `<w:rPr>${rPr.join('')}</w:rPr>` : '';

    return `<w:p>${pPrXml}<w:r>${rPrXml}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
  }

  root.AI_FORMATS['docx'] = {
    id: 'docx',
    name: 'Microsoft Word Document',
    extension: '.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',

    generate: function(conversation, options) {
      const opts = {
        includeThinking: options?.includeThinking !== false,
        includeSources: options?.includeSources !== false
      };
      const title = conversation.title || 'AI Chat Export';
      const dateStr = new Date(conversation.exportedAt || Date.now()).toLocaleString();
      const paragraphs = [];

      // Document Title (18pt Bold)
      paragraphs.push(makeParagraph(title, { bold: true, size: 36, color: '1E1B4B', spacingAfter: 120 }));

      // Metadata Header
      paragraphs.push(makeParagraph(`Platform: ${conversation.platform || 'AI'} | Exported: ${dateStr}`, { italic: true, size: 20, color: '64748B', spacingAfter: 160 }));
      if (conversation.url) {
        paragraphs.push(makeParagraph(`Conversation URL: ${conversation.url}`, { size: 18, color: '3B82F6', spacingAfter: 160 }));
      }
      if (conversation.temporary) {
        paragraphs.push(makeParagraph(`Temporary Chat (${conversation.temporaryMode || 'Temporary Chat'}): Not saved in platform history; this file may be the only copy.`, { bold: true, size: 18, color: 'DC2626', spacingAfter: 200 }));
      }

      // Divider line
      paragraphs.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="E2E8F0"/></w:pBdr><w:spacing w:after="240"/></w:pPr></w:p>');

      // Messages Loop
      (conversation.messages || []).forEach(msg => {
        const isUser = msg.role === 'user';
        const roleName = isUser ? '👤 User' : (msg.roleLabel || (msg.model ? `🤖 ${msg.model}` : `🤖 ${conversation.platform || 'AI'}`));
        const roleColor = isUser ? '1E293B' : '6B3FE7';

        // Role Header (14pt Bold)
        paragraphs.push(makeParagraph(roleName, { bold: true, size: 26, color: roleColor, spacingAfter: 100 }));

        // Optional Thinking / Reasoning Box (Indented, Italic, Purple text)
        if (opts.includeThinking && msg.thinking) {
          paragraphs.push(makeParagraph('💭 Thinking / Reasoning Process:', { bold: true, italic: true, size: 18, color: '8B5CF6', indent: 360, spacingAfter: 60 }));
          const thinkingLines = String(msg.thinking).replace(/\r\n/g, '\n').split('\n').filter(Boolean);
          thinkingLines.forEach(tl => {
            paragraphs.push(makeParagraph(tl, { italic: true, size: 18, color: '6B7280', indent: 360, spacingAfter: 60 }));
          });
        }

        // Message Content Paragraphs (supports dynamic 3+ backtick fences)
        const contentLines = String(msg.content || '').replace(/\r\n/g, '\n').split('\n');
        let inCodeBlock = false;
        let codeFenceLen = 0;
        let codeBlockLines = [];

        contentLines.forEach(line => {
          const trimmedLine = line.trim();
          const fenceMatch = trimmedLine.match(/^(`{3,})/);
          if (fenceMatch) {
            const len = fenceMatch[1].length;
            if (inCodeBlock && trimmedLine === '`'.repeat(codeFenceLen) && len === codeFenceLen) {
              const codeText = codeBlockLines.join('\n');
              paragraphs.push(makeParagraph(codeText, { font: 'Consolas', size: 18, color: '0F172A', shd: 'F1F5F9', indent: 240, indentRight: 240, spacingAfter: 100 }));
              codeBlockLines = [];
              inCodeBlock = false;
              codeFenceLen = 0;
              return;
            } else if (!inCodeBlock) {
              inCodeBlock = true;
              codeFenceLen = len;
              codeBlockLines = [];
              return;
            }
          }

          if (inCodeBlock) {
            codeBlockLines.push(line);
          } else if (trimmedLine) {
            paragraphs.push(makeParagraph(line, { size: 22, color: '1E293B', spacingAfter: 80 }));
          }
        });

        // Flush unclosed code block if present
        if (inCodeBlock && codeBlockLines.length > 0) {
          paragraphs.push(makeParagraph(codeBlockLines.join('\n'), { font: 'Consolas', size: 18, color: '0F172A', shd: 'F1F5F9', indent: 240, indentRight: 240, spacingAfter: 100 }));
        }

        // Attachments if stored separately and not already in content
        if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
          const extra = msg.attachments
            .map(a => a && a.text)
            .filter(t => t && !(msg.content || '').includes(t));
          extra.forEach(t => {
            paragraphs.push(makeParagraph(t, { italic: true, size: 18, color: '475569', spacingAfter: 60 }));
          });
        }

        // Sources & Citations
        if (opts.includeSources && msg.sources && msg.sources.length > 0) {
          paragraphs.push(makeParagraph('Sources:', { bold: true, size: 18, color: '475569', spacingAfter: 40 }));
          msg.sources.forEach((s, idx) => {
            paragraphs.push(makeParagraph(`[${idx + 1}] ${s.title || s.url} (${s.url})`, { size: 18, color: '3B82F6', indent: 240, spacingAfter: 40 }));
          });
        }

        // Spacing between messages
        paragraphs.push('<w:p><w:pPr><w:spacing w:after="240"/></w:pPr></w:p>');
      });

      // Assemble OpenXML package files
      const contentTypesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '</Types>';

      const rootRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '</Relationships>';

      const documentRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>';

      const stylesXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:docDefaults>' +
        '<w:rPrDefault>' +
        '<w:rPr>' +
        '<w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/>' +
        '<w:sz w:val="22"/>' +
        '<w:color w:val="1E293B"/>' +
        '</w:rPr>' +
        '</w:rPrDefault>' +
        '</w:docDefaults>' +
        '</w:styles>';

      const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:body>' +
        paragraphs.join('') +
        '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' +
        '</w:body>' +
        '</w:document>';

      const zipFiles = [
        { name: '[Content_Types].xml', content: contentTypesXml },
        { name: '_rels/.rels', content: rootRelsXml },
        { name: 'word/_rels/document.xml.rels', content: documentRelsXml },
        { name: 'word/styles.xml', content: stylesXml },
        { name: 'word/document.xml', content: documentXml }
      ];

      const zipBuilder = (root.AI_ZIP && typeof root.AI_ZIP.createZip === 'function')
        ? root.AI_ZIP.createZip
        : null;

      if (!zipBuilder) {
        throw new Error('PKZIP engine not initialized.');
      }

      const docxBytes = zipBuilder(zipFiles);
      return new Blob([docxBytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    }
  };
})();
