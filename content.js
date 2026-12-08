(() => {
  const ext = globalThis.browser ?? globalThis.chrome; // Firefox and Chromium (Brave)
  const BATCH_SIZE = 10;
  const MAX_BODY_CHARS = 500;
  const HIDDEN = "data-doom-hidden";
  const MARKED = "data-doom-mode"; // which mode last marked this post
  const decisions = new Map(); // post id -> { doom, antis } probabilities
  const queued = new Set();
  const revealed = new Set();
  const reported = new Set();
  const waiting = [];
  let settings = { enabled: true, threshold: 0.7, hideMode: "remove", hideZeroScore: true, subreddits: ["accelerate"], kinds: ["doom", "antis"], model: "", hasApiKey: false };
  const REASONS = { doom: "Negative", antis: "Smug or about antis", score: "0 upvotes or fewer" };
  const scoreHidden = new Set(); // posts hidden for their score, not by the model
  let flushTimer = null;
  let flushing = false;

  const clean = (text) => String(text || "").replace(/\s+/g, " ").trim();

  // A post from either Reddit layout: new/mobile (<shreddit-post>) or old.reddit (.thing.link).
  function readPost(element) {
    if (element.localName === "shreddit-post") {
      const subreddit = (element.getAttribute("subreddit-prefixed-name") || element.getAttribute("subreddit-name") || "")
        .replace(/^r\//i, "").toLowerCase();
      return {
        id: element.getAttribute("id") || "",
        subreddit,
        container: element.parentElement?.localName === "article" ? element.parentElement : element,
        title: clean(element.getAttribute("post-title") || element.querySelector("[slot='title']")?.textContent),
        body: clean(element.querySelector("[slot='text-body']")?.textContent).slice(0, MAX_BODY_CHARS),
        permalink: element.getAttribute("permalink") || "",
        score: readScore(element.getAttribute("score"))
      };
    }
    return {
      id: element.getAttribute("data-fullname") || "",
      subreddit: (element.getAttribute("data-subreddit") || "").toLowerCase(),
      container: element,
      title: clean(element.querySelector("a.title")?.textContent),
      body: clean(element.querySelector(".expando .md")?.textContent).slice(0, MAX_BODY_CHARS),
      permalink: element.getAttribute("data-permalink") || "",
      score: readScore(element.getAttribute("data-score"))
    };
  }

  // Reddit's vote count, or null when the page doesn't show one.
  function readScore(value) {
    if (value === null || value.trim() === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function lowScore(post) {
    return settings.enabled && settings.hideZeroScore && post.score !== null && post.score <= 0 && !revealed.has(post.id);
  }

  // Don't hide the post someone deliberately opened.
  function isOpenedPost(post) {
    const shortId = post.id.replace(/^t3_/, "");
    return Boolean(shortId) && location.pathname.includes(`/comments/${shortId}`);
  }

  function findPosts() {
    return Array.from(document.querySelectorAll("shreddit-post, .thing.link"))
      .map(readPost)
      .filter((post) => post.id && post.title && !isOpenedPost(post)); // every subreddit; the AI only judges the chosen ones
  }

  function neighbourDivider(container) {
    const next = container.nextElementSibling;
    return next && next.localName === "hr" ? next : null;
  }

  function unmark(post) {
    post.container.removeAttribute(HIDDEN);
    post.container.removeAttribute(MARKED);
    neighbourDivider(post.container)?.removeAttribute(HIDDEN);
    const marker = post.container.previousElementSibling;
    if (marker?.classList.contains("doom-marker")) marker.remove();
  }

  function markerLine(className, text, buttonText, onClick) {
    const line = document.createElement("div");
    line.className = `doom-marker ${className}`;
    const label = document.createElement("span");
    label.textContent = text;
    line.append(label);
    if (buttonText) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = buttonText;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      });
      line.append(button);
    }
    return line;
  }

  // remove: post gone. stub: post gone, a line with Show. tag: post stays, a line above it.
  function mark(post, { kind, probability }) {
    const mode = settings.hideMode;
    if (post.container.getAttribute(MARKED) === mode) return;
    unmark(post);
    post.container.setAttribute(MARKED, mode);
    const reason = REASONS[kind] || "Flagged";
    // A score rule isn't a guess, so it gets no percentage.
    const percent = kind === "score" ? "" : `${Math.round(probability * 100)}%`;
    if (mode === "tag") {
      post.container.insertAdjacentElement("beforebegin",
        markerLine("doom-tag", `⚠ Filter would hide this · ${reason} ${percent}`.trim()));
    } else {
      post.container.setAttribute(HIDDEN, "true");
      neighbourDivider(post.container)?.setAttribute(HIDDEN, "true");
      if (mode === "stub") {
        post.container.insertAdjacentElement("beforebegin",
          markerLine("doom-stub", kind === "score" ? `Post with ${reason} hidden` : `${reason} post hidden (${percent})`, "Show", () => {
            revealed.add(post.id);
            unmark(post);
          }));
      }
    }
    if (!reported.has(post.id)) {
      reported.add(post.id);
      const url = post.permalink ? new URL(post.permalink, location.origin).href : "";
      ext.runtime.sendMessage({ type: "doom:hidden", id: post.id, title: post.title, probability, kind, url }).catch(() => {});
    }
  }

  // The strongest enabled reason decides; each reason is judged on its own probability.
  function strongest(scores) {
    let best = null;
    for (const kind of settings.kinds) {
      const probability = scores?.[kind];
      if (Number.isFinite(probability) && (!best || probability > best.probability)) best = { kind, probability };
    }
    return best;
  }

  function apply(post) {
    const verdict = strongest(decisions.get(post.id));
    if (!verdict) return;
    if (settings.enabled && !revealed.has(post.id) && verdict.probability >= settings.threshold) mark(post, verdict);
    else unmark(post);
  }

  async function flush() {
    flushTimer = null;
    if (flushing) return;
    flushing = true;
    try {
      while (waiting.length) {
        const batch = waiting.splice(0, BATCH_SIZE);
        const response = await ext.runtime.sendMessage({
          type: "doom:classify",
          posts: batch.map(({ id, title, body }) => ({ id, title, body }))
        });
        for (const decision of response?.decisions || []) decisions.set(decision.id, decision.scores);
        if (!response?.ok) {
          console.warn("[Lovely Bubbly]", response?.error);
          batch.forEach((post) => queued.delete(post.id));
          if (/cap|key/i.test(response?.error || "")) waiting.length = 0;
        }
        scan();
      }
    } finally {
      flushing = false;
    }
  }

  function scan() {
    for (const post of findPosts()) {
      // Posts at 0 or below are hidden without asking the model, which costs nothing.
      if (lowScore(post)) {
        scoreHidden.add(post.id);
        mark(post, { kind: "score", probability: 1 });
        continue;
      }
      if (scoreHidden.delete(post.id)) unmark(post); // voted back up, or rule turned off
      if (!settings.subreddits.includes(post.subreddit)) continue;
      if (decisions.has(post.id) && strongest(decisions.get(post.id))) apply(post);
      else if (settings.enabled && settings.hasApiKey && !queued.has(post.id)) {
        queued.add(post.id);
        waiting.push(post);
      }
    }
    if (waiting.length && !flushTimer && !flushing) flushTimer = setTimeout(flush, 150);
  }

  async function loadSettings() {
    const response = await ext.runtime.sendMessage({ type: "doom:get-settings" });
    if (response?.ok) {
      // A different model or set of questions means different scores: ask again.
      const judged = (value) => `${value.provider}|${value.model}|${value.kinds.join(",")}`;
      if (judged(response) !== judged(settings)) {
        decisions.clear();
        queued.clear();
        reported.clear();
      }
      settings = response;
    }
    // Settings may have changed the threshold or mode: re-apply to everything.
    document.querySelectorAll(`[${MARKED}]`).forEach((element) => {
      element.removeAttribute(MARKED);
      element.removeAttribute(HIDDEN);
    });
    document.querySelectorAll(`hr[${HIDDEN}]`).forEach((element) => element.removeAttribute(HIDDEN));
    document.querySelectorAll(".doom-marker").forEach((element) => element.remove());
    scoreHidden.clear();
    scan();
  }

  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (["apiKeys", "provider", "model", "enabled", "hideDoom", "hideAntis", "hideThreshold", "hideMode", "hideZeroScore", "subreddits"].some((key) => key in changes)) void loadSettings();
  });

  let scanTimer = null;
  new MutationObserver(() => {
    if (!scanTimer) scanTimer = setTimeout(() => { scanTimer = null; scan(); }, 200);
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["score", "data-score"] });

  void loadSettings();
})();
