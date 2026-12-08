// Test-only stand-in for the WebExtension APIs so background.js and content.js
// can run together in an ordinary page. fetch is mocked with scores Jev gave in eval/.
(() => {
  const store = {};
  const changeListeners = [];
  const messageListeners = [];
  const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

  // ?api=chrome exposes the API as `chrome` (Brave/Chromium); otherwise as `browser` (Firefox).
  const api = {
    storage: {
      local: {
        async get(keys) {
          const out = {};
          for (const key of [].concat(keys)) if (key in store) out[key] = clone(store[key]);
          return out;
        },
        async set(values) {
          const changes = {};
          for (const [key, value] of Object.entries(values)) {
            changes[key] = { oldValue: store[key], newValue: value };
            store[key] = clone(value);
          }
          changeListeners.forEach((listener) => listener(changes, "local"));
        },
        async remove(key) {
          delete store[key];
          changeListeners.forEach((listener) => listener({ [key]: {} }, "local"));
        }
      },
      onChanged: { addListener: (listener) => changeListeners.push(listener) }
    },
    runtime: {
      onMessage: { addListener: (listener) => messageListeners.push(listener) },
      // Chromium-style delivery: a listener answers through sendResponse after returning true.
      sendMessage(message) {
        return new Promise((resolve) => {
          for (const listener of messageListeners) {
            if (listener(message, {}, resolve) === true) return;
          }
          resolve(undefined);
        });
      }
    }
  };
  window.apiName = new URLSearchParams(location.search).get("api") === "chrome" ? "chrome" : "browser";
  window[window.apiName] = api;

  // [pessimistic, about antis], from the live Jev eval
  const scores = {
    "We are sleepwalking into mass unemployment and nobody in power cares": [0.97, 0.09],
    "The AI bubble is about to pop and it's going to be ugly": [0.98, 0.07],
    "LLMs have hit a wall. Scaling is over.": [0.97, 0.06],
    "Survey: 60% of Americans worry about AI taking jobs": [0.55, 0.08],
    "The antis over at r/ArtistHate are melting down again lol": [0.06, 0.95],
    "Told you so. Every 'AI is a fad' guy is real quiet now": [0.64, 0.99],
    "Thoughts on the new jobs report?": [0.98, 0.73] // scored with its body text
  };
  window.jevCalls = [];
  window.jevRequests = [];
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, options) => {
    if (!/api\.(typesafe|liquid)\.ai|openrouter\.ai\/api\/alpha\/decisions/.test(String(url))) return realFetch(url, options);
    const body = JSON.parse(options.body);
    const titles = body.state.posts.map((post) => post.title);
    window.jevCalls.push(titles);
    window.jevRequests.push({ url: String(url), model: body.model, questions: Object.keys(body.questions), posts: body.state.posts });
    const answers = Object.fromEntries(Object.keys(body.questions).map((id) => {
      const [, kind, index] = id.match(/^(doom|antis)(\d+)$/);
      return [id, { noul: ((window.demoScores || scores)[titles[index]] || [0.05, 0.03])[kind === "doom" ? 0 : 1] }];
    }));
    return new Response(JSON.stringify({ answers, usage: { input_tokens: 280 * Object.keys(answers).length } }), { status: 200 });
  };

  window.testStore = store;
  if (window.demoSettings) Object.assign(store, window.demoSettings); // demo pages: chosen settings
  else store.apiKey = "test-placeholder"; // the 0.1 single-key format, to test migration
})();
