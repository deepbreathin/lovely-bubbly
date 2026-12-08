# Build it yourself: agent instructions

You don't have to install anything from me. Paste this whole page into your AI coding
assistant (Claude Code, Codex, Cursor, …) and it can build its own version from scratch.
Then you can read every line before you load it. Change anything you like first, such
as the subreddits, the questions, or what happens to flagged posts.

---

## Prompt for your AI

> Build a browser extension from the spec below. Target: **[Brave/Chrome (Manifest V3) |
> Firefox desktop + Android (Manifest V2) | both]**. Use plain JavaScript and no build
> step, frameworks or third-party code. Keep the API key in extension local storage only.
> When it's done, give me step-by-step instructions to load it unpacked, and a test page
> with mock Reddit markup so I can see it working before I use a real key.

---

## Spec

### What it does

On Reddit, for posts in chosen subreddits (default `accelerate`), it sends each post's
title plus the first 500 characters of its body to a **decision model**, gets back
probabilities for two yes/no questions, and hides or tags the post if either one is at
or above a threshold (default 0.7).

### Decision model API

The API is the "System One" decision API. The request and response are the same on all
three providers; only the endpoint, key and model id differ. Send `POST` with
`Authorization: Bearer <key>` and `Content-Type: application/json`.

| Provider | Endpoint | Models |
| --- | --- | --- |
| OpenRouter (default) | `https://openrouter.ai/api/alpha/decisions` | `liquid/d1.2`, `liquid/d1.2-ultra` |
| Liquid AI | `https://api.liquid.ai/decisions/v1/systemone` | `d1.2`, `d1.2-ultra` |
| TypeSafe | `https://api.typesafe.ai/v1/systemone` | `jev-latest`, `jev-preview` |

OpenRouter's decision models aren't in its normal model list, and its
`/chat/completions` endpoint refuses them. Use the endpoint above.

Request:

```json
{
  "model": "liquid/d1.2",
  "state": { "posts": [ { "title": "…", "body": "…" } ] },
  "questions": {
    "doom0":  { "type": "noul", "instructions": "…", "criteria": { "true": "…", "false": "…" } },
    "antis0": { "type": "noul", "instructions": "…", "criteria": { "true": "…", "false": "…" } }
  }
}
```

Response: `answers.doom0.noul` and `answers.antis0.noul` are probabilities from 0 to 1.
`usage.input_tokens` and `usage.cost` are also returned. Omit `body` when it's empty.

**Send one post per request** and run requests in parallel. If several posts share a
request, the model's judgement of one bleeds into its neighbours: a happy post next to
a smug one scored 0.8 "smug" in a batch and 0.01 alone. Cost per post is the same.

### The two questions (exact wording used)

Let `CONTEXT` be:

> It was posted in r/accelerate, a community for people who are enthusiastic about AI and
> faster progress. This reader wants posts about things people are excited about, curious
> about, or in awe of, not negativity or smugness. The post has a title and, when Reddit
> shows it, the start of its body text.

**`doom` (label "Negative")**

- instructions: `Is the Reddit post posts[0] negative about AI or progress? ` + CONTEXT
- true: Yes if the post itself expresses or pushes negativity: pessimism, fear, or doom
  about AI or technology, predicted catastrophe, job-loss dread, 'AI is overhyped / a
  bubble / plateauing / will fail' framing, claims that AI is bad for people or society,
  calls to slow down or stop, complaining or venting, outrage, or a despairing or cynical
  tone about the future.
- false: No for excited, curious, or hopeful posts, neutral news, releases, benchmarks,
  research, sincere questions, and problems framed as things to solve. Judge the post's
  own stance, not whether its topic is serious. Mocking or rebutting doomers is judged by
  the other question, not this one.

**`antis` (label "Smug or about antis")**

- instructions: `Is the Reddit post posts[0] smug, or mainly about antis: people or groups
  who oppose AI, such as anti-AI commenters, doomers, decels, AI critics, anti-AI artists,
  protesters, anti-AI politicians and campaigns, or well-known critics referred to by name
  (for example Eliezer Yudkowsky or Gary Marcus)? ` + CONTEXT
