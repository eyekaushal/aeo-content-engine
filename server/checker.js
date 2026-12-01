// Step ⑤ CHECK — score a finished page against the rules in rules.js. Plain code, no AI.
// This file does two jobs:
//   1. readPage()  reads the HTML and collects what the rules need
//                  (headings, sentences and the facts they cite, FAQ, date, schema, source URLs)
//   2. checkPage() runs every rule and warning in rules.js and adds up the score
// The rules themselves are NOT here. They are all in rules.js.

import * as cheerio from "cheerio";
import { RULES, WARNINGS } from "../rules.js";
import { tidy, removeTags, splitSentences } from "./text.js";

// Finds the "Last updated" date on the page. Returns a Date, or null if there is none.
function findUpdatedDate(root) {
  const match = tidy(root.text()).match(/last updated:?\s*([0-9A-Za-z ,/-]{6,30})/i);
  if (!match) return null;

  // Try the readable text ("1 December 2026"), trimming words off the end until it parses.
  const parts = match[1].split(" ");
  for (let count = Math.min(parts.length, 4); count >= 1; count--) {
    const date = new Date(parts.slice(0, count).join(" "));
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

// Turns one piece of text into a sentence object: { id, text, factIds }.
// "Founded in 1957 [F3][F4]." → { text: "Founded in 1957.", factIds: ["F3", "F4"] }
function makeSentence(id, rawText) {
  return {
    id,
    text: removeTags(rawText),
    factIds: [...new Set((rawText.match(/\[F\d+\]/g) || []).map((tag) => tag.slice(1, -1)))],
  };
}

// Reads the HTML and returns the `page` object that the rules use.
// `facts` is the list from the extract step: [{ id, source, type, fact }].
export function readPage(html, brand, question, facts = [], today = new Date()) {
  const $ = cheerio.load(html);

  // The schema blocks, read before anything is removed.
  const schemas = $('script[type="application/ld+json"]')
    .map((i, el) => {
      try {
        return { data: JSON.parse($(el).html()) };
      } catch {
        return { data: null };
      }
    })
    .get();

  $("script, style, noscript").remove();
  const root = $("article").length ? $("article").first() : $("body");
  const visibleText = tidy(root.text());

  // Each source link remembers which facts it stands for (data-fact="F3 F4").
  // Write that back into the text as [F3][F4], so each sentence carries its fact ids.
  root.find("a[data-fact]").each((i, el) => {
    const ids = $(el).attr("data-fact").split(/\s+/);
    $(el).replaceWith(ids.map((id) => `[${id}]`).join(""));
  });

  const h1s = [];
  const h2s = [];
  const headingLevels = [];
  const sentences = [];
  const intro = []; // sentences between the H1 and the first H2
  const faq = [];
  const sourceUrls = [];

  let currentH2 = ""; // the H2 we are currently under, lowercase
  let seenH2 = false;

  // Walk through headings and text blocks in page order.
  root.find("h1, h2, h3, h4, p, li").each((i, el) => {
    const tag = el.tagName.toLowerCase();
    const text = tidy($(el).text());
    if (!text) return;

    if (tag === "h1") { h1s.push(text); headingLevels.push(1); return; }
    if (tag === "h2") { h2s.push(text); headingLevels.push(2); currentH2 = text.toLowerCase(); seenH2 = true; return; }
    if (tag === "h3") {
      headingLevels.push(3);
      // An H3 under the FAQ heading is a FAQ question.
      if (/faq|frequently asked/.test(currentH2)) faq.push({ question: text, answer: "" });
      return;
    }
    if (tag === "h4") { headingLevels.push(4); return; }

    // From here on it is a paragraph or a list item.
    if (/^last updated/i.test(text)) return; // the date line is not content
    if ($(el).hasClass("note")) return; // the scope note is added by code, not written content
    if (/^(sources|references)$/.test(currentH2)) {
      // The sources list is not content, but we keep its URLs for the warnings.
      const href = $(el).find("a").attr("href");
      if (href && /^https?:/.test(href)) sourceUrls.push(href);
      return;
    }

    // Text under a FAQ question is that question's answer.
    const lastFaq = faq[faq.length - 1];
    if (/faq|frequently asked/.test(currentH2) && lastFaq) {
      lastFaq.answer = tidy(`${lastFaq.answer} ${removeTags(text)}`);
    }

    // The build step wraps each sentence in <span class="s" id="s3">. If the page has no
    // such spans (a hand-written page), split the paragraph into sentences here instead.
    const spans = $(el).find("span.s");
    const pieces = spans.length > 0
      ? spans.map((j, span) => ({ id: $(span).attr("id"), raw: tidy($(span).text()) })).get()
      : splitSentences(text).map((raw) => ({ id: null, raw }));

    for (const piece of pieces) {
      const sentence = makeSentence(piece.id || `s${sentences.length + 1}`, piece.raw);
      sentences.push(sentence);
      if (!seenH2) intro.push(sentence);
    }
  });

  // The facts, by id, so a rule can look up what a sentence cites.
  const factsById = {};
  for (const fact of facts) {
    factsById[fact.id] = { text: fact.fact, type: fact.type, source: fact.source };
  }

  return {
    brand,
    question,
    today,
    h1s,
    h2s,
    headingLevels,
    sentences,
    intro,
    facts: factsById,
    faq: faq.filter((pair) => pair.answer),
    updatedDate: findUpdatedDate(root),
    schemas,
    sourceUrls,
    text: visibleText,
  };
}

// Runs every rule and warning and returns the report:
// {
//   score, maxScore,
//   rules:    [{ name, lever, weight, pass, earned, reason }],
//   flagged:  [{ id, text, reason }]   sentences that are not supported by what they cite
//   warnings: [{ name, message }]      advice that does not change the score
// }
export function checkPage(html, brand, question, facts = [], today = new Date()) {
  const page = readPage(html, brand, question, facts, today);

  let score = 0;
  let maxScore = 0;
  let flagged = [];
  const results = [];

  for (const rule of RULES) {
    const result = rule.check(page);

    // Most rules give all their points or none. A rule can give part marks by returning
    // `credit`, a number from 0 to 1 (claims_have_sources does this).
    const credit = result.credit ?? (result.pass ? 1 : 0);
    const earned = Math.round(rule.weight * credit);

    score += earned;
    maxScore += rule.weight;
    if (result.flagged) flagged = result.flagged;

    results.push({
      name: rule.name,
      lever: rule.lever,
      weight: rule.weight,
      pass: result.pass,
      earned,
      reason: result.reason,
    });
  }

  const warnings = [];
  for (const warning of WARNINGS) {
    const message = warning.check(page);
    if (message) warnings.push({ name: warning.name, message });
  }

  return { score, maxScore, rules: results, flagged, warnings };
}
