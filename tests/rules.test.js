// Tests for the checker. Run with:  npm test
// They score one good sample page and one bad sample page, and check the rule list itself.
// If you change a rule in rules.js, run this to see what your change did.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkPage } from "../server/checker.js";
import { RULES, looksLikeClaim } from "../rules.js";

const BRAND = "Hilltop Roasters";
const QUESTION = "Which espresso blend is good for home baristas?";
const TODAY = new Date(2026, 11, 1); // 1 December 2026, fixed so the tests give the same result every day

const goodHtml = fs.readFileSync(new URL("./samples/good.html", import.meta.url), "utf8");
const badHtml = fs.readFileSync(new URL("./samples/bad.html", import.meta.url), "utf8");

// Returns the result of one rule from a report, by name.
function ruleResult(report, name) {
  return report.rules.find((rule) => rule.name === name);
}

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
});

test("the good page passes every rule and gets full marks", () => {
  const report = checkPage(goodHtml, BRAND, QUESTION, TODAY);
  for (const rule of report.rules) {
    assert.equal(rule.pass, true, `${rule.name} should pass: ${rule.reason}`);
  }
  assert.equal(report.score, report.maxScore);
  assert.deepEqual(report.unsourced, []);
});

test("the bad page fails every rule and scores 0", () => {
  const report = checkPage(badHtml, BRAND, QUESTION, TODAY);
  for (const rule of report.rules) {
    assert.equal(rule.pass, false, `${rule.name} should fail: ${rule.reason}`);
  }
  assert.equal(report.score, 0);
});

test("the bad page: unsourced claims are listed, sourced ones are not", () => {
  const report = checkPage(badHtml, BRAND, QUESTION, TODAY);
  assert.ok(report.unsourced.includes("Our Morning Blend costs Rs. 550 for 250 g."));
  assert.ok(report.unsourced.includes("The beans are grown in Chikmagalur at 1,200 metres."));
  // This sentence has a [S1] tag, so it must not be listed.
  assert.ok(!report.unsourced.some((sentence) => sentence.includes("70% Arabica")));
});

test("the bad page: the reasons name the real problem", () => {
  const report = checkPage(badHtml, BRAND, QUESTION, TODAY);
  assert.match(ruleResult(report, "no_vague_claims").reason, /world-class/);
  assert.match(ruleResult(report, "question_headings").reason, /2 H1/);
  assert.match(ruleResult(report, "has_faq").reason, /1 question/);
  assert.match(ruleResult(report, "has_updated_date").reason, /months old/);
  assert.match(ruleResult(report, "schema_valid").reason, /not valid JSON/);
});

test("the good page fails the date rule once it is more than a year old", () => {
  const twoYearsLater = new Date(2028, 11, 1);
  const report = checkPage(goodHtml, BRAND, QUESTION, twoYearsLater);
  assert.equal(ruleResult(report, "has_updated_date").pass, false);
  assert.equal(report.score, 90); // only the 10 points for the date are lost
});

test("the good page fails answer_first when checked for a different brand", () => {
  const report = checkPage(goodHtml, "Some Other Brand", QUESTION, TODAY);
  assert.equal(ruleResult(report, "answer_first").pass, false);
});

test("looksLikeClaim: numbers, prices and names count as claims; plain opinions do not", () => {
  assert.equal(looksLikeClaim("The estate was founded in 1957."), true);
  assert.equal(looksLikeClaim("A bag costs Rs. 550 at the shop."), true);
  assert.equal(looksLikeClaim("The beans are grown in Chikmagalur by farmers."), true);
  assert.equal(looksLikeClaim("This coffee tastes smooth and sweet."), false);
  assert.equal(looksLikeClaim("Too short."), false);
});
