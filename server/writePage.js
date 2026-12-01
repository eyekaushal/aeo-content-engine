// Step ③ WRITE — ask the AI to write the page, using only the extracted facts.
// The AI returns the page as data (title, answer, sections, FAQ); plain code then tidies it.
// The page is NOT turned into HTML here. That is step ④ (buildPage.js).

import { askLLM } from "./llm.js";
import { writePrompt } from "./prompts.js";

// Makes sure a value is a clean string.
function text(value) {
  return String(value || "").trim();
}

// Removes source tags that point to a source we never had, e.g. "[S9]" when only S1 and S2 exist.
// The sentence then has no tag, so the checker will flag it as an unsourced claim.
function removeUnknownTags(sentence, validIds) {
  return sentence
    .replace(/\[(S\d+)\]/g, (tag, id) => (validIds.has(id) ? tag : ""))
    .replace(/\s+([.,])/g, "$1") // tidy the space left behind before a full stop or comma
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Takes brand, question and facts; returns the page content:
// { title, answer, sections: [{ heading, paragraphs }], faq: [{ question, answer }], missing: [] }
export async function writePage(brand, question, facts) {
  const result = await askLLM(writePrompt(brand, question, facts));

  const validIds = new Set(facts.map((f) => f.source));
  const clean = (value) => removeUnknownTags(text(value), validIds);

  const sections = (Array.isArray(result.sections) ? result.sections : [])
    .map((section) => ({
      heading: text(section.heading),
      paragraphs: (Array.isArray(section.paragraphs) ? section.paragraphs : []).map(clean).filter(Boolean),
    }))
    .filter((section) => section.heading && section.paragraphs.length > 0);

  const faq = (Array.isArray(result.faq) ? result.faq : [])
    .map((pair) => ({ question: text(pair.question), answer: clean(pair.answer) }))
    .filter((pair) => pair.question && pair.answer);

  const page = {
    title: text(result.title) || question,
    answer: clean(result.answer),
    sections,
    faq,
    missing: (Array.isArray(result.missing) ? result.missing : []).map(text).filter(Boolean),
  };

  if (!page.answer || page.sections.length === 0) {
    throw new Error("The AI model did not return a usable page. Try again.");
  }

  return page;
}
