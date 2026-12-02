// The ONE place that talks to the AI model (Google Gemini, free tier).
// Every other file calls askLLM(prompt) and gets a JavaScript object back.
//
// The free tier is unreliable: each model has its own small daily limit, and models are often
// "busy". So this file is a small ROUTER:
//   1. It has a list of models, best first.
//   2. When a model fails, it works out how long that model should REST (Google tells us for
//      a used-up limit) and remembers it, so the next call skips that model at once.
//   3. It tries every model that is not resting. If none answers and one will be ready
//      again within a few seconds, it waits and goes round again.
//   4. If nothing works, the error message says what really happened to each model.

// ---- Settings ----
// Models to try, in order. Each has its own free limit, so a longer list keeps the tool working.
// (Found by testing: the "flash" models allow about 20 requests a day; the "lite" models far more.)
// Can be replaced with GEMINI_MODEL in .env (one name, or several separated by commas).
const DEFAULT_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
];
const LLM_TIMEOUT_MS = 40000; // give up on one model call after 40 seconds
const TOTAL_TIME_MS = 85000; // give up on the whole question after this long (the browser is waiting)
const MAX_ROUNDS = 4; // how many times to go through the whole list
const MAX_WAIT_MS = 15000; // wait at most this long for a resting model before going round again

// How long a model rests after each kind of failure.
const BUSY_REST_MS = 8000; // "busy" (503) is usually over in a few seconds
const LIMIT_REST_MS = 60000; // "limit reached" (429) when Google does not say how long to wait
const SLOW_REST_MS = 5 * 60 * 1000; // the model did not answer in time (a slow model costs 40 seconds, so avoid it for a while)
const BROKEN_REST_MS = 60 * 60 * 1000; // the model is gone or refuses our settings (404, 400)

// Google refuses calls from some server addresses with "User location is not supported".
// A hosted server sends each new connection out through one of several addresses, and only
// some are refused, so the same call often works on another connection. Try this many times.
const LOCATION_TRIES = 6;
const LOCATION_WAIT_MS = 700; // pause between those tries
const TEMPERATURE = 0.2; // low = stick to the facts, less "creative"
const THINKING_BUDGET = 1024; // how much the model may "think" before answering; small = faster (tested: ~8s instead of ~30s)

const API_URL = "https://generativelanguage.googleapis.com/v1beta/models";

// The router's memory: model name → { until: time in ms when it may be used again, why: plain reason }.
// Kept in memory only, so it starts empty when the server restarts.
const resting = new Map();

// Returns the list of model names to try.
function getModels() {
  const fromEnv = (process.env.GEMINI_MODEL || "").split(",").map((m) => m.trim()).filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS;
}

// Pauses for the given number of milliseconds.
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Sends the prompt to one model and returns the text of its answer.
// Throws an error that has a .status number when the model refuses.
async function callModel(model, prompt, timeoutMs) {
  const response = await fetch(`${API_URL}/${model}:generateContent`, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY,
      Connection: "close", // use a fresh connection for every call (see LOCATION_TRIES above)
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json", // ask the model to answer in JSON only
        temperature: TEMPERATURE,
        thinkingConfig: { thinkingBudget: THINKING_BUDGET },
      },
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data.error?.message || "The model returned an error.");
    error.status = response.status;
    throw error;
  }

  const parts = data.candidates?.[0]?.content?.parts || [];
  return parts.map((part) => part.text || "").join("");
}

// Turns the model's text into an object. Returns null if it is not valid JSON.
function parseJson(text) {
  try {
    // Some models wrap JSON in ```json ... ``` fences; remove them first.
    const cleaned = text.trim().replace(/^```(json)?/, "").replace(/```$/, "").trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

// True if the error is Google refusing the server's address (not the request itself).
function isLocationError(err) {
  return /location is not supported/i.test(err.message || "");
}

// Sends the prompt to one model. If Google refuses the server's address, it tries again
// on a new connection, up to LOCATION_TRIES times. Any other error is passed straight on.
async function callModelFromAnyAddress(model, prompt, timeoutMs) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callModel(model, prompt, timeoutMs);
    } catch (err) {
      if (!isLocationError(err) || attempt >= LOCATION_TRIES) throw err;
      console.log(`${model}: Google refused this server address (try ${attempt} of ${LOCATION_TRIES}); trying again`);
      await wait(LOCATION_WAIT_MS);
    }
  }
}

