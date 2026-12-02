// Google AI Mode Extractor (#20, Beta - 100% Vanilla JS)
// R0-5: Exact hostname allow-list & verified live selectors for udm=50 / Google AI Mode
window.AI_PLATFORMS = window.AI_PLATFORMS || {};

const ALLOWED_GOOGLE_HOSTS = [
  'www.google.com',
  'google.com',
  'www.google.co.in',
  'google.co.in',
  'www.google.co.uk',
  'google.co.uk',
  'www.google.ca',
  'google.ca',
  'www.google.com.au',
  'google.com.au',
  'www.google.de',
  'google.de',
  'www.google.fr',
  'google.fr',
  'www.google.co.jp',
  'google.co.jp',
  'www.google.com.br',
  'google.com.br',
  'www.google.es',
  'google.es',
  'www.google.it',
  'google.it'
];

window.AI_PLATFORMS['aimode'] = {
  id: 'aimode',
  name: 'Google AI Mode',
  status: 'beta',
  allowedHosts: ALLOWED_GOOGLE_HOSTS,

  // Strict domain validation against exact allow-list (R0-5)
  matches: function(url) {
    try {
      const u = new URL(url);
      if (!ALLOWED_GOOGLE_HOSTS.includes(u.hostname.toLowerCase())) {
        return false;
      }
      if (u.pathname === '/ai' || u.pathname.startsWith('/ai/')) return true;
      return u.pathname === '/search' && u.searchParams.get('udm') === '50';
    } catch (e) {
      return false;
    }
  },

  detectTemporary: function() {
    return { temp: false, mode: 'Google Search', reason: 'standard web search' };
  },

  extract: async function(options) {
    const title = (window.AI_UTILS && typeof window.AI_UTILS.resolveConversationTitle === 'function')
      ? window.AI_UTILS.resolveConversationTitle('Google AI Mode')
      : window.AI_UTILS.cleanTitle(document.title, 'Google Search');

    const messages = [];

    // Expand collapsed cards or "Show more" toggles if present (never click already-expanded toggles)
    const root = document.querySelector('main, [role="main"], #search, #rso') || document.body;
    try {
      const toggles = Array.from(root.querySelectorAll('button[aria-expanded="false"], [role="button"][aria-expanded="false"], [jsaction*="expand"]'))
        .filter(btn => btn.getAttribute && btn.getAttribute('aria-expanded') !== 'true');
      toggles.forEach(btn => {
        try { btn.click(); } catch (e) {}
      });
      if (toggles.length > 0) {
        await window.AI_UTILS.sleep(250);
      }
    } catch (e) {}

    // Verified query selectors strictly from live udm=50 AI Mode pages
    const turnCandidates = root.querySelectorAll('[data-attrid="Overview"], div[jscontroller][data-attrid*="wa:"], [role="region"][aria-label*="AI" i]');
    const turns = (window.AI_UTILS && typeof window.AI_UTILS.cleanTurns === 'function')
      ? window.AI_UTILS.cleanTurns(turnCandidates)
      : Array.from(turnCandidates);

    if (turns.length > 0) {
      turns.forEach((turn, idx) => {
        const qEl = turn.querySelector('h1, h2, h3, [role="heading"], [data-attrid="query"]');
        const aEl = turn.querySelector('[data-attrid="Overview"], [jsname="W297wb"], [jsname="oA15V"], div[class*="wDYxhc"]') || turn;

        // Query input fallback for first turn if heading is missing
        let questionText = qEl ? qEl.innerText.trim() : '';
        if (!questionText && idx === 0) {
          const inputEl = document.querySelector('textarea[name="q"], input[name="q"]');
          if (inputEl && inputEl.value) {
            questionText = inputEl.value.trim();
          }
        }

        const answer = window.AI_UTILS.htmlToMarkdown(aEl, false);

        // Extract search fan-out steps if displayed
        const stepEls = turn.querySelectorAll('ul li, [class*="search-step"]');
        const steps = Array.from(stepEls)
          .map(s => s.innerText.trim())
          .filter(t => t.length > 3 && t.length < 150);

        // Extract source cards
        const sourceCards = turn.querySelectorAll('a[jsname="UWckNb"], a[data-ved][href^="http"]:not([href*="google."])');
        const sources = [];
        sourceCards.forEach(a => {
          const href = a.getAttribute('href');
          const titleEl = a.querySelector('[data-title], h3') || a;
          const sTitle = (titleEl.innerText || href).trim();
          if (href && !sources.some(s => s.url === href)) {
            sources.push({ title: sTitle, url: href });
          }
        });

        if (questionText) {
          messages.push({
            id: `msg-${messages.length + 1}`,
            role: 'user',
            content: questionText
          });
        }

        if (answer) {
          let fullContent = answer;
          if (steps.length > 0 && steps.length <= 8) {
            fullContent = `**Search Steps:**\n${steps.map(s => `- ${s}`).join('\n')}\n\n${answer}`;
          }

          messages.push({
            id: `msg-${messages.length + 1}`,
            role: 'assistant',
            content: fullContent,
            sources: sources
          });
        }
      });
    }

    // Fallback if no specific overview turns were extracted
    if (messages.length === 0) {
      const qEl = document.querySelector('textarea[name="q"], input[name="q"]') || document.querySelector('h1');
      const question = qEl ? (qEl.value || qEl.innerText || '').trim() : title;
      const aEl = document.querySelector('[data-attrid="Overview"], #rso, #search, main, [role="main"]') || document.body;
      const answer = window.AI_UTILS.htmlToMarkdown(aEl, false);
      const sources = window.AI_UTILS.extractSources(aEl);

      if (question) {
        messages.push({ id: 'msg-1', role: 'user', content: question });
      }
      if (answer) {
        messages.push({ id: 'msg-2', role: 'assistant', content: answer, sources });
      }
    }

    window.AI_UTILS.ensureChronologicalOrder(messages);

    return {
      title: title,
      platform: 'Google AI Mode',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages: messages,
      turns: messages,
      warnings: ['Visible content only. Google AI Mode has no export API; reasoning is not shown by the platform.']
    };
  }
};
