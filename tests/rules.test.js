// Tests for the checker. Run with:  npm test
// They score three sample pages and check the rule list itself:
//   good.html   — an honest page                          → must score high
//   sneaky.html — tidy and fully cited, but dishonest     → must be caught
//   bad.html    — breaks the structure rules              → must score 0
// If you change a rule in rules.js, run this to see what your change did.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkPage } from "../server/checker.js";
import { RULES, WARNINGS, looksLikeClaim, isOneSidedComparison, topicWords, coverageProblem } from "../rules.js";
import { splitSentences } from "../server/text.js";

const BRAND = "Hilltop Roasters";
const QUESTION = "Which espresso blend is good for home baristas?";
const TODAY = new Date(2026, 11, 1); // 1 December 2026, fixed so the tests give the same result every day

const read = (name) => fs.readFileSync(new URL(`./samples/${name}`, import.meta.url), "utf8");
const FACTS = JSON.parse(read("facts.json"));

// Scores one sample page.
function score(name, options = {}) {
  return checkPage(read(name), options.brand || BRAND, options.question || QUESTION, FACTS, options.today || TODAY);
}

// Returns the result of one rule from a report, by name.
function ruleResult(report, name) {
  return report.rules.find((rule) => rule.name === name);
}

// Returns the reason a sentence was flagged, or "" if it was not flagged.
function flagReason(report, sentenceStart) {
  const flag = report.flagged.find((item) => item.text.startsWith(sentenceStart));
  return flag ? flag.reason : "";
}

// ---- The rule list ----

test("the rule weights add up to 100", () => {
  const total = RULES.reduce((sum, rule) => sum + rule.weight, 0);
  assert.equal(total, 100);
});

test("every rule has a name, a lever, a weight and a function", () => {
  for (const rule of RULES) {
    assert.equal(typeof rule.name, "string");
    assert.match(rule.lever, /^L\d$/);
    assert.ok(rule.weight > 0);
    assert.equal(typeof rule.check, "function");
  }
  for (const warning of WARNINGS) {
    assert.equal(typeof warning.check, "function");
  }
});

// ---- The honest page ----

test("good page: passes every rule, nothing flagged, no warnings", () => {
  const report = score("good.html");
  for (const rule of report.rules) {
    assert.equal(rule.pass, true, `${rule.name} should pass: ${rule.reason}`);
  }
  assert.equal(report.score, 100);
  assert.deepEqual(report.flagged, []);
  assert.deepEqual(report.warnings, []);
});

// ---- The dishonest page: this is the proof that the checker can fail a tidy-looking page ----

test("sneaky page: scores under 60 even though every structure rule passes", () => {
  const report = score("sneaky.html");
  assert.ok(report.score < 60, `score was ${report.score}`);
  for (const name of ["question_headings", "has_faq", "has_updated_date", "schema_valid", "schema_matches_visible"]) {
    assert.equal(ruleResult(report, name).pass, true, name);
  }
});

test("sneaky page: an answer built on a customer review fails answer_first", () => {
  const report = score("sneaky.html");
  assert.equal(ruleResult(report, "answer_first").pass, false);
  assert.match(ruleResult(report, "answer_first").reason, /customer review/);
});

test("sneaky page: changed numbers are caught", () => {
  const report = score("sneaky.html");
  assert.match(flagReason(report, "The Morning Blend is 80% Arabica"), /number 80, 20 is not in the cited fact/);
  assert.match(flagReason(report, "A 250 g bag of the Morning Blend costs Rs. 450"), /number 450 is not in the cited fact/);
});

test("sneaky page: a strengthening word that the fact does not use is caught", () => {
  const report = score("sneaky.html");
  assert.match(flagReason(report, "Hilltop Roasters buys the coffee directly"), /adds "directly"/);
});

test("sneaky page: an invented award and place are caught", () => {
  const report = score("sneaky.html");
  const reason = flagReason(report, "The Morning Blend won the National Barista Award");
  assert.match(reason, /name .*National.*Bengaluru.* is not in the cited fact/);
});

test("sneaky page: a claim with no citation is caught, and hype words are named", () => {
  const report = score("sneaky.html");
  assert.match(flagReason(report, "Hilltop Roasters is the finest"), /cites no source/);
  assert.match(ruleResult(report, "no_vague_claims").reason, /finest/);
  assert.match(ruleResult(report, "no_vague_claims").reason, /expertly/);
});

