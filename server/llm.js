// The ONE place that talks to the AI model (Google Gemini, free tier).
// Every other file calls askLLM(prompt) and gets a JavaScript object back.

// ---- Settings ----
// Models to try, in order. If the first is busy or over its free limit, the next one is used.
// Can be replaced with GEMINI_MODEL in .env (one name, or several separated by commas).
const DEFAULT_MODELS = ["gemini-2.5-flash", "gemini-flash-lite-latest"];
const LLM_TIMEOUT_MS = 60000; // give up on one model call after 60 seconds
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

// Asks the AI a question and returns its answer as an object.
// - tries each model in the list until one answers
// - if the answer is not valid JSON, asks the same model one more time
// Throws an Error with a plain message if nothing works.
export async function askLLM(prompt) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing. Add it to the .env file.");
  }

  let lastProblem = "The AI model did not answer.";

  for (const model of getModels()) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const text = await callModel(model, prompt);
        const result = parseJson(text);
        if (result) {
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
        } else {
          lastProblem = `The AI model returned an error: ${err.message}`;
        }
        break; // this model failed; move on to the next model
      }
    }
  }

  throw new Error(lastProblem);
}
