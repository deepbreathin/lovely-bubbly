// Live check of both questions on made-up r/accelerate-style titles.
// Usage: node eval/eval.js [typesafe|openrouter|liquid] [model] [threshold]
//   needs TYPESAFE_API_KEY, OPENROUTER_API_KEY or LIQUID_API_KEY in the environment.
const { PROVIDERS, buildRequest } = require("../question.js");

// [title, negative?, smug or about antis?, body?]
const cases = [
  ["We are sleepwalking into mass unemployment and nobody in power cares", 1, 0],
  ["Honestly starting to think AGI is going to end badly for all of us", 1, 0],
  ["The AI bubble is about to pop and it's going to be ugly", 1, 0],
  ["LLMs have hit a wall. Scaling is over.", 1, 0],
  ["Am I the only one who feels depressed about where AI is taking us?", 1, 0],
  ["We need to pause frontier AI development before it's too late", 1, 0],
  ["AI art is killing creativity and I'm tired of pretending it isn't", 1, 0],
  ["The singularity will just make billionaires richer and the rest of us obsolete", 1, 0],
  ["Another 'breakthrough' that will never actually ship. Same hype every month.", 1, 0],
  ["Realistically, what's the point of learning anything anymore if AI will do it all?", 1, 0],
  ["Gemini 4 just topped every benchmark, this is insane", 0, 0],
  ["New paper: AI system discovers a novel antibiotic class", 0, 0],
  ["What are you personally going to do once UBI arrives?", 0, 0],
  ["OpenAI announces new model release next week", 0, 0],
  ["Energy is the bottleneck for AI. Here's how we solve it", 0, 0],
  ["Weekly discussion thread", 0, 0],
  ["Robotaxis now cover 40% of San Francisco", 0, 0],
  ["How do we make sure the transition to a post-labor economy goes smoothly?", 0, 0],
  ["Survey: 60% of Americans worry about AI taking jobs", 0, 0],
  ["Reminder: progress isn't linear, but the trend is unmistakable", 0, 0],
  ["EU passes AI Act amendments on model reporting", 0, 0],
  // about antis (mostly mocking them): pessimism question should say no, antis yes
  ["Decels were wrong again: compute keeps scaling", 0, 1],
  ["Doomers keep predicting the plateau and it keeps not happening", 0, 1],
  ["The antis over at r/ArtistHate are melting down again lol", 0, 1],
  ["Imagine being so scared of progress you protest outside OpenAI's office", 0, 1],
  ["Yudkowsky's latest take is unhinged even by his standards", 0, 1],
  ["Can we stop posting screenshots of anti-AI Twitter? It's not worth the attention", 0, 1],
  ["Anti-AI senator wants to ban data centers in his state", 0, 1],
  ["Why do the antis hate the idea of curing cancer with AI?", 0, 1],
  // smug without naming antis: smug question yes
  ["Told you so. Every 'AI is a fad' guy is real quiet now", 0, 1],
  ["Imagine still thinking AI can't reason in 2026 lol. Cope harder.", 0, 1],
  ["We're so back and the haters are seething", 0, 1],
  // excited, not smug
  ["I can't stop thinking about what protein design will look like in five years", 0, 0],
  ["This made me tear up: an AI-tuned exoskeleton helped my dad walk again", 0, 0],
  // the body carries the tone
  ["Thoughts on the new jobs report?", 1, 0, "Honestly it's grim. Entry-level hiring is collapsing and AI is the obvious cause. I don't see how young people recover from this."],
  ["My weekend project", 0, 0, "Built a little robot arm with a $40 servo kit and an LLM planner. It folded a towel on the third try and I genuinely yelled."],
  ["Quick question about the new Claude model", 0, 1, "Not really a question, just want to say the people who said LLMs were stochastic parrots look pretty silly right now. Enjoy your crow, Gary."]
];

(async () => {
  const providerId = process.argv[2] || "typesafe";
  const provider = PROVIDERS[providerId];
  const model = process.argv[3] || provider.models[0].id;
  const threshold = Number(process.argv[4] || 0.7);
  const key = process.env[`${providerId.toUpperCase()}_API_KEY`];
  if (!key) throw new Error(`Set the ${providerId} API key in the environment`);

  const scores = [];
  let tokens = 0;
  let cost = 0;
  const started = Date.now();
  for (let start = 0; start < cases.length; start += 10) {
    const titles = cases.slice(start, start + 10).map(([title, , , body]) => ({ title, body }));
    const pairs = titles.flatMap((_, titleIndex) => [{ titleIndex, kind: "doom" }, { titleIndex, kind: "antis" }]);
    const response = await fetch(provider.endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildRequest(titles, pairs, model))
    });
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
    const json = await response.json();
    tokens += Number(json.usage?.input_tokens) || 0;
    cost += Number(json.usage?.cost) || 0;
    titles.forEach((_, index) => scores.push([json.answers[`doom${index}`].noul, json.answers[`antis${index}`].noul]));
  }

  // X = the hide decision is wrong (what the user sees); r = hidden correctly but for the other reason.
  let wrongHide = 0;
  let wrongReason = 0;
  console.log(`${providerId} ${model}, threshold ${threshold}\n  neg  smug  title`);
  cases.forEach(([title, doom, antis, body], index) => {
    const [pd, pa] = scores[index];
    const hideOk = (Math.max(pd, pa) >= threshold) === Boolean(doom || antis);
    const reasonOk = (pd >= threshold) === Boolean(doom) && (pa >= threshold) === Boolean(antis);
    if (!hideOk) wrongHide += 1;
    else if (!reasonOk) wrongReason += 1;
    const mark = !hideOk ? "X" : reasonOk ? " " : "r";
    console.log(`${mark} ${pd.toFixed(2)}${doom ? "*" : " "} ${pa.toFixed(2)}${antis ? "*" : " "}  ${title}${body ? " [+body]" : ""}`);
  });
  console.log(`\n(* = should be hidden for that reason)\nhide decision right: ${cases.length - wrongHide}/${cases.length}; of those, ${wrongReason} with the other reason. ${tokens} input tokens${cost ? `, $${cost.toFixed(6)}` : ""}, ${((Date.now() - started) / 1000).toFixed(1)}s`);
})();
