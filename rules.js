// rules.js — the checker's rules. Plain code, no AI.
//
// Each rule comes from a lever in RESEARCH.md (L1–L6).
// This file has four parts:
//   1. SETTINGS  — every number and word list, in one place
//   2. RULES     — one small function per rule
//   3. WARNINGS  — advice that is shown but does not change the score
//   4. RULE LIST — which rules are switched on, and what each is worth
//
// How to change things:
//   - change a number or a word      → edit part 1
//   - change what a rule is worth    → edit its weight in part 4
//   - switch a rule off              → put // in front of its line in part 4
//   - add a new rule                 → write a function in part 2, add one line in part 4
// After any change, run:  npm test
//
// Every rule function gets one `page` object (made by server/checker.js) and
// returns pass("why") or fail("why"). The page object has:
//   page.brand, page.question   what the user typed in
//   page.today                  today's date
//   page.h1s, page.h2s          heading texts
//   page.headingLevels          heading levels in page order, e.g. [1, 2, 2, 3]
//   page.sentences              every sentence in paragraphs and FAQ answers:
//                               { id, text, factIds }  — factIds are the facts it cites, e.g. ["F3"]
//   page.intro                  the sentences between the H1 and the first H2 (same shape)
//   page.facts                  the extracted facts by id: { F3: { text, type, source } }
//   page.faq                    visible FAQ pairs: [{ question, answer }]
//   page.updatedDate            the "Last updated" date, or null
//   page.schemas                JSON-LD blocks: [{ data }] (data is null if it did not parse)
//   page.sourceUrls             the URLs in the Sources list
//   page.text                   all visible text of the page

import { words, stem, mainWords, keyWords, numbersIn, sharedShare, hasWord, namesIn, removeTags } from "./server/text.js";

// ============================================================
// PART 1 — SETTINGS
// ============================================================

// Words that make a question a comparison ("best espresso blend", "A vs B").
export const COMPARISON_WORDS = ["best", "top", "vs", "versus", "compare", "better", "cheapest", "leading"];

// Place names. They are not what a question is ABOUT: "India" appears in almost every fact about
// an Indian brand, so it would make any question look answered. (A short list; add more as needed.)
export const PLACE_WORDS = [
  "india", "indian", "indore", "goa", "mumbai", "delhi", "bengaluru", "bangalore", "pune", "chennai",
  "hyderabad", "kolkata", "karnataka", "kerala", "coorg", "chikmagalur", "usa", "uk", "europe", "asia",
  "online", "near", "nearby", "local",
];

// Coverage gate (runs before the page is written)
export const MIN_RELEVANT_FACTS = 2; // at least this many facts must mention a topic word of the question

// L1 answer_first
export const ANSWER_MAX_WORDS = 150; // the opening answer must fit in this many words
export const MIN_ANSWER_WORDS = 12; // an opening shorter than this is not a real answer
export const MIN_QUESTION_WORDS_IN_ANSWER = 2; // the first sentence must reuse this many key words from the question
// Question words the answer is NOT expected to repeat: an honest page cannot say "best".
export const IGNORED_QUESTION_WORDS = [...COMPARISON_WORDS, "good", "great", "right", "recommended"];
// A first sentence with one of these says what is NOT known. That is not an answer.
export const NEGATION_PHRASES = [
  "do not", "does not", "did not", "don't", "doesn't", "cannot", "can't", "no information", "not available",
  "not show", "not mention", "not sell", "not offer", "not cover", "not include", "not list", "unknown",
];

// L2 claims_have_sources
export const MIN_SUPPORT_OVERLAP = 0.5; // at least half of a sentence's key words must be in the fact it cites
export const MIN_CLAIM_WORDS = 4; // sentences shorter than this are not checked
// A sentence with no citation still needs one if it matches any of these patterns.
export const CLAIM_PATTERNS = [
  /\d/, // any number: a year, an altitude, a weight
  /₹|Rs\.?|\$|€|£|%/, // a price or a percentage
  /\S\s+[A-Z][a-zA-Z]+/, // a name in the middle of a sentence: a place, a person, an estate, a product
];
// Words that make a claim stronger. A sentence may use one only if its cited fact uses it too.
export const STRONG_WORDS = [
  "directly", "exclusively", "only", "always", "never", "guaranteed", "certified", "organic",
  "award-winning", "first", "largest", "oldest", "cheapest", "100%",
];
// Claims a brand makes about itself that a reader cannot check. A sentence using one of these
// must say who is claiming it, with one of the attribution words below.
export const SELF_CLAIM_WORDS = [
  "first", "only", "largest", "oldest", "pioneering", "ethically", "ethical", "traceable",
  "sustainable", "sustainably", "certified", "award-winning",
];
export const ATTRIBUTION_WORDS = ["says", "say", "states", "state", "describes", "describe", "according to", "reports", "lists"];
// A sentence built on a customer review must say so, using one of these words.
export const REVIEW_WORDS = ["review", "reviews", "reviewer", "customer", "customers", "testimonial", "rated", "rating"];

