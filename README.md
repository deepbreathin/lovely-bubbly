# Lovely Bubbly

Using the internet doesn't mean you have to soak up the extremes, or other people's
anger at your enthusiasm. Lovely Bubbly is a small browser extension that keeps
r/accelerate about excitement and wonder. A cheap AI "decision model" reads each post
(the title and the start of its text). It hides the negative ones and the smug ones,
including posts that only exist to dunk on the antis.

It works in **Brave / Chrome** and **Firefox** (desktop and Android). You bring your own
API key.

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
