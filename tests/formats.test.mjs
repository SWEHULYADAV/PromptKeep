import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Setup browser globals for Node test environment
globalThis.window = globalThis;
globalThis.AI_FORMATS = {};
globalThis.AI_ZIP = {};

// Load all format modules
const loadModule = (file) => {
  const code = fs.readFileSync(file, 'utf8');
  new Function(code)();
};

loadModule('formats/markdown.js');
loadModule('formats/json.js');
loadModule('formats/text.js');
loadModule('formats/html.js');
loadModule('formats/zip.js');
loadModule('formats/docx.js');
loadModule('formats/pdf.js');

const mockConversation = {
  title: 'Quantum Computing Overview',
  platform: 'Claude',
  url: 'https://claude.ai/chat/abc-123',
  exportedAt: '2026-11-30T00:00:00.000Z',
  temporary: false,
  messages: [
    {
      role: 'user',
      content: 'Explain qubits and superposition in simple terms.'
    },
    {
      role: 'assistant',
      thinking: 'User wants a high-level explanation. Avoid excessive linear algebra initially.',
      content: 'A qubit can exist in a linear combination of states |0⟩ and |1⟩.',
      sources: [
        { title: 'NIST Quantum', url: 'https://nist.gov/quantum' }
      ]
    }
  ]
};

test('Markdown format generator outputs valid formatted markdown', () => {
  const md = globalThis.AI_FORMATS.markdown.generate(mockConversation, { includeThinking: true, includeSources: true });
  assert.match(md, /# Quantum Computing Overview/);
  assert.match(md, /> \*\*Platform:\*\* Claude/);
  assert.match(md, /### 👤 User/);
  assert.match(md, /### 🤖 Claude/);
  assert.match(md, /<summary>💭 Thinking \/ Reasoning Process<\/summary>/);
  assert.match(md, /NIST Quantum/);
});

test('JSON format generator produces valid schema v1 JSON', () => {
  const jsonStr = globalThis.AI_FORMATS.json.generate(mockConversation);
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.title, 'Quantum Computing Overview');
  assert.equal(parsed.platform, 'Claude');
  assert.equal(parsed.messageCount, 2);
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[0].role, 'user');
});

test('Plain text format generator produces ASCII banners and structured dialogue', () => {
  const txt = globalThis.AI_FORMATS.text.generate(mockConversation, { includeThinking: true, includeSources: true });
  assert.match(txt, /CONVERSATION: Quantum Computing Overview/);
  assert.match(txt, /PLATFORM:     Claude/);
  assert.match(txt, /\[USER\]/);
  assert.match(txt, /\[CLAUDE\]/);
  assert.match(txt, /\[THINKING \/ REASONING\]:/);
  assert.match(txt, /\[SOURCES\]:/);
});

test('HTML format generator outputs valid standalone document with safety guards', () => {
  const html = globalThis.AI_FORMATS.html.generate(mockConversation);
  assert.match(html, /<!DOCTYPE html>/i);
  assert.match(html, /<title>Quantum Computing Overview.*<\/title>/);
  assert.match(html, /👤 User/);
  assert.match(html, /🤖 Claude/);
  // Ensure no un-escaped script tags
  assert.doesNotMatch(html, /<script>alert/);
});

test('ZIP generator produces valid PKZIP byte array with ZIP local header magic', () => {
  const files = [
    { name: 'hello.txt', content: 'Hello World' },
    { name: 'data.json', content: '{"status":"ok"}' }
  ];
  const zipBytes = globalThis.AI_ZIP.createZip(files);
  assert.ok(zipBytes instanceof Uint8Array);
  assert.ok(zipBytes.length > 50);

  // Check PKZIP local file header signature: 0x04034b50 (little endian: 0x50, 0x4B, 0x03, 0x04)
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4B);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
});

test('DOCX format generator produces valid OpenXML Blob using PKZIP engine', () => {
  const docxBlob = globalThis.AI_FORMATS.docx.generate(mockConversation);
  assert.ok(docxBlob instanceof Blob);
  assert.equal(docxBlob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.ok(docxBlob.size > 500);
});

test('PDF format generator produces printable HTML with window.print trigger', () => {
  const pdfHtml = globalThis.AI_FORMATS.pdf.generate(mockConversation);
  assert.match(pdfHtml, /window\.print\(\)/);
  assert.match(pdfHtml, /Quantum Computing Overview/);
});
