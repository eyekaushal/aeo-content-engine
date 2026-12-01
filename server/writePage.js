// Step ③ WRITE — ask the AI to write the page, using only the extracted facts.
// The AI returns the page as data (title, answer, sections, FAQ); plain code then tidies it.
// The page is NOT turned into HTML here. That is step ④ (buildPage.js).

import { askLLM } from "./llm.js";
import { writePrompt } from "./prompts.js";
import { isOneSidedComparison } from "../rules.js";
import { removeTags } from "./text.js";

// Makes sure a value is a clean string.
function text(value) {
  return String(value || "").trim();
}

// Removes citation tags that point to a fact we never had, e.g. "[F99]" when only F1–F30 exist.
// The sentence then has no tag, so the checker will flag it as having no source.
function removeUnknownTags(sentence, validIds) {
  return sentence
    .replace(/\[([SF]\d+)\]/g, (tag, id) => (validIds.has(id) ? tag : ""))
    .replace(/\s+([.,])/g, "$1") // tidy the space left behind before a full stop or comma
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Takes brand, question and facts; returns the page content:
// { title, answer, sections: [{ heading, paragraphs }], faq: [{ question, answer }], missing: [], scopeNote }
// `sources` is the list from the fetch step; it is used to see whether all facts come from one website.
export async function writePage(brand, question, facts, sources) {
  const goodSources = sources.filter((s) => s.ok);
  const oneSided = isOneSidedComparison(question, goodSources.map((s) => s.url));

  const result = await askLLM(writePrompt(brand, question, facts, oneSided));

  const validIds = new Set(facts.map((f) => f.id));
  const clean = (value) => removeUnknownTags(text(value), validIds);

  const sections = (Array.isArray(result.sections) ? result.sections : [])
    .map((section) => ({
      heading: removeTags(text(section.heading)), // headings never carry citations
      paragraphs: (Array.isArray(section.paragraphs) ? section.paragraphs : []).map(clean).filter(Boolean),
    }))
    .filter((section) => section.heading && section.paragraphs.length > 0);

  const faq = (Array.isArray(result.faq) ? result.faq : [])
    .map((pair) => ({ question: removeTags(text(pair.question)), answer: clean(pair.answer) }))
    .filter((pair) => pair.question && pair.answer);

  const page = {
    title: removeTags(text(result.title)) || question,
    answer: clean(result.answer),
    sections,
    faq,
    missing: (Array.isArray(result.missing) ? result.missing : []).map(text).filter(Boolean),
    scopeNote: "",
  };

  // A comparison question answered from one website: plain code adds an honest note to the page.
  // The AI is not asked to write this, so it is always there and always worded the same way.
  if (oneSided) {
    const site = new URL(goodSources[0].url).hostname.replace(/^www\./, "");
    page.scopeNote = `Scope: every source for this page is ${site}. The page describes ${brand}; it does not compare or rank other brands.`;
  }

  if (!page.answer || page.sections.length === 0) {
    throw new Error("The AI model did not return a usable page. Try again.");
  }

  return page;
}
