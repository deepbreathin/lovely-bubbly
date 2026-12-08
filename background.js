/* global DoomQuestion */
const ext = globalThis.browser ?? globalThis.chrome; // Firefox and Chromium (Brave)
const { PROVIDERS, QUESTIONS, buildRequest, CACHE_VERSION, MAX_BODY_CHARS } = DoomQuestion;
const MAX_BATCH = 10;
const MAX_TITLE_CHARS = 300;
const MAX_CACHE_ENTRIES = 6_000;
const MAX_RECENT = 25;
const DEFAULT_DAILY_TOKEN_LIMIT = 100_000;
const SETTING_KEYS = ["apiKeys", "apiKey", "provider", "model", "enabled", "hideDoom", "hideAntis", "hideThreshold", "hideMode", "hideZeroScore", "subreddits"];
let queue = Promise.resolve();
let hiddenQueue = Promise.resolve();

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function cleanTitle(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_CHARS);
}

function cleanBody(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, MAX_BODY_CHARS);
}

function parseSubreddits(value) {
  return String(value ?? "accelerate")
    .split(/[\s,]+/)
    .map((name) => name.replace(/^\/?r\//i, "").toLowerCase())
    .filter(Boolean);
}

// Version 0.1 stored a single TypeSafe key as `apiKey`.
function keysOf(saved) {
  const keys = { ...(saved.apiKeys || {}) };
  if (!keys.typesafe && saved.apiKey) keys.typesafe = saved.apiKey;
  return keys;
}

function resolve(saved) {
  const provider = DoomQuestion.defaultProvider(saved);
  const model = String(saved.model || "").trim() || PROVIDERS[provider].models[0].id;
  const kinds = [];
  if (saved.hideDoom !== false) kinds.push("doom");
  if (saved.hideAntis !== false) kinds.push("antis");
  return { provider, model, kinds, apiKey: keysOf(saved)[provider] || "" };
}

function publicSettings(saved) {
  const { provider, model, kinds, apiKey } = resolve(saved);
  return {
    enabled: saved.enabled !== false,
    threshold: clampNumber(saved.hideThreshold, 0.5, 0.99, 0.7),
    hideMode: ["stub", "tag"].includes(saved.hideMode) ? saved.hideMode : "remove",
    hideZeroScore: saved.hideZeroScore !== false,
    subreddits: parseSubreddits(saved.subreddits),
    provider, model, kinds,
    hasApiKey: Boolean(apiKey)
  };
}

async function cacheKey(model, kind, post) {
  const bytes = new TextEncoder().encode(`${CACHE_VERSION}\n${model}\n${kind}\n${post.title.toLowerCase()}\n${post.body.toLowerCase()}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function callModel(provider, apiKey, body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 40_000);
  const name = PROVIDERS[provider].label;
  try {
    const response = await fetch(PROVIDERS[provider].endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (response.status === 401 || response.status === 403) throw new Error(`${name} rejected the API key. Check it in the extension settings.`);
    if (response.status === 404 || response.status === 422) throw new Error(`${name} did not accept model "${body.model}" (${response.status}). Check the model name.`);
    if (response.status === 429) throw new Error(`${name} rate limit reached. Try again shortly.`);
    if (!response.ok) throw new Error(`${name} request failed (${response.status}).`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function classify(message) {
  const saved = await ext.storage.local.get([...SETTING_KEYS, "dailyTokenLimit", "dailyUsage", "decisionCache"]);
  if (saved.enabled === false) return { ok: true, decisions: [] };
  const { provider, model, kinds, apiKey } = resolve(saved);
  if (!kinds.length) return { ok: true, decisions: [] };
  if (!apiKey) return { ok: false, error: `Add your ${PROVIDERS[provider].label} API key in the extension settings.` };

  const items = (Array.isArray(message.posts) ? message.posts : [])
    .slice(0, MAX_BATCH)
    .map((item) => ({ id: String(item.id || ""), title: cleanTitle(item.title), body: cleanBody(item.body) }))
    .filter((item) => item.id && item.title);
  const cache = saved.decisionCache && typeof saved.decisionCache === "object" ? saved.decisionCache : {};

  // Each (post, kind) has a cache key; uncached ones are asked once per distinct post.
  const itemKeys = new Map();
  const posts = [];
  const pairs = [];
  const pairKeys = [];
  for (const item of items) {
    const keys = {};
    for (const kind of kinds) {
      const key = await cacheKey(model, kind, item);
      keys[kind] = key;
      if (Number.isFinite(cache[key]) || pairKeys.includes(key)) continue;
      let titleIndex = posts.findIndex((post) => post.title === item.title && post.body === item.body);
      if (titleIndex < 0) titleIndex = posts.push({ title: item.title, body: item.body }) - 1;
      pairs.push({ titleIndex, kind });
      pairKeys.push(key);
    }
    itemKeys.set(item.id, keys);
  }

  // Only posts with every enabled score are returned; the rest are retried on the next scan.
  const finish = () => ({
    ok: true,
    decisions: items
      .map((item) => ({ id: item.id, scores: Object.fromEntries(kinds.map((kind) => [kind, cache[itemKeys.get(item.id)[kind]]])) }))
      .filter((decision) => kinds.every((kind) => Number.isFinite(decision.scores[kind])))
  });

  if (pairs.length) {
    const usage = saved.dailyUsage?.date === todayKey() ? saved.dailyUsage : { date: todayKey(), inputTokens: 0, cost: 0 };
    const limit = clampNumber(saved.dailyTokenLimit, 5_000, 2_000_000, DEFAULT_DAILY_TOKEN_LIMIT);
    if (usage.inputTokens >= limit) {
      return { ...finish(), ok: false, error: `Daily token cap reached (${usage.inputTokens.toLocaleString()} / ${limit.toLocaleString()}).` };
    }
    // One request per post, sent in parallel. When several posts share one request, the
    // model's judgement of one bleeds into its neighbours (tested with d1.2: happy posts
    // batched with smug ones scored 0.7-0.8 "smug", 0.01 alone). Cost is the same either way.
    const results = await Promise.allSettled(posts.map((post, titleIndex) => {
      const own = pairs.map((pair, index) => ({ ...pair, index })).filter((pair) => pair.titleIndex === titleIndex);
      return callModel(provider, apiKey, buildRequest([post], own.map(({ kind }) => ({ titleIndex: 0, kind })), model))
        .then((response) => {
          for (const { kind, index } of own) {
            const probability = response.answers?.[`${kind}0`]?.noul;
            if (Number.isFinite(probability)) cache[pairKeys[index]] = probability;
          }
          return response.usage || {};
        });
    }));
    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length === results.length) throw failures[0].reason;
    const used = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
    const response = {
      usage: {
        input_tokens: used.reduce((sum, item) => sum + (Number(item.input_tokens) || 0), 0),
        cost: used.reduce((sum, item) => sum + (Number(item.cost) || 0), 0)
      }
    };
    const keys = Object.keys(cache);
    const wanted = new Set(Array.from(itemKeys.values(), Object.values).flat());
    // Trim oldest entries, never the ones this batch needs.
    for (let index = 0, excess = keys.length - MAX_CACHE_ENTRIES; index < keys.length && excess > 0; index += 1) {
      if (!wanted.has(keys[index])) { delete cache[keys[index]]; excess -= 1; }
    }
    await ext.storage.local.set({
      decisionCache: cache,
      dailyUsage: {
        date: todayKey(),
        inputTokens: usage.inputTokens + (Number(response.usage?.input_tokens) || 0),
        cost: (Number(usage.cost) || 0) + (Number(response.usage?.cost) || 0)
      }
    });
  }
  return finish();
}

// Remember what was hidden so the user can check for mistakes in the settings page.
async function noteHidden(message) {
  const saved = await ext.storage.local.get(["recentHidden", "hiddenToday"]);
  const recent = Array.isArray(saved.recentHidden) ? saved.recentHidden : [];
  if (recent.some((item) => item.id === String(message.id))) return;
  const entry = {
    id: String(message.id),
    title: cleanTitle(message.title),
    probability: Number(message.probability),
    reason: QUESTIONS[message.kind] || message.kind === "score" ? message.kind : "doom",
    url: String(message.url || "")
  };
  const hiddenToday = saved.hiddenToday?.date === todayKey() ? saved.hiddenToday : { date: todayKey(), count: 0 };
  await ext.storage.local.set({
    recentHidden: [entry, ...recent].slice(0, MAX_RECENT),
    hiddenToday: { date: todayKey(), count: hiddenToday.count + 1 }
  });
}

function handle(message) {
  if (message?.type === "doom:get-settings") {
    return ext.storage.local.get(SETTING_KEYS).then((saved) => ({ ok: true, ...publicSettings(saved) }));
  }
  if (message?.type === "doom:classify") {
    const run = () => classify(message);
    queue = queue.then(run, run);
    return queue.catch((error) => ({ ok: false, error: error?.message || "The model could not classify this batch." }));
  }
  if (message?.type === "doom:hidden") {
    // Serialised so concurrent reports don't overwrite each other's counts.
    const run = () => noteHidden(message);
    hiddenQueue = hiddenQueue.then(run, run);
    return hiddenQueue.then(() => ({ ok: true }), () => ({ ok: false }));
  }
  return null;
}

// sendResponse + `return true` works in both Firefox and Chromium; returning a Promise is Firefox-only.
ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const pending = handle(message);
  if (!pending) return false;
  pending.then(sendResponse);
  return true;
});
