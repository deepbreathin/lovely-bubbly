// Providers, models and the questions, shared by background, popup and the Node eval.
// TypeSafe (Jev), OpenRouter's decisions endpoint and Liquid AI (d1.2) all implement the
// System One API, so the request and response are the same; only the endpoint, key and
// model id differ. OpenRouter keeps decision models out of its normal model list.
(function (root) {
  const PROVIDERS = {
    typesafe: {
      label: "TypeSafe",
      endpoint: "https://api.typesafe.ai/v1/systemone",
      models: [
        { id: "jev-latest", label: "Jev (latest)" },
        { id: "jev-preview", label: "Jev preview" }
      ],
      keyUrl: "https://typesafe.ai"
    },
    openrouter: {
      label: "OpenRouter",
      endpoint: "https://openrouter.ai/api/alpha/decisions",
      models: [
        { id: "liquid/d1.2", label: "Liquid d1.2 ($0.02 / M input)" },
        { id: "liquid/d1.2-ultra", label: "Liquid d1.2-ultra ($0.042 / M input)" }
      ],
      keyUrl: "https://openrouter.ai/settings/keys"
    },
    liquid: {
      label: "Liquid AI (direct)",
      endpoint: "https://api.liquid.ai/decisions/v1/systemone",
      models: [
        { id: "d1.2", label: "d1.2 ($0.02 / M input)" },
        { id: "d1.2-ultra", label: "d1.2-ultra ($0.042 / M input)" }
      ],
      keyUrl: "https://console.liquid.ai/dashboard/api-keys"
    }
  };

  const CONTEXT = "It was posted in r/accelerate, a community for people who are enthusiastic about AI and faster progress. This reader wants posts about things people are excited about, curious about, or in awe of, not negativity or smugness. The post has a title and, when Reddit shows it, the start of its body text.";

  const QUESTIONS = {
    doom: {
      label: "Negative",
      build: (index) => ({
        type: "noul",
        instructions: `Is the Reddit post posts[${index}] negative about AI or progress? ${CONTEXT}`,
        criteria: {
          true: "Yes if the post itself expresses or pushes negativity: pessimism, fear, or doom about AI or technology, predicted catastrophe, job-loss dread, 'AI is overhyped / a bubble / plateauing / will fail' framing, claims that AI is bad for people or society, calls to slow down or stop, complaining or venting, outrage, or a despairing or cynical tone about the future.",
          false: "No for excited, curious, or hopeful posts, neutral news, releases, benchmarks, research, sincere questions, and problems framed as things to solve. Judge the post's own stance, not whether its topic is serious. Mocking or rebutting doomers is judged by the other question, not this one."
        }
      })
    },
    antis: {
      label: "Smug or about antis",
      build: (index) => ({
        type: "noul",
        instructions: `Is the Reddit post posts[${index}] smug, or mainly about antis: people or groups who oppose AI, such as anti-AI commenters, doomers, decels, AI critics, anti-AI artists, protesters, anti-AI politicians and campaigns, or well-known critics referred to by name (for example Eliezer Yudkowsky or Gary Marcus)? ${CONTEXT}`,
        criteria: {
          true: "Yes if the post is smug, sneering, gloating, or point-scoring ('told you so', 'cope', 'they're seething'), or if opponents of AI, or what they said or did, are a main subject, whatever the stance: mocking, dunking on, rebutting, complaining about, or reporting on them, or sharing their posts or arguments.",
          false: "No for sincere posts: joy, excitement, wonder, gratitude, moving personal stories, projects people built, hopes and predictions, news, and questions are not smug, however enthusiastic. No if the post is about AI, technology, research, products, the economy, or the future itself without centring on AI's opponents. A passing mention of critics is not enough. Neutral news, polls, and policy are no unless framed around the people opposing AI."
        }
      })
    }
  };

  const MAX_BODY_CHARS = 500;

  // posts: [{ title, body }]; pairs: [{ titleIndex, kind }]; answer ids are `${kind}${titleIndex}`.
  function buildRequest(posts, pairs, model) {
    return {
      state: {
        posts: posts.map((post) => {
          const title = typeof post === "string" ? post : post.title;
          const body = typeof post === "string" ? "" : String(post.body || "").slice(0, MAX_BODY_CHARS);
          return body ? { title, body } : { title };
        })
      },
      model,
      questions: Object.fromEntries(pairs.map(({ titleIndex, kind }) => [`${kind}${titleIndex}`, QUESTIONS[kind].build(titleIndex)]))
    };
  }

  // New installs use OpenRouter + d1.2; a 0.1 install (TypeSafe key, no provider saved) stays on TypeSafe.
  function defaultProvider(saved) {
    if (PROVIDERS[saved.provider]) return saved.provider;
    return saved.apiKey || saved.apiKeys?.typesafe ? "typesafe" : "openrouter";
  }

  const api = { PROVIDERS, defaultProvider, QUESTIONS, buildRequest, MAX_BODY_CHARS, CACHE_VERSION: "post-v3" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DoomQuestion = api;
})(this);
