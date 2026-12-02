// Centralized Brand Metadata (100% Vanilla JS & Node.js compatible)
const BRAND = {
  NAME: 'Universal AI Chat Exporter',
  SHORT_NAME: 'AI Chat Exporter',
  SLUG: 'universal-ai-chat-exporter',
  VERSION: '1.0.0',
  FIREFOX_ID: 'universal-ai-chat-exporter@antigravity.local',
  STORAGE_PREFIX: 'aichat:',
  DOWNLOAD_ROOT: 'AI Chat Exports',
  DESCRIPTION: 'Export conversations from 28+ AI platforms into Markdown, JSON, HTML, PDF, DOCX, TXT. Client-side, privacy-first.'
};

if (typeof window !== 'undefined') {
  window.BRAND = BRAND;
}
if (typeof globalThis !== 'undefined') {
  globalThis.BRAND = BRAND;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = BRAND;
}
