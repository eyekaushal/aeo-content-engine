// Step ⑤ CHECK — score a finished page against the rules in rules.js. Plain code, no AI.
// This file does two jobs:
//   1. readPage()  reads the HTML and collects what the rules need (headings, sentences, FAQ, date, schema)
//   2. checkPage() runs every rule in rules.js and adds up the score
// The rules themselves are NOT here. They are all in rules.js.

import * as cheerio from "cheerio";
import { RULES } from "../rules.js";

// Squeezes all runs of spaces and line breaks into single spaces.
function tidy(text) {
  return text.replace(/\s+/g, " ").trim();
}

// Splits a paragraph into sentences.
// It splits after . ! or ? when a capital letter follows, but not after an initial like "K.S. Vaidyanathan".
function splitSentences(paragraph) {
  return paragraph
    .split(/(?<![A-Z])(?<=[.!?])\s+(?=[A-Z"“])/)
    .map(tidy)
    .filter(Boolean);
}

// Finds the "Last updated" date on the page. Returns a Date, or null if there is none.
function findUpdatedDate(root) {
  const match = tidy(root.text()).match(/last updated:?\s*([0-9A-Za-z ,/-]{6,30})/i);
  if (!match) return null;

  // Try the readable text first ("1 December 2026"), trimming words off the end until it parses.
  const parts = match[1].split(" ");
  for (let count = Math.min(parts.length, 4); count >= 1; count--) {
    const date = new Date(parts.slice(0, count).join(" "));
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

// Reads the HTML and returns the `page` object that the rules use.
export function readPage(html, brand, question, today = new Date()) {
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

  const h1s = [];
  const h2s = [];
  const headingLevels = [];
  const introParts = []; // paragraphs between the H1 and the first H2
  const sentences = [];
  const faq = [];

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
    if (/^(sources|references)$/.test(currentH2)) return; // the sources list is not content

    if (!seenH2) introParts.push(text);

    // Text under a FAQ question is that question's answer.
    const lastFaq = faq[faq.length - 1];
    if (/faq|frequently asked/.test(currentH2) && lastFaq) {
      lastFaq.answer = tidy(`${lastFaq.answer} ${text}`);
    }

    sentences.push(...splitSentences(text));
  });

  return {
    brand,
    question,
    today,
    h1s,
    h2s,
    headingLevels,
    intro: introParts.join(" "),
    text: tidy(root.text()),
    sentences,
    faq: faq.filter((pair) => pair.answer),
    updatedDate: findUpdatedDate(root),
    schemas,
  };
}

// Runs every rule and returns the report:
// { score, maxScore, rules: [{ name, lever, weight, pass, earned, reason }], unsourced: [sentences] }
export function checkPage(html, brand, question, today = new Date()) {
  const page = readPage(html, brand, question, today);

  let score = 0;
  let maxScore = 0;
  let unsourced = [];
  const results = [];

  for (const rule of RULES) {
    const result = rule.check(page);
    const earned = result.pass ? rule.weight : 0; // a rule gives all its points or none

    score += earned;
    maxScore += rule.weight;
    if (result.unsourced) unsourced = result.unsourced;

    results.push({
      name: rule.name,
      lever: rule.lever,
      weight: rule.weight,
      pass: result.pass,
      earned,
      reason: result.reason,
    });
  }

  return { score, maxScore, rules: results, unsourced };
}
