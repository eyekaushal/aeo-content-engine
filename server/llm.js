// The ONE place that talks to AI models.
// Every other file calls askLLM(prompt) and gets a JavaScript object back.
//
// Free AI services are unreliable: each model has small per-minute and daily limits, and
// models are often "busy". One company's models also tend to fail together. So this file is
// a small ROUTER across several companies ("providers"):
//   1. It has one list of models from different providers, in the order to try them.
//   2. When a model fails, it works out how long that model should REST (the error usually
//      says how long) and remembers it, so the next call skips that model at once.
//   3. It tries every model that is not resting. If none answers and one will be ready
//      again within a few seconds, it waits and goes round again.
//   4. If nothing works, the error message says what really happened to each model.

// ---- Settings ----

// The providers. Each needs its own free key in .env; a provider with no key is simply skipped.
// "style" says which request format the provider uses (see callGemini and callChat below).
const PROVIDERS = {
  gemini: {
    label: "Google Gemini",
    keyName: "GEMINI_API_KEY",
    style: "gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/models",
  },
  groq: {
    label: "Groq",
    keyName: "GROQ_API_KEY",
    style: "chat",
    url: "https://api.groq.com/openai/v1/chat/completions",
  },
  openrouter: {
    label: "OpenRouter",
    keyName: "OPENROUTER_API_KEY",
    style: "chat",
    url: "https://openrouter.ai/api/v1/chat/completions",
  },
};

// The models to try, in order, written as "provider:model".
// The order mixes providers on purpose: if one provider is over its limit, the very next
// try goes to a different company instead of to a sister model with the same problem.
// Models that were slow or often busy in testing are at the end.
// Can be replaced with LLM_MODELS in .env (same format, separated by commas).
const DEFAULT_MODELS = [
  "gemini:gemini-2.5-flash",
  "groq:openai/gpt-oss-120b",
  "gemini:gemini-3.5-flash-lite",
  "openrouter:google/gemma-4-31b-it:free",
  "groq:qwen/qwen3.8-27b",
  "gemini:gemini-3.1-flash-lite",
  "openrouter:nvidia/nemotron-3.5-super-vl:free",
  "groq:openai/gpt-oss-20b",
  "gemini:gemini-3.1-flash-lite-preview",
  "openrouter:google/gemma-4-26b-a4b-it:free",
  "gemini:gemini-3.5-flash",
  "gemini:gemini-3-flash-preview",
  "gemini:gemini-3.8-flash",
  "gemini:gemini-3.7-flash",
];

const LLM_TIMEOUT_MS = 40000; // give up on one model call after 40 seconds
const TOTAL_TIME_MS = 85000; // give up on the whole question after this long (the browser is waiting)
const MAX_ROUNDS = 4; // how many times to go through the whole list
const MAX_WAIT_MS = 20000; // wait at most this long for a resting model before going round again

// How long a model rests after each kind of failure.
const BUSY_REST_MS = 8000; // "busy" is usually over in a few seconds
const MINUTE_LIMIT_REST_MS = 60000; // per-minute limit reached and the error does not say how long to wait
const DAY_LIMIT_REST_MS = 60 * 60 * 1000; // daily limit used up and the error does not say how long to wait
const SLOW_REST_MS = 5 * 60 * 1000; // the model did not answer in time (a slow model costs 40 seconds, so avoid it for a while)
const BROKEN_REST_MS = 60 * 60 * 1000; // the model is gone or refuses our settings

// Google refuses calls from some server addresses with "User location is not supported".
// A hosted server sends each new connection out through one of several addresses, and only
// some are refused, so the same call often works on another connection. Try this many times.
const LOCATION_TRIES = 6;
const LOCATION_WAIT_MS = 700; // pause between those tries
const TEMPERATURE = 0.2; // low = stick to the facts, less "creative"
const THINKING_BUDGET = 1024; // Gemini only: how much the model may "think" before answering; small = faster

// The router's memory: "provider:model" → { until: time in ms when it may be used again, why: plain reason }.
// Kept in memory only, so it starts empty when the server restarts.
const resting = new Map();

// Turns "groq:openai/gpt-oss-120b" into { id, provider: "groq", model: "openai/gpt-oss-120b" }.
// Only the FIRST colon separates the provider; model names may contain colons themselves.
// Returns null if the text is not in that form or the provider is unknown.
export function parseRoute(text) {
  const id = text.trim();
  const colon = id.indexOf(":");
  if (colon < 1) return null;
  const provider = id.slice(0, colon);
  const model = id.slice(colon + 1);
  if (!PROVIDERS[provider] || !model) return null;
  return { id, provider, model };
}

