// PDF Printable Format Generator (100% Vanilla JS)
(function() {
  const root = (typeof globalThis !== 'undefined') ? globalThis : window;
  root.AI_FORMATS = root.AI_FORMATS || {};

  root.AI_FORMATS['pdf'] = {
    id: 'pdf',
    name: 'PDF / Printable',
    extension: '.html',
    mimeType: 'text/html;charset=utf-8',

    generate: function(conversation, options) {
      // Generate clean HTML document with auto-print script embedded
      const htmlContent = root.AI_FORMATS['html'].generate(conversation, options);
      // Inject print-friendly CSS and auto-trigger window.print()
      return htmlContent.replace(
        '</body>',
        '<style>@media print{body{background:#fff!important;color:#111!important}.message-card,.thinking-box{background:#f8fafc!important;border-color:#cbd5e1!important;color:#111!important}.thinking-content,.meta,.sources-box{color:#475569!important}}</style>' +
        '<script>window.addEventListener("load", () => { setTimeout(() => window.print(), 300); });</script></body>'
      );
    }
  };
})();
