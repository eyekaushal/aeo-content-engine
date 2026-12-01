// rules.js — the checker's rules. Plain code, no AI.
//
// Each rule comes from a lever in RESEARCH.md (L1–L6).
// This file has three parts:
//   1. SETTINGS  — every number and word list, in one place
//   2. RULES     — one small function per rule
//   3. RULE LIST — which rules are switched on, and what each is worth
//
// How to change things:
//   - change a number or a word      → edit part 1
//   - change what a rule is worth    → edit its weight in part 3
//   - switch a rule off              → put // in front of its line in part 3
//   - add a new rule                 → write a function in part 2, add one line in part 3
// After any change, run:  npm test
//
// Every rule function gets one `page` object (made by server/checker.js) and
// returns pass("why") or fail("why"). The page object has:
//   page.brand, page.question   what the user typed in
//   page.today                  today's date
//   page.h1s, page.h2s          heading texts
//   page.headingLevels          heading levels in page order, e.g. [1, 2, 2, 3]
//   page.intro                  the text between the H1 and the first H2
//   page.text                   all visible text of the page
//   page.sentences              the sentences in paragraphs and FAQ answers
//   page.faq                    visible FAQ pairs: [{ question, answer }]
//   page.updatedDate            the "Last updated" date, or null
//   page.schemas                JSON-LD blocks: [{ data }] (data is null if it did not parse)

// ============================================================
// PART 1 — SETTINGS
// ============================================================

// L1 answer_first
export const ANSWER_WINDOW_WORDS = 150; // the answer must appear within this many words
export const MIN_ANSWER_WORDS = 20; // an opening shorter than this is not a real answer
export const MIN_QUESTION_WORDS_IN_ANSWER = 2; // the opening must reuse this many key words from the question

// L2 claims_have_sources
export const SOURCE_TAG = /\[S\d+\]/; // what a source tag looks like: [S1], [S2]…
export const MIN_CLAIM_WORDS = 4; // sentences shorter than this are not checked
// A sentence counts as a "factual claim" if it matches any of these patterns.
export const CLAIM_PATTERNS = [
  /\d/, // any number: a year, an altitude, a weight
  /₹|Rs\.?|\$|€|£|%/, // a price or a percentage
  /\S\s+[A-Z][a-zA-Z]+/, // a name in the middle of a sentence: a place, a person, an estate, a product
];

// L3 no_vague_claims
export const HYPE_WORDS = [
  "best-in-class", "world-class", "cutting-edge", "next-gen", "next-generation",
  "revolutionary", "game-changing", "state-of-the-art", "industry-leading",
  "unmatched", "unparalleled", "unrivalled", "top-notch",
];

// L4 question_headings
export const MIN_QUESTION_HEADING_SHARE = 0.5; // at least half of the H2s must be questions
// Standard headings that are not counted, because they are not content headings.
export const IGNORED_HEADINGS = ["frequently asked questions", "faq", "faqs", "sources", "references"];

// L4 has_faq
export const MIN_FAQ_PAIRS = 3; // the FAQ needs at least this many question-and-answer pairs

// L5 has_updated_date
export const MAX_AGE_MONTHS = 12; // the "Last updated" date must be newer than this

// L6 schema_valid
export const ALLOWED_SCHEMA_TYPES = ["FAQPage", "Product", "Article"];

// Small words that are ignored when comparing the question with the answer.
const SMALL_WORDS = ["the", "a", "an", "and", "or", "for", "in", "on", "of", "to", "is", "are", "do", "does",
  "what", "which", "who", "where", "when", "why", "how", "that", "with", "from", "by", "at", "it", "its", "my", "i"];

// ============================================================
// Helpers used by the rules
// ============================================================

const pass = (reason) => ({ pass: true, reason });
const fail = (reason) => ({ pass: false, reason });

// Splits text into lowercase words: "Best Espresso?" → ["best", "espresso"]
function words(text) {
  return text.toLowerCase().match(/[a-z0-9]+/g) || [];
}

// The important words of a text (small words removed).
function keyWords(text) {
  return words(text).filter((word) => word.length > 2 && !SMALL_WORDS.includes(word));
}

// Makes two texts comparable: no source tags, no extra spaces, lowercase.
function simplify(text) {
  return text.replace(/\[S\d+\]/g, "").replace(/[^a-zA-Z0-9]+/g, " ").trim().toLowerCase();
}

// True if the sentence states something that needs a source.
export function looksLikeClaim(sentence) {
  if (words(sentence).length < MIN_CLAIM_WORDS) return false;
  return CLAIM_PATTERNS.some((pattern) => pattern.test(sentence));
}

// ============================================================
// PART 2 — RULES
// ============================================================

// L1 — the page opens with a direct answer that names the brand.
function answerFirst(page) {
  const introWords = words(page.intro);
  if (introWords.length < MIN_ANSWER_WORDS) {
    return fail(`There are only ${introWords.length} words before the first H2; an answer needs at least ${MIN_ANSWER_WORDS}.`);
  }

  const opening = introWords.slice(0, ANSWER_WINDOW_WORDS);

  const brandWord = keyWords(page.brand)[0]; // e.g. "siolim"
  if (brandWord && !opening.includes(brandWord)) {
    return fail(`The brand is not named in the first ${ANSWER_WINDOW_WORDS} words.`);
  }

  const questionWords = [...new Set(keyWords(page.question))];
  const reused = questionWords.filter((word) => opening.includes(word));
  const needed = Math.min(MIN_QUESTION_WORDS_IN_ANSWER, questionWords.length);
  if (reused.length < needed) {
    return fail(`The opening does not seem to answer the question: it reuses ${reused.length} of the question's key words, needs ${needed}.`);
  }

  return pass(`The brand and the answer appear in the first ${ANSWER_WINDOW_WORDS} words.`);
}