// Returns the models to try, in order, leaving out providers that have no key in .env.
function getRoutes() {
  const fromEnv = (process.env.LLM_MODELS || "").split(",").filter((item) => item.trim());
  const names = fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS;
  return names
    .map(parseRoute)
    .filter((route) => route && process.env[PROVIDERS[route.provider].keyName]);
}

// Pauses for the given number of milliseconds.
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Makes the web request to a provider and returns the JSON it sends back.
// Throws an error that has a .status number (and .retryAfterMs if the provider gave one) when it refuses.
async function postJson(url, headers, body, timeoutMs) {
  const response = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      Connection: "close", // use a fresh connection for every call (see LOCATION_TRIES above)
      ...headers,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));

  // Some providers answer "200 OK" but put an error inside the body, so check both.
  if (!response.ok || data.error) {
    const error = new Error(data.error?.message || "The model returned an error.");
    error.status = response.ok ? Number(data.error?.code) || 500 : response.status;
    const retryAfter = Number(response.headers.get("retry-after")); // seconds to wait, if the provider says
    if (retryAfter > 0) error.retryAfterMs = retryAfter * 1000;
    throw error;
  }
  return data;
}

// Request format 1: Google Gemini. Returns the text of the model's answer.
async function callGemini(route, prompt, timeoutMs) {
  const provider = PROVIDERS[route.provider];
  const data = await postJson(
    `${provider.url}/${route.model}:generateContent`,
    { "x-goog-api-key": process.env[provider.keyName] },
    {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json", // ask the model to answer in JSON only
        temperature: TEMPERATURE,
        thinkingConfig: { thinkingBudget: THINKING_BUDGET },
      },
    },
    timeoutMs,
  );
  const parts = data.candidates?.[0]?.content?.parts || [];
  return parts.map((part) => part.text || "").join("");
}

// Request format 2: the "chat completions" format that Groq, OpenRouter and many others share.
// Returns the text of the model's answer.
async function callChat(route, prompt, timeoutMs) {
  const provider = PROVIDERS[route.provider];
  const data = await postJson(
    provider.url,
    { Authorization: `Bearer ${process.env[provider.keyName]}` },
    {
      model: route.model,
      messages: [{ role: "user", content: prompt }],
      temperature: TEMPERATURE,
      response_format: { type: "json_object" }, // ask the model to answer in JSON only
    },
    timeoutMs,
  );
  return data.choices?.[0]?.message?.content || "";
}

// Sends the prompt to one model in its provider's format and returns the text of its answer.
function callModel(route, prompt, timeoutMs) {
  const style = PROVIDERS[route.provider].style;
  return style === "gemini" ? callGemini(route, prompt, timeoutMs) : callChat(route, prompt, timeoutMs);
}

// Turns the model's text into an object. Returns null if it is not valid JSON.
function parseJson(text) {
  try {
    // Some models wrap JSON in ```json ... ``` fences; remove them first.
    const cleaned = text.trim().replace(/^```(json)?/, "").replace(/```$/, "").trim();
    const result = JSON.parse(cleaned);
    return result && typeof result === "object" ? result : null;
  } catch {
    return null;
  }
}

// True if the error is Google refusing the server's address (not the request itself).
function isLocationError(err) {
  return /location is not supported/i.test(err.message || "");
}

// Sends the prompt to one model. If the provider refuses the server's address, it tries again
// on a new connection, up to LOCATION_TRIES times. Any other error is passed straight on.
async function callModelFromAnyAddress(route, prompt, timeoutMs) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callModel(route, prompt, timeoutMs);
    } catch (err) {
      if (!isLocationError(err) || attempt >= LOCATION_TRIES) throw err;
      console.log(`${route.id}: this server's address was refused (try ${attempt} of ${LOCATION_TRIES}); trying again`);
      await wait(LOCATION_WAIT_MS);
    }
  }
}

