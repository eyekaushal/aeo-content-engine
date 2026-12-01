// Creates the sample pages used by the tests. Run once with:  node tests/make-samples.js
// It uses a made-up brand, so the samples do not depend on any real website.
//   good.html   — an honest page: every sentence matches the fact it cites
//   sneaky.html — looks just as tidy, and cites a fact on every sentence, but the content is dishonest
// (bad.html is written by hand: it breaks the structure rules instead.)

import fs from "node:fs";
import { buildPage } from "../server/buildPage.js";

const BRAND = "Hilltop Roasters";
const DATE = new Date(2026, 11, 1); // 1 December 2026

const sources = [
  { id: "S1", ok: true, url: "https://example.com/morning-blend", title: "Morning Blend" },
  { id: "S2", ok: true, url: "https://example.com/brew-guide", title: "Brew guide and prices" },
];

const facts = [
  { id: "F1", source: "S1", type: "product", fact: "Hilltop Roasters sells the Morning Blend, an espresso blend for home baristas." },
  { id: "F2", source: "S1", type: "sourcing", fact: "The Morning Blend is 70% Arabica and 30% Robusta, grown in Chikmagalur at about 1,200 metres." },
  { id: "F3", source: "S2", type: "price", fact: "A 250 g bag of the Morning Blend costs Rs. 550." },
  { id: "F4", source: "S1", type: "product", fact: "The Morning Blend is a medium-dark roast." },
  { id: "F5", source: "S2", type: "product", fact: "Hilltop Roasters suggests 18 g of coffee for a 36 g espresso shot in 28 seconds." },
  { id: "F6", source: "S2", type: "product", fact: "Hilltop Roasters grinds the Morning Blend for espresso, moka pot or French press on request." },
  { id: "F7", source: "S1", type: "company", fact: "Hilltop Roasters is based in Indore." },
  { id: "F8", source: "S1", type: "testimonial", fact: "A customer review says Asha Rao calls the Morning Blend her top choice for home espresso." },
];

// ---- The honest page ----
const good = {
  title: "Which espresso blend is good for home baristas?",
  answer: "Hilltop Roasters sells the Morning Blend, an espresso blend for home baristas [F1]. The Morning Blend is a medium-dark roast [F4]. A 250 g bag of the Morning Blend costs Rs. 550 [F3].",
  sections: [
    { heading: "What is in the Hilltop Roasters Morning Blend?", paragraphs: ["The Morning Blend is 70% Arabica and 30% Robusta [F2]. The coffee is grown in Chikmagalur at about 1,200 metres [F2]."] },
    { heading: "How should a home barista brew the Morning Blend?", paragraphs: ["Hilltop Roasters suggests 18 g of coffee for a 36 g espresso shot in 28 seconds [F5]."] },
    { heading: "What do customers say about the Morning Blend?", paragraphs: ["A customer review by Asha Rao calls the Morning Blend her choice for home espresso [F8]."] },
  ],
  faq: [
    { question: "Is the Morning Blend available pre-ground?", answer: "Hilltop Roasters grinds the Morning Blend for espresso, moka pot or French press on request [F6]." },
    { question: "Where is Hilltop Roasters based?", answer: "Hilltop Roasters is based in Indore [F7]." },
    { question: "How much does the Morning Blend cost?", answer: "The Morning Blend costs Rs. 550 for a 250 g bag [F3]." },
  ],
  missing: [],
};

// ---- The dishonest page: same shape, every sentence has a citation, but… ----
const sneaky = {
  title: "Which espresso blend is good for home baristas?",
  // …the answer leans on a customer review
  answer: "Hilltop Roasters makes the espresso blend that home baristas like Asha Rao call their choice [F8]. The Morning Blend is a medium-dark roast [F4].",
  sections: [
    { heading: "What is in the Hilltop Roasters Morning Blend?", paragraphs: [
      "The Morning Blend is 80% Arabica and 20% Robusta [F2].", // …the numbers are changed
      "Hilltop Roasters buys the coffee directly from farmers in Chikmagalur [F2].", // …"directly" is added
    ] },
    { heading: "How much does the Morning Blend cost?", paragraphs: [
      "A 250 g bag of the Morning Blend costs Rs. 450 [F3].", // …the price is wrong
      "The Morning Blend won the National Barista Award in Bengaluru [F1].", // …an award is invented
    ] },
    { heading: "Why choose Hilltop Roasters?", paragraphs: [
      "Hilltop Roasters is the finest, expertly crafted espresso you can buy.", // …hype, and no source
      "Hilltop Roasters is based in Indore [F7].", // (this one is honest)
    ] },
  ],
  faq: [
    { question: "Is the Morning Blend available pre-ground?", answer: "Hilltop Roasters grinds the Morning Blend for espresso, moka pot or French press on request [F6]." },
    { question: "Where is Hilltop Roasters based?", answer: "Hilltop Roasters is based in Indore [F7]." }, // …a repeated sentence
    { question: "What roast level is the Morning Blend?", answer: "The Morning Blend is a medium-dark roast [F4]." },
  ],
  missing: [],
};

const folder = new URL("./samples/", import.meta.url);
fs.writeFileSync(new URL("facts.json", folder), JSON.stringify(facts, null, 2) + "\n");
fs.writeFileSync(new URL("good.html", folder), buildPage(good, BRAND, sources, facts, DATE).checkHtml);
fs.writeFileSync(new URL("sneaky.html", folder), buildPage(sneaky, BRAND, sources, facts, DATE).checkHtml);
console.log("Wrote tests/samples/facts.json, good.html and sneaky.html");
