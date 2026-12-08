/* global DoomQuestion */
const ext = globalThis.browser ?? globalThis.chrome; // Firefox and Chromium (Brave)
const { PROVIDERS, QUESTIONS } = DoomQuestion;
const DEFAULT_LIMIT = 100_000;
const CUSTOM = "__custom__";
const $ = (selector) => document.querySelector(selector);
const KEYS = ["apiKeys", "apiKey", "provider", "model", "enabled", "hideDoom", "hideAntis", "hideThreshold", "hideMode", "hideZeroScore",
  "subreddits", "dailyTokenLimit", "dailyUsage", "hiddenToday", "recentHidden"];
let savedKeys = {};

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function showThreshold() {
  $("#thresholdValue").value = `${Math.round(Number($("#threshold").value) * 100)}%`;
}

function option(value, label) {
  const element = document.createElement("option");
  element.value = value;
  element.textContent = label;
  return element;
}

// Fill the model list for the chosen provider; anything not in the list is a custom id.
function showModels(model) {
  const provider = PROVIDERS[$("#provider").value];
  const choice = $("#modelChoice");
  choice.replaceChildren(...provider.models.map((item) => option(item.id, item.label)), option(CUSTOM, "Other (type a model id)"));
  const known = provider.models.some((item) => item.id === model);
  choice.value = !model || known ? (model || provider.models[0].id) : CUSTOM;
  $("#modelCustom").value = known ? "" : model || "";
  $("#modelCustom").hidden = choice.value !== CUSTOM;
}

function showKeyStatus() {
  const providerId = $("#provider").value;
  const provider = PROVIDERS[providerId];
  $("#keyLabel").textContent = `${provider.label} API key`;
  const status = $("#keyStatus");
  status.replaceChildren();
  if (savedKeys[providerId]) {
    status.textContent = `A ${provider.label} key is saved in this browser.`;
    return;
  }
  const link = document.createElement("a");
  link.href = provider.keyUrl;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = new URL(provider.keyUrl).host;
  status.append(`No ${provider.label} key saved yet. Get one at `, link, ".");
}

function selectedModel() {
  return $("#modelChoice").value === CUSTOM ? $("#modelCustom").value.trim() : $("#modelChoice").value;
}

function showActivity(saved) {
  const usage = saved.dailyUsage?.date === todayKey() ? saved.dailyUsage : { inputTokens: 0, cost: 0 };
  const limit = clamp(saved.dailyTokenLimit, 5_000, 2_000_000, DEFAULT_LIMIT);
  const cost = Number(usage.cost) > 0 ? ` · $${Number(usage.cost).toFixed(4)} reported` : "";
  $("#usage").textContent = `Today: ${Number(usage.inputTokens).toLocaleString()} / ${limit.toLocaleString()} tokens${cost}. About 300 per question per new title; repeats are cached.`;
  const hidden = saved.hiddenToday?.date === todayKey() ? saved.hiddenToday.count : 0;
  $("#hiddenToday").textContent = `Flagged today: ${hidden}`;

  const list = $("#recent");
  list.replaceChildren();
  const recent = Array.isArray(saved.recentHidden) ? saved.recentHidden : [];
  if (!recent.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "Nothing flagged yet.";
    list.append(empty);
  }
  for (const item of recent) {
    const row = document.createElement("li");
    const title = document.createElement(item.url ? "a" : "span");
    if (item.url) {
      title.href = item.url;
      title.target = "_blank";
      title.rel = "noopener";
    }
    title.textContent = item.title;
    const reason = document.createElement("small");
    reason.className = "reason";
    reason.textContent = item.reason === "score" ? "0 upvotes or fewer"
      : `${QUESTIONS[item.reason]?.label || "Negative"} · ${Math.round(item.probability * 100)}%`;
    row.append(title, reason);
    list.append(row);
  }
}

async function load() {
  const saved = await ext.storage.local.get(KEYS);
  savedKeys = { ...(saved.apiKeys || {}) };
  if (!savedKeys.typesafe && saved.apiKey) savedKeys.typesafe = saved.apiKey;
  $("#enabled").checked = saved.enabled !== false;
  $("#hideDoom").checked = saved.hideDoom !== false;
  $("#hideAntis").checked = saved.hideAntis !== false;
  $("#hideZeroScore").checked = saved.hideZeroScore !== false;
  $("#provider").replaceChildren(...Object.entries(PROVIDERS).map(([id, provider]) => option(id, provider.label)));
  $("#provider").value = DoomQuestion.defaultProvider(saved);
  showModels(saved.model);
  showKeyStatus();
  $("#threshold").value = String(clamp(saved.hideThreshold, 0.5, 0.99, 0.7));
  $("#hideMode").value = ["stub", "tag"].includes(saved.hideMode) ? saved.hideMode : "remove";
  $("#subreddits").value = saved.subreddits ?? "accelerate";
  $("#dailyLimit").value = String(clamp(saved.dailyTokenLimit, 5_000, 2_000_000, DEFAULT_LIMIT));
  showThreshold();
  showActivity(saved);
}

function say(text, isError = false) {
  $("#status").textContent = text;
  $("#status").classList.toggle("error", isError);
}

$("#threshold").addEventListener("input", showThreshold);
$("#provider").addEventListener("change", () => {
  showModels("");
  showKeyStatus();
});
$("#modelChoice").addEventListener("change", () => {
  $("#modelCustom").hidden = $("#modelChoice").value !== CUSTOM;
  if (!$("#modelCustom").hidden) $("#modelCustom").focus();
});

$("#save").addEventListener("click", async () => {
  const provider = $("#provider").value;
  const model = selectedModel();
  if (!model) {
    say("Type a model id, or pick one from the list.", true);
    return;
  }
  const typedKey = $("#apiKey").value.trim();
  if (typedKey) savedKeys[provider] = typedKey;
  await ext.storage.local.set({
    enabled: $("#enabled").checked,
    hideDoom: $("#hideDoom").checked,
    hideAntis: $("#hideAntis").checked,
    hideZeroScore: $("#hideZeroScore").checked,
    provider,
    model,
    apiKeys: savedKeys,
    hideThreshold: clamp($("#threshold").value, 0.5, 0.99, 0.7),
    hideMode: ["stub", "tag"].includes($("#hideMode").value) ? $("#hideMode").value : "remove",
    subreddits: $("#subreddits").value.trim() || "accelerate",
    dailyTokenLimit: Math.round(clamp($("#dailyLimit").value, 5_000, 2_000_000, DEFAULT_LIMIT))
  });
  await ext.storage.local.remove("apiKey");
  $("#apiKey").value = "";
  await load();
  say(!$("#hideDoom").checked && !$("#hideAntis").checked && !$("#hideZeroScore").checked ? "Saved. Every reason is off, so nothing will be hidden." : "Settings saved.");
});

$("#forgetKey").addEventListener("click", async () => {
  const provider = $("#provider").value;
  delete savedKeys[provider];
  await ext.storage.local.set({ apiKeys: savedKeys });
  if (provider === "typesafe") await ext.storage.local.remove("apiKey");
  showKeyStatus();
  say(`Saved ${PROVIDERS[provider].label} key removed.`);
});

ext.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && ["dailyUsage", "hiddenToday", "recentHidden"].some((key) => key in changes)) {
    void ext.storage.local.get(KEYS).then(showActivity);
  }
});

void load().catch((error) => say(error?.message || "Could not load settings.", true));