// A "limit reached" message usually says how long to wait, for example
// "Please retry in 22h2m5.6s." (Google) or "Please try again in 7.66s." (Groq).
// Returns that time in milliseconds, or null if the message does not say.
export function retryDelayMs(message) {
  const match = /(?:retry|try again) in\s+(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/i.exec(message || "");
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return Math.ceil((hours * 3600 + minutes * 60 + seconds) * 1000);
}

// Looks at one failure and decides how long the model should rest and how to describe it.
// Returns { restMs, why }. It changes nothing itself, so it is easy to test.
export function judgeFailure(err) {
  const message = err.message || "";

  if (isLocationError(err)) {
    return { restMs: 0, why: "this server's network address was refused" };
  }
  if (err.status === 429) {
    const isDaily = /per[- ]day|\bRPD\b|\bTPD\b|daily/i.test(message);
    const told = retryDelayMs(message) ?? err.retryAfterMs ?? null;
    const fallback = isDaily ? DAY_LIMIT_REST_MS : MINUTE_LIMIT_REST_MS;
    return {
      restMs: (told ?? fallback) + 1000, // one extra second to be safe
      why: isDaily ? "free daily limit used up" : "free per-minute limit reached",
    };
  }
  if (err.status === 413) {
    return { restMs: 0, why: "the source pages are too long for this free model" };
  }
  if (err.status === 500 || err.status === 502 || err.status === 503) {
    return { restMs: BUSY_REST_MS, why: "busy at the provider's end" };
  }
  if (err.name === "TimeoutError" || err.name === "AbortError") {
    return { restMs: SLOW_REST_MS, why: "took too long to answer" };
  }
  if (err.status === 400 && /json/i.test(message)) {
    return { restMs: 0, why: "answered in a broken format" }; // the provider itself rejected the model's JSON
  }
  if (err.status === 404 || err.status === 400) {
    return { restMs: BROKEN_REST_MS, why: "not available with this key" };
  }
  if (err.status === 401 || err.status === 403) {
    return { restMs: BROKEN_REST_MS, why: "the API key was rejected" };
  }
  return { restMs: 0, why: message || "unknown error" };
}

// Asks one model, allowing one more try if its answer is not valid JSON.
// Returns the answer as an object. Throws if the model fails.
async function askModel(route, prompt, deadline) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const timeoutMs = Math.max(1000, Math.min(LLM_TIMEOUT_MS, deadline - Date.now()));
    const result = parseJson(await callModelFromAnyAddress(route, prompt, timeoutMs));
    if (result) return result;
  }
  throw new Error("answered in a broken format");
}

// Builds the final error message from what happened to each model, for example:
// "No free AI model could answer right now (3 models: free daily limit used up; 2 models: busy at the provider's end)."
function summary(problems) {
  const groups = new Map(); // reason → how many models
  for (const why of problems.values()) {
    groups.set(why, (groups.get(why) || 0) + 1);
  }
  const parts = [...groups].map(([why, count]) => `${count} model${count > 1 ? "s" : ""}: ${why}`);
  return `No free AI model could answer right now (${parts.join("; ")}). Please try again in a minute.`;
}

// Asks the AI a question and returns its answer as an object.
// Goes through the model list as described at the top of this file.
// Throws an Error with a plain message if nothing works.
export async function askLLM(prompt) {
  const routes = getRoutes();
  if (routes.length === 0) {
    throw new Error("No AI key was found. Add GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY to the .env file.");
  }

  const deadline = Date.now() + TOTAL_TIME_MS;
  const problems = new Map(); // "provider:model" → the latest reason it failed (for the error message)

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    for (const route of routes) {
      const rest = resting.get(route.id);
      if (rest && rest.until > Date.now()) {
        problems.set(route.id, rest.why); // still resting: skip it without calling the provider
        continue;
      }
      if (deadline - Date.now() < 3000) break; // no time left for another call

      try {
        const result = await askModel(route, prompt, deadline);
        resting.delete(route.id);
        console.log(`AI answered using ${route.id}`); // shows in the server log which model was used
        return result;
      } catch (err) {
        const { restMs, why } = judgeFailure(err);
        problems.set(route.id, why);
        if (restMs > 0) resting.set(route.id, { until: Date.now() + restMs, why });
        console.log(`${route.id} failed: ${why}${restMs > 0 ? ` (resting ${Math.round(restMs / 1000)}s)` : ""}`);
      }
    }

    // Nobody answered this round. Find the model that will be ready soonest.
    // If that is only a few seconds away (and we still have time), wait for it and go round again.
    const wakeTimes = routes.map((route) => resting.get(route.id)?.until || 0);
    const waitMs = Math.max(0, Math.min(...wakeTimes) - Date.now());
    if (waitMs > MAX_WAIT_MS || Date.now() + waitMs > deadline - 3000) break;
    await wait(waitMs + 200);
  }

  throw new Error(summary(problems));
}

// Shows which providers have a key, and which models are resting right now and why,
// so the router's state can be seen (at /api/health).
export function modelStatus() {
  const providers = {};
  for (const provider of Object.values(PROVIDERS)) {
    providers[provider.label] = process.env[provider.keyName] ? "key found" : "no key (skipped)";
  }

  const models = getRoutes().map((route) => {
    const rest = resting.get(route.id);
    const isResting = Boolean(rest && rest.until > Date.now());
    return {
      model: route.id,
      ready: !isResting,
      ...(isResting ? { why: rest.why, readyInSeconds: Math.round((rest.until - Date.now()) / 1000) } : {}),
    };
  });

  return { providers, models };
}
