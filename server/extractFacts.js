// Step ② EXTRACT — ask the AI to list facts from the fetched pages, each tied to its source.
// The AI lists and labels the facts; plain code then checks every one against the page it
// claims to come from, and throws out any it cannot trust.

import { askLLM } from "./llm.js";
import { extractPrompt } from "./prompts.js";
import { numbersIn, sharedShare } from "./text.js";

// ---- Settings ----
const MAX_FACTS = 40; // keep at most this many facts
const MIN_FACT_CHARS = 15; // shorter than this is not a useful fact
const FEW_FACTS = 15; // if the AI returns fewer facts than this, ask once more and keep the bigger list
const MIN_FACT_OVERLAP = 0.7; // at least this share of a fact's key words must be on its source page
const LABEL_WORDS = "customer review says"; // words the AI is told to add to a testimonial; they need not be on the page

// The kinds of fact. The writer treats them differently (see prompts.js):
// a slogan is never used; a testimonial may be used only as a clearly marked customer review.
export const FACT_TYPES = ["product", "sourcing", "price", "company", "testimonial", "slogan"];

// Asks the AI for facts once, then checks each fact with plain code.
// Returns { facts, dropped }.
async function askForFacts(brand, question, goodSources) {
  const result = await askLLM(extractPrompt(brand, question, goodSources));
  const rawFacts = Array.isArray(result.facts) ? result.facts : [];

  // The text of each page (with its title), by source id.
  const textById = {};
  for (const s of goodSources) {
    textById[s.id] = `${s.title} ${s.text}`;
  }

  const facts = [];
  const dropped = [];
  const seen = new Set();

  for (const item of rawFacts) {
    const source = String(item.source || "").trim();
    const fact = String(item.fact || "").trim();
    const type = FACT_TYPES.includes(item.type) ? item.type : "company";

    if (fact.length < MIN_FACT_CHARS) continue; // empty or too short to be a fact
    if (seen.has(fact.toLowerCase())) continue; // the same fact twice
    seen.add(fact.toLowerCase());

    const pageText = textById[source];

    if (!pageText) {
      dropped.push({ fact, reason: "It points to a source that does not exist." });
    } else if (type === "slogan") {
      dropped.push({ fact, reason: "It is a slogan, not a checkable fact." });
    } else if (!numbersIn(fact).every((number) => numbersIn(pageText).includes(number))) {
      dropped.push({ fact, reason: `It has a number that is not on the ${source} page.` });
    } else if (sharedShare(fact, `${pageText} ${brand} ${LABEL_WORDS}`) < MIN_FACT_OVERLAP) {
      dropped.push({ fact, reason: `Most of its words are not on the ${source} page.` });
    } else {
      facts.push({ source, type, fact });
    }
  }

  // Give each surviving fact an id: F1, F2, F3… The writer cites these ids.
  const numbered = facts.slice(0, MAX_FACTS).map((fact, i) => ({ id: `F${i + 1}`, ...fact }));
  return { facts: numbered, dropped };
}

// Takes the fetched sources and returns { facts, dropped }.
// - facts:   [{ id: "F1", source: "S1", type: "sourcing", fact: "..." }] that passed the checks
// - dropped: [{ fact, reason }] that the code refused, so the user can see them
export async function extractFacts(brand, question, sources) {
  const goodSources = sources.filter((s) => s.ok);
  if (goodSources.length === 0) {
    throw new Error("None of the source URLs could be read, so there are no facts to use.");
  }

  let best = await askForFacts(brand, question, goodSources);

  // The AI sometimes stops early and returns only a handful of facts.
  // If that happens, ask one more time and keep whichever list is bigger.
  if (best.facts.length < FEW_FACTS) {
    try {
      const second = await askForFacts(brand, question, goodSources);
      if (second.facts.length > best.facts.length) best = second;
    } catch {
      // the second try failed; keep the first list
    }
  }

  if (best.facts.length === 0) {
    throw new Error("No usable facts were found in the source pages.");
  }
  return best;
}
