// Step ② EXTRACT — ask the AI to list facts from the fetched pages, each tied to its source.
// The AI lists the facts; plain code then checks them and throws out any it cannot trust.

import { askLLM } from "./llm.js";
import { extractPrompt } from "./prompts.js";

// ---- Settings ----
const MAX_FACTS = 40; // keep at most this many facts
const MIN_FACT_CHARS = 15; // shorter than this is not a useful fact

// Finds every number in a piece of text, e.g. "₹1,200 for 250 g" → ["1200", "250"].
function findNumbers(text) {
  const withoutCommas = text.replace(/(\d),(\d)/g, "$1$2"); // 1,200 → 1200
  return withoutCommas.match(/\d+(\.\d+)?/g) || [];
}

// True if every number in the fact also appears in the page it claims to come from.
// This is a plain-code safety net against the AI making up a number.
function numbersAreInSource(fact, sourceText) {
  const sourceNumbers = new Set(findNumbers(sourceText));
  return findNumbers(fact).every((n) => sourceNumbers.has(n));
}

// Takes the fetched sources and returns { facts, dropped }.
// - facts:   [{ source: "S1", fact: "..." }] that passed the checks
// - dropped: [{ fact, reason }] that the code refused, so the user can see them
export async function extractFacts(brand, question, sources) {
  const goodSources = sources.filter((s) => s.ok);
  if (goodSources.length === 0) {
    throw new Error("None of the source URLs could be read, so there are no facts to use.");
  }

  const result = await askLLM(extractPrompt(brand, question, goodSources));
  const rawFacts = Array.isArray(result.facts) ? result.facts : [];

  const textById = {};
  for (const s of goodSources) {
    textById[s.id] = s.text;
  }

  const facts = [];
  const dropped = [];
  const seen = new Set();

  for (const item of rawFacts) {
    const source = String(item.source || "").trim();
    const fact = String(item.fact || "").trim();

    if (fact.length < MIN_FACT_CHARS) continue; // empty or too short to be a fact
    if (seen.has(fact.toLowerCase())) continue; // the same fact twice
    seen.add(fact.toLowerCase());

    if (!textById[source]) {
      dropped.push({ fact, reason: "It points to a source that does not exist." });
    } else if (!numbersAreInSource(fact, textById[source])) {
      dropped.push({ fact, reason: `It has a number that is not on the ${source} page.` });
    } else {
      facts.push({ source, fact });
    }
  }

  if (facts.length === 0) {
    throw new Error("No usable facts were found in the source pages.");
  }

  return { facts: facts.slice(0, MAX_FACTS), dropped };
}