test("sneaky page: honest sentences on the same page are NOT flagged, and part marks are given", () => {
  const report = score("sneaky.html");
  assert.equal(flagReason(report, "Hilltop Roasters is based in Indore"), "");
  assert.equal(flagReason(report, "Hilltop Roasters grinds the Morning Blend"), "");
  const claims = ruleResult(report, "claims_have_sources");
  assert.equal(claims.pass, false);
  assert.ok(claims.earned > 0 && claims.earned < claims.weight, `earned ${claims.earned}`);
});

test("sneaky page: the repeated sentence gives a warning", () => {
  const report = score("sneaky.html");
  assert.ok(report.warnings.some((warning) => warning.name === "repeated_sentences"));
});

// ---- The broken page ----

test("bad page: fails every rule and scores 0", () => {
  const report = score("bad.html");
  for (const rule of report.rules) {
    assert.equal(rule.pass, false, `${rule.name} should fail: ${rule.reason}`);
  }
  assert.equal(report.score, 0);
});

test("bad page: the reasons name the real problem", () => {
  const report = score("bad.html");
  assert.match(ruleResult(report, "no_vague_claims").reason, /world-class/);
  assert.match(ruleResult(report, "question_headings").reason, /2 H1/);
  assert.match(ruleResult(report, "has_faq").reason, /1 question/);
  assert.match(ruleResult(report, "has_updated_date").reason, /months old/);
  assert.match(ruleResult(report, "schema_valid").reason, /not valid JSON/);
});

// ---- Single behaviours ----

test("the good page loses only the date points once it is more than a year old", () => {
  const report = score("good.html", { today: new Date(2028, 11, 1) });
  assert.equal(ruleResult(report, "has_updated_date").pass, false);
  assert.equal(report.score, 90);
});

test("the good page fails answer_first when checked for a different brand or question", () => {
  assert.equal(ruleResult(score("good.html", { brand: "Some Other Brand" }), "answer_first").pass, false);
  assert.equal(ruleResult(score("good.html", { question: "Do you ship coffee to Germany?" }), "answer_first").pass, false);
});

test("a comparison question answered from one website gives a warning", () => {
  const report = score("good.html", { question: "Which is the best espresso blend for home baristas?" });
  assert.ok(report.warnings.some((warning) => warning.name === "one_sided_sources"));
});

// ---- answer_first on a comparison question (the "Best roaster in India" case) ----

const SIOLIM = "Siolim Speciality Coffee Roasters";
const SIOLIM_FACTS = [
  { id: "F1", source: "S1", type: "company", fact: "Siolim Speciality Coffee Roasters is a specialty coffee roaster in India that roasts every batch in small quantities for home brewers and cafes." },
  { id: "F2", source: "S1", type: "company", fact: "Siolim started as Indore's first Specialty Coffee Roastery in 2023 and has grown into a movement rooted in integrity, education and community." },
];

// A very small page: a title, an opening paragraph, and one heading.
function tinyPage(opening, title = "A page") {
  return `<article><h1>${title}</h1><p>${opening}</p><h2>What next?</h2>
    <h2>Sources</h2><ul><li>[S1] <a href="https://www.siolim.coffee/pages/about">About</a></li></ul></article>`;
}

test('"Best roaster in India": an opening that says what kind of roaster it is passes, and names the matched words', () => {
  const html = tinyPage("Siolim Speciality Coffee Roasters is a specialty coffee roaster in India that roasts every batch in small quantities for home brewers and cafes [F1].");
  const result = ruleResult(checkPage(html, SIOLIM, "Best roaster in India", SIOLIM_FACTS, TODAY), "answer_first");
  assert.equal(result.pass, true, result.reason);
  assert.match(result.reason, /topic words: roaster/); // "best" and "India" are not topic words; "roaster" matched
});

test('"Best roaster in India": an opening that only tells the company history fails', () => {
  // "Roasters" appears only inside the brand name here, so it does not count as answering.
  const html = tinyPage("Siolim Speciality Coffee Roasters says it started in 2023 and has grown into a movement rooted in integrity, education and community [F2].");
  const result = ruleResult(checkPage(html, SIOLIM, "Best roaster in India", SIOLIM_FACTS, TODAY), "answer_first");
  assert.equal(result.pass, false);
  assert.match(result.reason, /needs 1 of: roaster/);
});

