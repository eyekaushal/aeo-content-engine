// The ONE place that talks to the AI model (Google Gemini, free tier).
// Every other file calls askLLM(prompt) and gets a JavaScript object back.

// ---- Settings ----
// Models to try, in order. If one is busy or over its free limit, the next one is used.
// Each free model has its own daily limit (gemini-2.5-flash: only 20 requests a day),
// so a longer list means the tool keeps working when one model runs out.
// Can be replaced with GEMINI_MODEL in .env (one name, or several separated by commas).
const DEFAULT_MODELS = ["gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.5-flash"];
const LLM_TIMEOUT_MS = 40000; // give up on one model call after 40 seconds
const BUSY_WAIT_MS = 2500; // if a model says it is busy, wait this long and try it once more
// Google refuses calls from some server addresses with "User location is not supported".
// A hosted server sends each new connection out through one of several addresses, and only
// some are refused, so the same call often works on another connection. Try this many times.
const LOCATION_TRIES = 6;
const LOCATION_WAIT_MS = 700; // pause between those tries
const TEMPERATURE = 0.2; // low = stick to the facts, less "creative"
const THINKING_BUDGET = 1024; // how much the model may "think" before answering; small = faster (tested: ~8s instead of ~30s)

const API_URL = "https://generativelanguage.googleapis.com/v1beta/models";

// Returns the list of model names to try.
function getModels() {
  const fromEnv = (process.env.GEMINI_MODEL || "").split(",").map((m) => m.trim()).filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS;
}

// Sends the prompt to one model and returns the text of its answer.
// Throws an error that has a .status number when the model refuses.
async function callModel(model, prompt) {
  const response = await fetch(`${API_URL}/${model}:generateContent`, {
    method: "POST",
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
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
async function callModelFromAnyAddress(model, prompt) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callModel(model, prompt);
    } catch (err) {
      if (!isLocationError(err) || attempt >= LOCATION_TRIES) throw err;
      console.log(`${model}: Google refused this server address (try ${attempt} of ${LOCATION_TRIES}); trying again`);
      await new Promise((resolve) => setTimeout(resolve, LOCATION_WAIT_MS));
    }
  }
}

// Asks the AI a question and returns its answer as an object.
// - tries each model in the list until one answers
// - if the answer is not valid JSON, or the model says it is busy, asks the same model one more time
// Throws an Error with a plain message if nothing works.
export async function askLLM(prompt) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing. Add it to the .env file.");
  }

  let lastProblem = "The AI model did not answer.";

  for (const model of getModels()) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const text = await callModelFromAnyAddress(model, prompt);
        const result = parseJson(text);
        if (result) {
          console.log(`AI answered using ${model}`); // shows in the server log which model was used
          return result;
        }
        lastProblem = "The AI model answered in a broken format.";
        // loop again: second attempt with the same model
      } catch (err) {
        if (err.status === 429) {
          lastProblem = "The free AI limit was reached. Wait a minute and try again.";
        } else if (err.status === 503) {
          lastProblem = "The AI model is busy right now. Try again in a moment.";
        } else if (err.name === "TimeoutError") {
          lastProblem = "The AI model took too long to answer.";
        } else if (isLocationError(err)) {
          lastProblem = "Google's AI service refused this server's network address several times in a row. Please try again.";
        } else {
          lastProblem = `The AI model returned an error: ${err.message}`;
        }
        console.log(`${model} failed: ${lastProblem}`);
        // "Busy" is usually over in a few seconds, so give the same model one more chance.
        if (err.status === 503 && attempt === 1) {
          await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS));
          continue;
        }
        break; // this model failed; move on to the next model
      }
    }
  }

  throw new Error(lastProblem);
}
