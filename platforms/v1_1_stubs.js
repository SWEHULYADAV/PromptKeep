// v1.1 Search Surfaces (Spec Stubs - Registered as Planned)
window.AI_PLATFORMS = window.AI_PLATFORMS || {};

// 1. Google AI Overviews
window.AI_PLATFORMS['aioverview'] = {
  id: 'aioverview',
  name: 'Google AI Overviews',
  status: 'planned', // Hidden until operator flips after fixtures
  matches: function(url) {
    try {
      const u = new URL(url);
      return /(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === '/search' && !u.searchParams.get('udm');
    } catch (e) { return false; }
  },
  extract: async function(options) {
    throw new Error('Google AI Overviews adapter is planned for v1.1.');
  }
};

// 2. Bing Copilot Search
window.AI_PLATFORMS['bingcopilot'] = {
  id: 'bingcopilot',
  name: 'Bing Copilot Search',
  status: 'planned',
  matches: function(url) {
    try { return new URL(url).pathname.startsWith('/copilotsearch'); } catch (e) { return false; }
  },
  extract: async function(options) {
    throw new Error('Bing Copilot Search adapter is planned for v1.1.');
  }
};

// 3. Ask Brave
window.AI_PLATFORMS['askbrave'] = {
  id: 'askbrave',
  name: 'Ask Brave',
  status: 'planned',
  matches: function(url) {
    try { return new URL(url).pathname.startsWith('/ask'); } catch (e) { return false; }
  },
  extract: async function(options) {
    throw new Error('Ask Brave adapter is planned for v1.1.');
  }
};

// 4. Duck.ai
window.AI_PLATFORMS['duckai'] = {
  id: 'duckai',
  name: 'Duck.ai',
  status: 'planned',
  matches: function(url) {
    try {
      const u = new URL(url);
      return u.hostname === 'duck.ai' || u.searchParams.get('ia') === 'chat';
    } catch (e) { return false; }
  },
  extract: async function(options) {
    throw new Error('Duck.ai adapter is planned for v1.1.');
  }
};

// 5. Kagi Assistant
window.AI_PLATFORMS['kagi'] = {
  id: 'kagi',
  name: 'Kagi Assistant',
  status: 'planned',
  matches: function(url) {
    try { return new URL(url).pathname.startsWith('/assistant'); } catch (e) { return false; }
  },
  extract: async function(options) {
    throw new Error('Kagi Assistant adapter is planned for v1.1.');
  }
};

// 6. You.com
window.AI_PLATFORMS['youcom'] = {
  id: 'youcom',
  name: 'You.com',
  status: 'planned',
  matches: function(url) {
    try { return new URL(url).hostname === 'you.com'; } catch (e) { return false; }
  },
  extract: async function(options) {
    throw new Error('You.com adapter is planned for v1.1.');
  }
};