// L3 no_vague_claims
export const HYPE_WORDS = [
  "best", "finest", "world-class", "best-in-class", "cutting-edge", "next-gen", "next-generation",
  "revolutionary", "game-changing", "state-of-the-art", "industry-leading", "unmatched", "unparalleled",
  "unrivalled", "top-notch", "top choice", "amazing", "incredible", "exceptional", "perfect", "ultimate",
  "unique", "stands out", "expertly", "curated", "premium", "proudly", "passion", "passionate",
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

// Warnings (part 3)
export const MAX_REVIEW_SHARE = 0.3; // warn if more than this share of the cited facts are customer reviews

// ============================================================
// Helpers used by the rules
// ============================================================

const pass = (reason) => ({ pass: true, reason });
const fail = (reason) => ({ pass: false, reason });

// Makes two texts comparable: no citation tags, no punctuation, lowercase.
function simplify(text) {
  return removeTags(text).replace(/[^a-zA-Z0-9]+/g, " ").trim().toLowerCase();
}

// Takes the brand name out of a text, so words inside the name ("Coffee Roasters") are not
// mistaken for words about the topic.
function withoutBrand(text, brand) {
  return text.toLowerCase().split(brand.toLowerCase()).join(" ");
}

// The TOPIC words of a question: what the buyer is actually asking about.
// "best protein powder in india" → ["protein", "powder"]
// Left out: small words, comparison and hype words ("best"), place names ("india"), and the brand's name.
export function topicWords(question, brand) {
  const ignored = [...IGNORED_QUESTION_WORDS, ...HYPE_WORDS, ...PLACE_WORDS].map(stem);
  const brandName = keyWords(brand)[0]; // e.g. "sioli" for Siolim
  return mainWords(question).filter((word) => !ignored.includes(stem(word)) && stem(word) !== brandName);
}

// COVERAGE GATE — run after the facts are extracted and BEFORE the page is written.
// If the sources say nothing about the question's topic, there is no honest page to write.
// Returns a message explaining the problem, or null when there is enough evidence.
export function coverageProblem(question, brand, facts) {
  const topic = topicWords(question, brand);
  if (topic.length === 0) return null; // the question is only about the brand itself

  // If every topic word is part of the brand name ("best roaster" asked about "… Coffee Roasters"),
  // the question is about what the brand is, so the brand's own pages are relevant by definition.
  const brandWords = keyWords(brand);
  if (topic.every((word) => brandWords.includes(stem(word)))) return null;

  // A fact is relevant if it mentions at least one topic word (outside the brand name).
  const factWords = facts.map((fact) => keyWords(withoutBrand(fact.fact, brand)));
  const relevant = factWords.filter((list) => topic.some((word) => list.includes(stem(word))));

  if (relevant.length >= MIN_RELEVANT_FACTS) return null;

  const missing = topic.filter((word) => !factWords.some((list) => list.includes(stem(word))));
  return (
    `Not enough evidence to write this page. The question is about: ${topic.join(", ")}. ` +
    `Only ${relevant.length} of the ${facts.length} facts found in the sources mention any of these` +
    (missing.length > 0 ? ` (never mentioned: ${missing.join(", ")})` : "") +
    `. Add a source URL that covers the topic, or change the question.`
  );
}

// True when the question asks for a comparison but every source is the same website.
// Such a page can describe the brand, but it cannot honestly rank it against others.
// Used by the writer (to scope the answer), the build step (to add a note) and a warning.
export function isOneSidedComparison(question, sourceUrls) {
  const sites = new Set(sourceUrls.map((url) => new URL(url).hostname.replace(/^www\./, "")));
  const isComparison = COMPARISON_WORDS.some((word) => hasWord(question, word));
  return isComparison && sites.size === 1;
}

// True if the sentence states something that needs a source.
export function looksLikeClaim(sentence) {
  if (words(sentence).length < MIN_CLAIM_WORDS) return false;
  return CLAIM_PATTERNS.some((pattern) => pattern.test(sentence));
}

// The facts a sentence cites, looked up by id. A missing fact comes back as undefined.
function citedFacts(sentence, page) {
  return sentence.factIds.map((id) => page.facts[id]);
}

// Checks ONE sentence against the facts it cites.
// Returns a list of problems in plain words; an empty list means the sentence is supported.
export function problemsWith(sentence, page) {
  if (sentence.factIds.length === 0) {
    return looksLikeClaim(sentence.text) ? ["It states a fact but cites no source."] : [];
  }

  const facts = citedFacts(sentence, page);
  if (facts.includes(undefined)) {
    return ["It cites a fact that does not exist."];
  }

  const factText = facts.map((fact) => fact.text).join(" ");
  const allowedText = `${factText} ${page.brand}`; // the brand name never needs a source
  const problems = [];

  // 1. Every number in the sentence must be in the cited fact.
  const factNumbers = numbersIn(factText);
  const madeUpNumbers = numbersIn(sentence.text).filter((number) => !factNumbers.includes(number));
  if (madeUpNumbers.length > 0) {
    problems.push(`The number ${madeUpNumbers.join(", ")} is not in the cited fact.`);
  }

  // 2. Every name in the sentence must be in the cited fact (or in the brand name or the question).
  const knownWords = words(`${allowedText} ${page.question}`).map(stem);
  const madeUpNames = namesIn(sentence.text).filter((name) => !knownWords.includes(stem(name.toLowerCase())));
  if (madeUpNames.length > 0) {
    problems.push(`The name ${[...new Set(madeUpNames)].join(", ")} is not in the cited fact.`);
  }

  // 3. The sentence must say roughly what the fact says.
  const share = sharedShare(sentence.text, allowedText);
  if (share < MIN_SUPPORT_OVERLAP) {
    problems.push(`Only ${Math.round(share * 100)}% of its key words are in the cited fact.`);
  }

  // 4. It must not make the fact stronger than it is.
  const addedWords = STRONG_WORDS.filter((word) => hasWord(sentence.text, word) && !hasWord(factText, word));
  if (addedWords.length > 0) {
    problems.push(`It adds "${addedWords.join('", "')}", which the cited fact does not say.`);
  }

  // 5. A claim the brand makes about itself must be presented as the brand's claim.
  const selfClaims = SELF_CLAIM_WORDS.filter((word) => hasWord(sentence.text, word));
  if (selfClaims.length > 0 && !ATTRIBUTION_WORDS.some((word) => hasWord(sentence.text, word))) {
    problems.push(`It states "${selfClaims.join('", "')}" as plain fact; say who claims it (for example "${page.brand} says ...").`);
  }

  // 6. A customer review must be presented as a review.
  const usesReview = facts.some((fact) => fact.type === "testimonial");
  if (usesReview && !REVIEW_WORDS.some((word) => hasWord(sentence.text, word))) {
    problems.push("It uses a customer review without saying it is a review.");
  }

  return problems;
}

// ============================================================
// PART 2 — RULES
// ============================================================

// L1 — the page opens with a short, direct answer: the first sentence names the brand
// and uses the question's own words, and the answer does not lean on a customer review.
function answerFirst(page) {
  const introWords = words(page.intro.map((sentence) => sentence.text).join(" "));
  if (introWords.length < MIN_ANSWER_WORDS) {
    return fail(`There are only ${introWords.length} words before the first H2; an answer needs at least ${MIN_ANSWER_WORDS}.`);
  }
  if (introWords.length > ANSWER_MAX_WORDS) {
    return fail(`The opening is ${introWords.length} words; the answer should fit in ${ANSWER_MAX_WORDS}.`);
  }

  const firstSentence = page.intro[0].text;

  const brandName = keyWords(page.brand)[0]; // e.g. "sioli" for Siolim
  if (!keyWords(firstSentence).includes(brandName)) {
    return fail("The first sentence does not name the brand.");
  }

  // A sentence that says what the facts do NOT show is not an answer, even if it repeats the question.
  const negation = NEGATION_PHRASES.find((phrase) => hasWord(firstSentence, phrase));
  if (negation) {
    return fail(`The first sentence says what is not known ("${negation}"). That is not an answer to the question.`);
  }

  // The question's topic words (no "best", no place names). The first sentence must reuse them.
  // Words inside the brand name do not count: the brand name is taken out of the sentence first.
  // (Otherwise "Siolim Speciality Coffee Roasters started in 2023" would seem to answer any question about roasters.)
  const questionWords = topicWords(page.question, page.brand);
  const restOfSentence = keyWords(withoutBrand(firstSentence, page.brand));

  const reused = questionWords.filter((word) => restOfSentence.includes(stem(word)));
  const needed = Math.min(MIN_QUESTION_WORDS_IN_ANSWER, questionWords.length);
  if (reused.length < needed) {
    return fail(
      `The first sentence does not answer in the question's own words. It reuses ${reused.length} (${reused.join(", ") || "none"}); ` +
      `it needs ${needed} of: ${questionWords.join(", ")}. Words inside the brand name do not count.`
    );
  }

  const usesReview = page.intro.some((sentence) =>
    citedFacts(sentence, page).some((fact) => fact && fact.type === "testimonial")
  );
  if (usesReview) {
    return fail("The opening answer relies on a customer review instead of a fact.");
  }

  return pass(`The first sentence names the brand and reuses the question's topic words: ${reused.join(", ") || "(the question has none)"}.`);
}

// L2 — every factual sentence has a source, and the source really supports it.
// This rule gives part marks: the share of checked sentences that are supported.
// The sentences that fail are returned too, each with the reason.
function claimsHaveSources(page) {
  const checked = page.sentences.filter(
    (sentence) => sentence.factIds.length > 0 || looksLikeClaim(sentence.text)
  );
  if (checked.length === 0) {
    return { ...fail("The page states no facts at all."), credit: 0, flagged: [] };
  }

  const flagged = [];
  for (const sentence of checked) {
    const problems = problemsWith(sentence, page);
    if (problems.length > 0) {
      flagged.push({ id: sentence.id, text: sentence.text, reason: problems.join(" ") });
    }
  }

  const supported = checked.length - flagged.length;
  const credit = supported / checked.length;
  const reason = `${supported} of ${checked.length} factual sentences are supported by the fact they cite.`;
  return { pass: flagged.length === 0, reason, credit, flagged };
}

// L3 — no hype words in the body text (headings are not checked: the buyer's question may say "best").
// The brand's own name is taken out first: a brand called "Best Bakery" is not making a claim each time it is named.
function noVagueClaims(page) {
  const body = withoutBrand(page.sentences.map((sentence) => sentence.text).join(" "), page.brand);
  const found = HYPE_WORDS.filter((word) => hasWord(body, word));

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
// PART 3 — WARNINGS (shown to the user, but they do not change the score)
// ============================================================
// Each warning function returns a message, or null when there is nothing to warn about.

// A comparison question ("best…") answered only from one website is one-sided.
function oneSidedSources(page) {
  if (page.sourceUrls.length > 0 && isOneSidedComparison(page.question, page.sourceUrls)) {
    const site = new URL(page.sourceUrls[0]).hostname.replace(/^www\./, "");
    return `All sources come from one website (${site}), but this is a comparison question. Add an independent source, or the page can only describe the brand, not compare it.`;
  }
  return null;
}

// On such a page the title must not promise a ranking either.
function titleOverclaims(page) {
  const title = page.h1s[0] || "";
  const promisesRanking = COMPARISON_WORDS.some((word) => hasWord(withoutBrand(title, page.brand), word));
  if (promisesRanking && page.sourceUrls.length > 0 && isOneSidedComparison(page.question, page.sourceUrls)) {
    return `The title "${title}" promises a comparison that this page cannot make from one website. Use a title that names the brand instead.`;
  }
  return null;
}

// Part of the question that no fact covers.
function uncoveredTopic(page) {
  const allFacts = Object.values(page.facts).map((fact) => withoutBrand(fact.text, page.brand)).join(" ");
  const known = keyWords(allFacts);
  const missing = topicWords(page.question, page.brand).filter((word) => !known.includes(stem(word)));
  if (missing.length > 0) {
    return `The sources never mention: ${missing.join(", ")}. The page cannot really answer that part of the question.`;
  }
  return null;
}

// Customer reviews are the weakest kind of evidence.
function tooManyReviews(page) {
  const cited = page.sentences.flatMap((sentence) => citedFacts(sentence, page)).filter(Boolean);
  const reviews = cited.filter((fact) => fact.type === "testimonial");
  if (cited.length > 0 && reviews.length / cited.length > MAX_REVIEW_SHARE) {
    return `${reviews.length} of ${cited.length} citations are customer reviews. Reviews are weak evidence; add facts about the product itself.`;
  }
  return null;
}

// The same sentence written twice.
function repeatedSentences(page) {
  const seen = new Set();
  let repeats = 0;
  for (const sentence of page.sentences) {
    const key = simplify(sentence.text);
    if (seen.has(key)) repeats++;
    seen.add(key);
  }
  return repeats > 0 ? `${repeats} sentence(s) appear more than once on the page.` : null;
}

export const WARNINGS = [
  { name: "one_sided_sources", check: oneSidedSources },
  { name: "title_overclaims", check: titleOverclaims },
  { name: "uncovered_topic", check: uncoveredTopic },
  { name: "too_many_reviews", check: tooManyReviews },
  { name: "repeated_sentences", check: repeatedSentences },
];

// ============================================================
// PART 4 — RULE LIST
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
