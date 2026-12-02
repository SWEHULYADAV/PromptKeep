// ZIP Archive Generator & PKZIP Engine (100% Vanilla JS - Zero Dependencies)
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};
  root.AI_ZIP = root.AI_ZIP || {};

  // Pre-computed CRC32 Lookup Table
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[i] = c;
  }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xFF];
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // Universal PKZIP archive creator (Store mode 0 - universally readable)
  function createZip(files) {
    const enc = new TextEncoder();
    const fileEntries = (files || []).map(f => {
      const nameBytes = enc.encode(f.name);
      const dataBytes = (f.content instanceof Uint8Array)
        ? f.content
        : enc.encode(String(f.content || ''));
      return {
        nameBytes,
        dataBytes,
        crc: crc32(dataBytes),
        size: dataBytes.length
      };
    });

    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    let totalSize = 0;
    fileEntries.forEach(fe => {
      fe.localOffset = totalSize;
      totalSize += 30 + fe.nameBytes.length + fe.dataBytes.length;
    });

    const cdOffset = totalSize;
    let cdSize = 0;
    fileEntries.forEach(fe => {
      cdSize += 46 + fe.nameBytes.length;
    });
    totalSize += cdSize + 22;

    const buf = new Uint8Array(totalSize);
    const view = new DataView(buf.buffer);
    let pos = 0;

    // 1. Write Local File Headers & File Data
    fileEntries.forEach(fe => {
      view.setUint32(pos, 0x04034b50, true);  // Local header signature
      view.setUint16(pos + 4, 20, true);      // Version needed (2.0)
      view.setUint16(pos + 6, 0x0800, true);  // Bit flag (UTF-8 enabled)
      view.setUint16(pos + 8, 0, true);       // Compression method (0 = Store)
      view.setUint16(pos + 10, dosTime, true);
      view.setUint16(pos + 12, dosDate, true);
      view.setUint32(pos + 14, fe.crc, true);
      view.setUint32(pos + 18, fe.size, true); // Compressed size
      view.setUint32(pos + 22, fe.size, true); // Uncompressed size
      view.setUint16(pos + 26, fe.nameBytes.length, true);
      view.setUint16(pos + 28, 0, true);      // Extra field length
      pos += 30;

      buf.set(fe.nameBytes, pos);
      pos += fe.nameBytes.length;

      buf.set(fe.dataBytes, pos);
      pos += fe.dataBytes.length;
    });

    // 2. Write Central Directory Headers
    fileEntries.forEach(fe => {
      view.setUint32(pos, 0x02014b50, true);  // Central directory signature
      view.setUint16(pos + 4, 20, true);      // Version made by
      view.setUint16(pos + 6, 20, true);      // Version needed
      view.setUint16(pos + 8, 0x0800, true);  // Bit flag (UTF-8)
      view.setUint16(pos + 10, 0, true);      // Compression (0 = Store)
      view.setUint16(pos + 12, dosTime, true);
      view.setUint16(pos + 14, dosDate, true);
      view.setUint32(pos + 16, fe.crc, true);
      view.setUint32(pos + 20, fe.size, true);
      view.setUint32(pos + 24, fe.size, true);
      view.setUint16(pos + 28, fe.nameBytes.length, true);
      view.setUint16(pos + 30, 0, true);      // Extra length
      view.setUint16(pos + 32, 0, true);      // Comment length
      view.setUint16(pos + 34, 0, true);      // Disk number start
      view.setUint16(pos + 36, 0, true);      // Internal attributes
      view.setUint32(pos + 38, 0, true);      // External attributes
      view.setUint32(pos + 42, fe.localOffset, true); // Local header offset
      pos += 46;

      buf.set(fe.nameBytes, pos);
      pos += fe.nameBytes.length;
    });

    // 3. Write End of Central Directory Record (EOCD)
    view.setUint32(pos, 0x06054b50, true);
    view.setUint16(pos + 4, 0, true);         // Disk number
    view.setUint16(pos + 6, 0, true);         // Disk with CD
    view.setUint16(pos + 8, fileEntries.length, true);  // Entries on disk
    view.setUint16(pos + 10, fileEntries.length, true); // Total entries
    view.setUint32(pos + 12, cdSize, true);   // CD size
    view.setUint32(pos + 16, cdOffset, true); // CD offset
    view.setUint16(pos + 20, 0, true);        // Comment length

    return buf;
  }

  root.AI_ZIP.createZip = createZip;

  // Multi-format Bulk ZIP Packager
  root.AI_FORMATS['zip'] = {
    id: 'zip',
    name: 'ZIP Archive',
    extension: '.zip',
    mimeType: 'application/zip',

    generate: function(conversation, options) {
      const opts = {
        includeThinking: options?.includeThinking !== false,
        includeSources: options?.includeSources !== false
      };
      const safeTitle = (conversation.title || 'chat')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
        .replace(/[. ]+$/g, '')
        .trim() || 'chat';
      const files = [];

      // 1. Markdown
      if (root.AI_FORMATS['markdown']) {
        const md = root.AI_FORMATS['markdown'].generate(conversation, opts);
        files.push({ name: `${safeTitle}.md`, content: md });
      }

      // 2. JSON
      if (root.AI_FORMATS['json']) {
        const json = root.AI_FORMATS['json'].generate(conversation, opts);
        files.push({ name: `${safeTitle}.json`, content: json });
      }

      // 3. Plain Text
      if (root.AI_FORMATS['text']) {
        const txt = root.AI_FORMATS['text'].generate(conversation, opts);
        files.push({ name: `${safeTitle}.txt`, content: txt });
      }

      // 4. Standalone HTML
      if (root.AI_FORMATS['html']) {
        const html = root.AI_FORMATS['html'].generate(conversation, opts);
        files.push({ name: `${safeTitle}.html`, content: html });
      }

      const zipBytes = createZip(files);
      return new Blob([zipBytes], { type: 'application/zip' });
    }
  };
})();