// Google ends a "limit reached" message with how long to wait, for example
// "Please retry in 22h2m5.6s." or "Please retry in 41.3s.". Returns that time in milliseconds,
// or null if the message does not say.
export function retryDelayMs(message) {
  const match = /retry in\s+(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/i.exec(message || "");
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return Math.ceil((hours * 3600 + minutes * 60 + seconds) * 1000);
}

// Looks at one failure and decides how long the model should rest and how to describe it.
// Returns { restMs, why }. It changes nothing itself, so it is easy to test.
export function judgeFailure(err) {
  if (isLocationError(err)) {
    return { restMs: 0, why: "Google refused this server's network address" };
  }
  if (err.status === 429) {
    const told = retryDelayMs(err.message);
    const isDaily = /per day/i.test(err.message || "");
    return {
      restMs: (told ?? LIMIT_REST_MS) + 1000, // one extra second to be safe
      why: isDaily ? "free daily limit used up" : "free per-minute limit reached",
    };
  }
  if (err.status === 503 || err.status === 500) {
    return { restMs: BUSY_REST_MS, why: "busy at Google's end" };
  }
  if (err.name === "TimeoutError" || err.name === "AbortError") {
    return { restMs: SLOW_REST_MS, why: "took too long to answer" };
  }
  if (err.status === 404 || err.status === 400) {
    return { restMs: BROKEN_REST_MS, why: "not available with this key" };
  }
  if (err.status === 401 || err.status === 403) {
    return { restMs: 0, why: "Google rejected the API key" };
  }
  return { restMs: 0, why: err.message || "unknown error" };
}

// Asks one model, allowing one more try if its answer is not valid JSON.
// Returns the answer as an object. Throws if the model fails.
async function askModel(model, prompt, deadline) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const timeoutMs = Math.max(1000, Math.min(LLM_TIMEOUT_MS, deadline - Date.now()));
    const result = parseJson(await callModelFromAnyAddress(model, prompt, timeoutMs));
    if (result) return result;
  }
  throw new Error("answered in a broken format");
}

// Builds the final error message from what happened to each model, for example:
// "No free AI model could answer right now (3 models: free daily limit used up; 2 models: busy at Google's end)."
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
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing. Add it to the .env file.");
  }

  const models = getModels();
  const deadline = Date.now() + TOTAL_TIME_MS;
  const problems = new Map(); // model → the latest reason it failed (for the error message)

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    for (const model of models) {
      const rest = resting.get(model);
      if (rest && rest.until > Date.now()) {
        problems.set(model, rest.why); // still resting: skip it without calling Google
        continue;
      }
      if (deadline - Date.now() < 3000) break; // no time left for another call

      try {
        const result = await askModel(model, prompt, deadline);
        resting.delete(model);
        console.log(`AI answered using ${model}`); // shows in the server log which model was used
        return result;
      } catch (err) {
        const { restMs, why } = judgeFailure(err);
        problems.set(model, why);
        if (restMs > 0) resting.set(model, { until: Date.now() + restMs, why });
        console.log(`${model} failed: ${why}${restMs > 0 ? ` (resting ${Math.round(restMs / 1000)}s)` : ""}`);
      }
    }

    // Nobody answered this round. Find the model that will be ready soonest.
    // If that is only a few seconds away (and we still have time), wait for it and go round again.
    const wakeTimes = models.map((model) => resting.get(model)?.until || 0);
    const waitMs = Math.max(0, Math.min(...wakeTimes) - Date.now());
    if (waitMs > MAX_WAIT_MS || Date.now() + waitMs > deadline - 3000) break;
    await wait(waitMs + 200);
  }

  throw new Error(summary(problems));
}

// Shows which models are resting right now and why, so the router's state can be seen.
export function modelStatus() {
  return getModels().map((model) => {
    const rest = resting.get(model);
    const isResting = Boolean(rest && rest.until > Date.now());
    return {
      model,
      ready: !isResting,
      ...(isResting ? { why: rest.why, readyInSeconds: Math.round((rest.until - Date.now()) / 1000) } : {}),
    };
  });
}