// L2 — every sentence that states a fact has a source tag.
// The sentences that fail are returned too, so the tool can list them.
function claimsHaveSources(page) {
  const unsourced = page.sentences.filter(
    (sentence) => looksLikeClaim(sentence) && !SOURCE_TAG.test(sentence)
  );

  if (unsourced.length > 0) {
    return { ...fail(`${unsourced.length} factual sentence(s) have no source.`), unsourced };
  }
  return { ...pass("Every factual sentence has a source."), unsourced };
}

// L3 — no hype words.
function noVagueClaims(page) {
  const text = page.text.toLowerCase();
  const found = HYPE_WORDS.filter((word) => text.includes(word));

  if (found.length > 0) {
    return fail(`Hype words found: ${found.join(", ")}.`);
  }
  return pass("No hype words.");
}

// L4 — one H1, headings in order, and enough H2s phrased as questions.
function questionHeadings(page) {
  if (page.h1s.length !== 1) {
    return fail(`The page has ${page.h1s.length} H1 headings; it needs exactly 1.`);
  }

  // Headings must not skip a level going down (for example H1 straight to H3).
  for (let i = 1; i < page.headingLevels.length; i++) {
    if (page.headingLevels[i] > page.headingLevels[i - 1] + 1) {
      return fail(`Headings skip a level (H${page.headingLevels[i - 1]} is followed by H${page.headingLevels[i]}).`);
    }
  }

  const contentH2s = page.h2s.filter((h2) => !IGNORED_HEADINGS.includes(h2.toLowerCase().trim()));
  if (contentH2s.length === 0) {
    return fail("The page has no H2 headings.");
  }

  const questions = contentH2s.filter((h2) => h2.trim().endsWith("?"));
  const share = questions.length / contentH2s.length;
  if (share < MIN_QUESTION_HEADING_SHARE) {
    return fail(`Only ${questions.length} of ${contentH2s.length} H2 headings are questions.`);
  }
  return pass(`${questions.length} of ${contentH2s.length} H2 headings are questions.`);
}

// L4 — a FAQ section with enough pairs.
function hasFaq(page) {
  if (page.faq.length < MIN_FAQ_PAIRS) {
    return fail(`The FAQ has ${page.faq.length} question(s); it needs at least ${MIN_FAQ_PAIRS}.`);
  }
  return pass(`The FAQ has ${page.faq.length} questions.`);
}

// L5 — a visible "Last updated" date that is recent.
function hasUpdatedDate(page) {
  if (!page.updatedDate) {
    return fail('No "Last updated" date was found on the page.');
  }
  if (page.updatedDate > page.today) {
    return fail('The "Last updated" date is in the future.');
  }

  const oldest = new Date(page.today);
  oldest.setMonth(oldest.getMonth() - MAX_AGE_MONTHS);
  if (page.updatedDate < oldest) {
    return fail(`The "Last updated" date is more than ${MAX_AGE_MONTHS} months old.`);
  }
  return pass(`Updated within the last ${MAX_AGE_MONTHS} months.`);
}

// L6 — the schema (JSON-LD) can be read and uses a known type.
function schemaValid(page) {
  if (page.schemas.length === 0) {
    return fail("The page has no JSON-LD schema.");
  }
  for (const schema of page.schemas) {
    if (!schema.data) {
      return fail("A JSON-LD block is not valid JSON.");
    }
    if (!ALLOWED_SCHEMA_TYPES.includes(schema.data["@type"])) {
      return fail(`Schema type "${schema.data["@type"]}" is not one of: ${ALLOWED_SCHEMA_TYPES.join(", ")}.`);
    }
  }
  const types = page.schemas.map((schema) => schema.data["@type"]).join(", ");
  return pass(`Valid schema: ${types}.`);
}

// L6 — every FAQ question and answer in the schema is also visible on the page.
function schemaMatchesVisible(page) {
  const faqSchema = page.schemas.find((schema) => schema.data && schema.data["@type"] === "FAQPage");
  if (!faqSchema) {
    return fail("There is no FAQPage schema to compare with the page.");
  }

  const visible = simplify(page.text);
  const pairs = faqSchema.data.mainEntity || [];

  for (const pair of pairs) {
    const question = pair.name || "";
    const answer = pair.acceptedAnswer?.text || "";
    if (!visible.includes(simplify(question)) || !visible.includes(simplify(answer))) {
      return fail(`This FAQ in the schema is not on the visible page: "${question}"`);
    }
  }
  return pass(`All ${pairs.length} FAQ pairs in the schema are visible on the page.`);
}

// ============================================================
// PART 3 — RULE LIST
// ============================================================
// One line per rule: its name, its lever in RESEARCH.md, its weight, and its function.
// Weights add up to 100. To switch a rule off, put // in front of its line.

export const RULES = [
  { name: "answer_first",           lever: "L1", weight: 20, check: answerFirst },
  { name: "claims_have_sources",    lever: "L2", weight: 20, check: claimsHaveSources },
  { name: "no_vague_claims",        lever: "L3", weight: 10, check: noVagueClaims },
  { name: "question_headings",      lever: "L4", weight: 10, check: questionHeadings },
  { name: "has_faq",                lever: "L4", weight: 10, check: hasFaq },
  { name: "has_updated_date",       lever: "L5", weight: 10, check: hasUpdatedDate },
  { name: "schema_valid",           lever: "L6", weight: 10, check: schemaValid },
  { name: "schema_matches_visible", lever: "L6", weight: 10, check: schemaMatchesVisible },
];