- true: Yes if the post is smug, sneering, gloating, or point-scoring ('told you so',
  'cope', 'they're seething'), or if opponents of AI, or what they said or did, are a main
  subject, whatever the stance: mocking, dunking on, rebutting, complaining about, or
  reporting on them, or sharing their posts or arguments.
- false: No for sincere posts: joy, excitement, wonder, gratitude, moving personal
  stories, projects people built, hopes and predictions, news, and questions are not smug,
  however enthusiastic. No if the post is about AI, technology, research, products, the
  economy, or the future itself without centring on AI's opponents. A passing mention of
  critics is not enough. Neutral news, polls, and policy are no unless framed around the
  people opposing AI.

Rewrite these to filter anything else. They are the whole "brain" of the extension.

### Finding posts on Reddit

- **New Reddit and mobile web:** `shreddit-post` elements. Attributes:
  `subreddit-prefixed-name` (e.g. `r/accelerate`), `post-title`, `id` (e.g. `t3_abc`) and
  `permalink`. The body is in `[slot='text-body']`. Hide the parent `<article>` if there
  is one, otherwise the element itself.
- **Old Reddit:** `.thing.link` with `data-subreddit`, `data-fullname` and
  `data-permalink`. The title is `a.title` and the body is `.expando .md`.
- Collapse whitespace in titles and bodies. Skip a post whose `/comments/<id>` is in the
  current URL, because someone deliberately opened it.
- Use a `MutationObserver` for infinite scroll. Gather new posts for about 200 ms and
  send them to the background script in groups of 10.

### Zero-upvote rule (no AI)

A third setting, on by default: hide any post whose score is 0 or less, on every subreddit (not only the
chosen ones), without calling the model. Read the score from the `score` attribute on `shreddit-post`, or `data-score`
on old Reddit, and skip it if it's missing. Watch those attributes too, because a post
voted back above 0 should reappear. The reason shown is "0 upvotes or fewer", with no
percentage.

### Architecture

- **Content script** (on `*://*.reddit.com/*`): finds posts and applies the hide or tag.
  It never sees the key.
- **Background script** (MV3 service worker, or MV2 background page on Firefox): holds
  the key and makes the API calls. Host permissions are only the three API origins above
  plus Reddit.
- **Popup:** settings.
- Cross-browser: `const ext = globalThis.browser ?? globalThis.chrome`. For
  `runtime.onMessage`, call `sendResponse` and `return true`, because Chrome doesn't
  accept a returned promise.

### What happens to flagged posts (setting)

1. **Remove completely** (default): `display:none`.
2. **Hide, leaving a small line:** e.g. "Negative post hidden (93%)" with a **Show** button.
3. **Tag only:** leave the post visible, add a bold orange banner above it ("⚠ Filter
   would hide this · Smug or about antis 98%") and a thick orange outline. This is for
   checking the filter's judgement.

If both questions fire, show the reason with the higher probability.

### Settings popup

On/off switch with a "flagged today" count · a checkbox for each question · provider ·
model (plus "Other: type a model id") · API key per provider (password field, never shown
again once saved, with a "Forget key" button) · threshold slider 0.5–0.99 · mode ·
subreddits (comma-separated) · daily token cap (default 100,000; stop calling the API
once it's reached) · today's tokens and cost · a "Recently flagged" list of the last 25
titles with reason and percentage, each linking to the post. Changing the provider, model
or questions re-judges posts on screen.

### Cache and cost

Cache each probability in local storage under a SHA-256 of
`version + model + question + title + body`, so a post seen twice costs nothing.
Expect about 300 input tokens per question per post. With `d1.2` that is about $0.0000125
a post, or about 1 cent per 1,000 posts.

### Privacy

Only titles and the start of post text from the chosen subreddits leave the browser, and
only to the provider the user picked. No analytics, no remote code, no other network
calls. Store the key with `storage.local`, never `storage.sync`.

### Errors

Map 401/403 to "key rejected", 404/422 to "model not available on this provider" and 429
to "rate limited, try later". Show the error in the popup. If every request in a group
fails, leave those posts visible.

### Test it

Make a local HTML page with a few `shreddit-post` elements: some happy, some negative,
some smug about antis, plus one from another subreddit, which should be ignored. Run it
with a mocked `fetch` first, then with a real key on these:

| Should hide | Should keep |
| --- | --- |
| The AI bubble is about to pop and it's going to be ugly | New paper: AI system discovers a novel antibiotic class |
| Am I the only one who feels depressed about where AI is taking us? | This made me tear up: an AI-tuned exoskeleton helped my dad walk again |
| Told you so. Every "AI is a fad" guy is real quiet now | My weekend project: a robot arm that folded a towel |
| The anti-AI crowd on Twitter is melting down again lol | Robotaxis now cover 40% of San Francisco |
| Doomers keep predicting the plateau and it keeps not happening | Gemini 4 just topped every benchmark, this is insane |

Firefox on Android only installs add-ons signed by Mozilla. Upload the zipped folder to
[addons.mozilla.org](https://addons.mozilla.org/developer/) as **unlisted** to get a
signed `.xpi` for yourself.