test("an opening that only says what the facts do NOT show is not an answer", () => {
  // This is the real sentence the tool once wrote for an off-topic question. It repeats the
  // question's words, but only to say there is nothing about them.
  const html = tinyPage("The facts do not show protein powder in India, but Siolim Speciality Coffee Roasters offers roasted coffee, barrel-aged Madeera, and samplers for buyers [F1].");
  const result = ruleResult(checkPage(html, SIOLIM, "best protein powder in india", SIOLIM_FACTS, TODAY), "answer_first");
  assert.equal(result.pass, false);
  assert.match(result.reason, /not an answer/);
});

// ---- The coverage gate: no relevant evidence, no page ----

const ABOUT_AND_FARMS_FACTS = [
  { id: "F1", source: "S1", type: "sourcing", fact: "Siolim sources coffee from Ratnagiri Estate in Chikmagalur." },
  { id: "F2", source: "S1", type: "sourcing", fact: "Raxidi Lobo Estate was established in 1952 in the Western Ghats of Karnataka." },
  { id: "F3", source: "S2", type: "company", fact: "Siolim started as Indore's first Specialty Coffee Roastery in 2023." },
  { id: "F4", source: "S2", type: "company", fact: "Siolim says every bean it sources is ethically traded and fully traceable in India." },
];
const ESPRESSO_PRODUCT_FACTS = [
  { id: "F1", source: "S1", type: "product", fact: "The Assagao Blend is an espresso blend of Arabica and Robusta." },
  { id: "F2", source: "S1", type: "product", fact: "Siolim grinds the Assagao Blend for espresso machines and moka pots at home." },
  { id: "F3", source: "S1", type: "price", fact: "A 250 g bag of the Assagao Blend costs Rs. 980." },
];

test('topicWords: drops "best", place names and the brand name', () => {
  assert.deepEqual(topicWords("best protein powder in india", SIOLIM), ["protein", "powder"]);
  assert.deepEqual(topicWords("Where does Siolim source its coffee beans from?", SIOLIM), ["source", "coffee", "beans"]);
});

test('gate: "best protein powder in india" with coffee facts is stopped', () => {
  const problem = coverageProblem("best protein powder in india", SIOLIM, ABOUT_AND_FARMS_FACTS);
  assert.match(problem, /Not enough evidence/);
  assert.match(problem, /never mentioned: protein, powder/);
});

test('gate: "best espresso blend for home baristas" with only farm and company facts is stopped', () => {
  const problem = coverageProblem("best espresso blend for home baristas", SIOLIM, ABOUT_AND_FARMS_FACTS);
  assert.match(problem, /never mentioned: espresso, blend, home, baristas/);
});

test('gate: "best espresso blend for home baristas" with espresso product facts goes ahead', () => {
  assert.equal(coverageProblem("best espresso blend for home baristas", SIOLIM, ESPRESSO_PRODUCT_FACTS), null);
});

test("gate: a question about the brand's own category, or on-topic, is not stopped", () => {
  assert.equal(coverageProblem("Best roaster in India", SIOLIM, ABOUT_AND_FARMS_FACTS), null);
  assert.equal(coverageProblem("Where does Siolim source its coffee beans from?", SIOLIM, ABOUT_AND_FARMS_FACTS), null);
});

test("a topic word that no fact covers gives a warning", () => {
  const html = tinyPage("Siolim Speciality Coffee Roasters is a specialty coffee roaster in India that roasts every batch in small quantities for home brewers and cafes [F1].");
  const report = checkPage(html, SIOLIM, "Which roaster sells decaf coffee?", SIOLIM_FACTS, TODAY);
  const warning = report.warnings.find((item) => item.name === "uncovered_topic");
  assert.match(warning.message, /never mention: .*decaf/);
});

// ---- A brand's own claims must be attributed ----

test('a self-claim like "first" stated as plain fact is flagged; with "says" it is accepted', () => {
  const plain = tinyPage("Siolim started as Indore's first Specialty Coffee Roastery in 2023 and has grown into a movement rooted in integrity, education and community [F2].");
  const report = checkPage(plain, SIOLIM, "Best roaster in India", SIOLIM_FACTS, TODAY);
  assert.match(report.flagged[0].reason, /states "first" as plain fact/);

  const attributed = tinyPage("Siolim says it started as Indore's first Specialty Coffee Roastery in 2023 and has grown into a movement rooted in integrity, education and community [F2].");
  assert.deepEqual(checkPage(attributed, SIOLIM, "Best roaster in India", SIOLIM_FACTS, TODAY).flagged, []);
});

// ---- Comparison question, one website ----

