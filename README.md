# Lovely Bubbly

**Never see another doom post or anti-dunk on r/accelerate again.**

Lovely Bubbly is a tiny browser extension. A cheap AI "decision model" reads every
post (the title and the start of the text) and quietly removes the negative ones and
the smug ones, including the posts that only exist to dunk on the antis.

- **Costs almost nothing.** Reading 1,000 posts costs about 1 cent. Put a couple of
  dollars on an [OpenRouter](https://openrouter.ai/settings/keys) key and it will last
  ages.
- **All you need is that key.** Paste it in and you're done.
- **Your choice of how gone is gone.** Remove flagged posts completely, collapse them to
  a one-line "hidden" stub, or just tag them in orange so you can check its judgement.
- **Make it yours.** The rules are a few sentences of plain English. Ask your own AI to
  change them for any subreddit or pet hate. It's not hard.
- **Downvoted posts go too, everywhere on Reddit.** Anything at 0 upvotes or fewer is
  hidden for free, on any subreddit, without asking the AI. Untick it if you'd rather see them.
- **It's not perfect.** Now and then a fine post gets caught. That's a trade I'll take
  to never scroll past a load of crap again.

Works in **Brave / Chrome** and isn't live for **Firefox** (desktop and Android).  Will make an android version and update if people are interested but also I think people will make their own versions to their taste. If anyone see's this! :D 
 
| Tag only mode: what it would hide | Remove mode: what you see |
| --- | --- |
| <img src="docs/tagged.png" alt="Feed with flagged posts outlined in orange" width="400"> | <img src="docs/filtered.png" alt="The same feed with flagged posts gone" width="400"> |

## What gets hidden

| Hidden | Why |
| --- | --- |
| "The AI bubble is about to pop and it's going to be ugly" | Negative |
| "Am I the only one who feels depressed about where AI is taking us?" | Negative |
| "Thoughts on the new jobs report?" *(body: "Honestly it's grim…")* | Negative (from the body) |
| "Told you so. Every 'AI is a fad' guy is real quiet now" | Smug |
| "The antis over at r/ArtistHate are melting down again lol" | About antis |
| "Doomers keep predicting the plateau and it keeps not happening" | About antis |

| Kept |
| --- |
| "New paper: AI system discovers a novel antibiotic class" |
| "This made me tear up: an AI-tuned exoskeleton helped my dad walk again" |
| "My weekend project" *(a robot arm that folded a towel)* |
| "How do we make sure the transition to a post-labor economy goes smoothly?" |

A test of 37 posts like these got 36 right with Liquid's `d1.2` model. The one miss
was a neutral news title about a survey showing people worry about AI and jobs.

## Set up (2 minutes)

> **Don't want to trust my build?** Hand [BUILD-IT-YOURSELF.md](BUILD-IT-YOURSELF.md) to
> your own AI. It's the full spec, including the exact questions, and your AI can build
> its own copy from scratch, which you can read before installing.

1. Get an [OpenRouter](https://openrouter.ai/settings/keys) key and add a few dollars
   of credit. This is the default provider; TypeSafe and Liquid AI keys work too.
2. Download the latest build from [Releases](https://github.com/deepbreathin/lovely-bubbly/releases/latest).
   - **Brave / Chrome:** unzip the `-chromium.zip`. Open `brave://extensions` (or
     `chrome://extensions`), turn on Developer mode, click **Load unpacked**, and pick
     the unzipped folder.
   - **Firefox desktop:** open `about:debugging` → This Firefox → **Load Temporary
     Add-on** and pick the `.xpi`.
   - **Firefox Android:** it only installs add-ons signed by Mozilla. Sign the `.xpi`
     at [addons.mozilla.org](https://addons.mozilla.org/developer/) as unlisted, then
     install it from file (Settings → About Firefox → tap the logo 5 times).
3. Open the extension, paste your key and save. To see what it *would* hide before
   trusting it, set **Flagged posts** to **Tag only**. Flagged posts then get an
   orange outline instead of disappearing.

   <img src="docs/settings.png" alt="Settings popup" width="320">

**Cost:** about $0.0000125 per post with `d1.2`, so 1,000 posts cost about 1 cent.
Each post is scored once and then cached.

**Privacy:** post titles and the start of the post text go to the provider you pick.
Your key and settings stay in your browser. Nothing else is collected.

## Make it your own bubble

Everything the AI is asked is in plain English in [`question.js`](question.js)
(`QUESTIONS`). The subreddit list is a setting. Hand this repo to your own AI
assistant and ask it something like:

> In `question.js`, change the questions so the filter hides posts that are
> [your thing], for the subreddits [list]. Keep the same structure. Then run
> `node eval/eval.js openrouter liquid/d1.2 0.7` with my key in
> `OPENROUTER_API_KEY`, and add test cases for what I want hidden and kept.

Other ideas: point it at other subreddits, or keep hiding the doom but let the
dunking through (there's a checkbox for each).

## For developers

- `question.js`: providers, models and the two questions (Noul yes/no probabilities,
  [System One API](https://docs.typesafe.ai)).
- `content.js`: finds posts (new Reddit `<shreddit-post>`, old Reddit `.thing.link`)
  and hides or tags them.
- `background.js`: batching, cache and the API call.
- `eval/eval.js`: the live test set.
- `test/fixture.html`: an offline mock of Reddit's markup.
- `./build.sh`: builds the Firefox `.xpi`, an unpacked `dist/brave/` folder, and a
  Chromium zip.

If posts stop being caught, Reddit has probably changed its markup. Check `readPost`
in `content.js`.

MIT licensed.