test("isOneSidedComparison: true only for a comparison question with a single source website", () => {
  const siolim = ["https://www.siolim.coffee/pages/about", "https://siolim.coffee/pages/farms"];
  assert.equal(isOneSidedComparison("Best roaster in India", siolim), true);
  assert.equal(isOneSidedComparison("Where does Siolim source its beans?", siolim), false);
  assert.equal(isOneSidedComparison("Best roaster in India", [...siolim, "https://example.com/review"]), false);
});

test("a title that promises a ranking the page cannot make gives a warning", () => {
  const opening = "Siolim Speciality Coffee Roasters is a specialty coffee roaster in India that roasts every batch in small quantities for home brewers and cafes [F1].";
  const promised = checkPage(tinyPage(opening, "Best roaster in India"), SIOLIM, "Best roaster in India", SIOLIM_FACTS, TODAY);
  assert.ok(promised.warnings.some((warning) => warning.name === "title_overclaims"));

  const scoped = checkPage(tinyPage(opening, "Siolim Speciality Coffee Roasters: a specialty coffee roaster in India"), SIOLIM, "Best roaster in India", SIOLIM_FACTS, TODAY);
  assert.ok(!scoped.warnings.some((warning) => warning.name === "title_overclaims"));
});

// ---- Found on a clinic's website: "Dr." and a brand name containing "Best" ----

test('splitSentences: "Dr." and other short forms do not end a sentence', () => {
  assert.deepEqual(
    splitSentences("The clinic is run by Dr. Abhishek Shroti in Indore [F1]. Mrs. Rao booked a visit [F2]. A session costs Rs. 500 [F3]."),
    ["The clinic is run by Dr. Abhishek Shroti in Indore [F1].", "Mrs. Rao booked a visit [F2].", "A session costs Rs. 500 [F3]."]
  );
  // Ordinary sentences still split, and initials still do not.
  assert.deepEqual(splitSentences("It opened in 1957. It was founded by K.S. Vaidyanathan."), ["It opened in 1957.", "It was founded by K.S. Vaidyanathan."]);
  // A word in capitals at the end of a sentence still ends it.
  assert.deepEqual(splitSentences("The estate is certified by UTZ. Kerehaklu is 250 acres."), ["The estate is certified by UTZ.", "Kerehaklu is 250 acres."]);
});

test('a sentence with "Dr." in it is checked as one sentence, not flagged as two fragments', () => {
  const facts = [{ id: "F1", source: "S1", type: "company", fact: "Dr. Abhishek Shroti is an orthopedic physiotherapist who treats back pain at the clinic in Indore." }];
  const html = tinyPage("Shroti Physio Clinic is where Dr. Abhishek Shroti, an orthopedic physiotherapist, treats back pain in Indore [F1].");
  const report = checkPage(html, "Shroti Physio Clinic", "Best physiotherapist in Indore for back pain", facts, TODAY);
  assert.deepEqual(report.flagged, []);
  assert.equal(ruleResult(report, "answer_first").pass, true, ruleResult(report, "answer_first").reason);
});

test('a hype word inside the brand name is not counted as hype; the same word elsewhere is', () => {
  const brand = "Best Physio Clinic";
  const facts = [{ id: "F1", source: "S1", type: "company", fact: "Best Physio Clinic offers physiotherapy treatment for back pain and frozen shoulder in Indore." }];
  const named = tinyPage("Best Physio Clinic offers physiotherapy treatment for back pain and frozen shoulder in Indore [F1].");
  assert.equal(ruleResult(checkPage(named, brand, "physiotherapy for back pain", facts, TODAY), "no_vague_claims").pass, true);

  const boasting = tinyPage("Best Physio Clinic offers the best physiotherapy treatment for back pain and frozen shoulder in Indore [F1].");
  assert.match(ruleResult(checkPage(boasting, brand, "physiotherapy for back pain", facts, TODAY), "no_vague_claims").reason, /best/);
});

test("looksLikeClaim: numbers, prices and names count as claims; plain opinions do not", () => {
  assert.equal(looksLikeClaim("The estate was founded in 1957."), true);
  assert.equal(looksLikeClaim("A bag costs Rs. 550 at the shop."), true);
  assert.equal(looksLikeClaim("The beans are grown in Chikmagalur by farmers."), true);
  assert.equal(looksLikeClaim("This coffee tastes smooth and sweet."), false);
  assert.equal(looksLikeClaim("Too short."), false);
});
