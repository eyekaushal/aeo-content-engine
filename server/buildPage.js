// Step ④ BUILD — turn the page content into a finished page. Plain code, no AI.
// Input:  the page content from step ③, the fetched sources and the extracted facts.
// Output: a standalone HTML file, a Markdown version, and the JSON-LD schema.
//
// The writer cites facts ("... in Indore [F4]."). Readers do not care about fact ids, so the
// build step turns each one into a link to the page that fact came from: [S1].
// The link quietly keeps the fact id (data-fact="F4") so the checker can verify the sentence.
// The FAQ in the schema is built from the same data as the visible FAQ, so the two always match.

import { removeTags, splitSentences } from "./text.js";

// ---- Settings ----
const FAQ_HEADING = "Frequently asked questions";
const SOURCES_HEADING = "Sources";
const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

// A run of fact tags at the end of a sentence, e.g. " [F4][F9]"
const TAG_RUN = /(\s*\[F\d+\])+/g;

// Makes text safe to put inside HTML (so a "<" in the text cannot break the page).
function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// "2026-12-01" style date, for machines.
function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

// "1 December 2026" style date, for people.
function readableDate(date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

// Turns a question into a file name: "Best espresso blend?" → "best-espresso-blend".
export function slugify(text) {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= 60) return slug || "page";
  // Too long: cut at 60 characters, then back to the last whole word.
  return slug.slice(0, 60).replace(/-[^-]*$/, "");
}

// Takes a run of fact tags like " [F4][F9]" and groups the fact ids by the source they came from.
// Returns for example [{ sourceId: "S1", url: "https://…", factIds: ["F4", "F9"] }].
function groupBySource(tagRun, lookup) {
  const groups = [];
  for (const factId of tagRun.match(/F\d+/g)) {
    const sourceId = lookup.sourceOfFact[factId];
    const url = lookup.urlOfSource[sourceId];
    if (!url) continue; // a tag that points to nothing is dropped
    let group = groups.find((g) => g.sourceId === sourceId);
    if (!group) {
      group = { sourceId, url, factIds: [] };
      groups.push(group);
    }
    group.factIds.push(factId);
  }
  return groups;
}

// HTML for one sentence: the text is escaped and its fact tags become source links.
function sentenceHtml(sentence, lookup) {
  return escapeHtml(sentence).replace(TAG_RUN, (tagRun) =>
    groupBySource(tagRun, lookup)
      .map((g) => ` <a class="src" href="${escapeHtml(g.url)}" data-fact="${g.factIds.join(" ")}">[${g.sourceId}]</a>`)
      .join("")
  );
}

// HTML for a paragraph. Each sentence is wrapped in a numbered <span>, so the tool can
// highlight a single sentence in the preview. `counter.next` hands out the numbers.
function paragraphHtml(paragraph, lookup, counter) {
  return splitSentences(paragraph)
    .map((sentence) => `<span class="s" id="s${counter.next++}">${sentenceHtml(sentence, lookup)}</span>`)
    .join(" ");
}

// Markdown for a paragraph: fact tags become Markdown links to the source.
function paragraphMarkdown(paragraph, lookup) {
  return paragraph.replace(TAG_RUN, (tagRun) =>
    groupBySource(tagRun, lookup)
      .map((g) => ` [\\[${g.sourceId}\\]](${g.url})`)
      .join("")
  );
}

// Builds the JSON-LD schema: an Article and (if there are FAQ pairs) a FAQPage.
// Nothing here is invented: every value comes from the page content or the inputs.
function buildJsonLd(page, brand, sources, date) {
  const article = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: page.title,
    description: removeTags(page.answer),
    dateModified: isoDate(date),
    author: { "@type": "Organization", name: brand },
    publisher: { "@type": "Organization", name: brand },
    citation: sources.map((s) => s.url),
  };

  if (page.faq.length === 0) {
    return [article];
  }

  const faqPage = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: page.faq.map((pair) => ({
      "@type": "Question",
      name: pair.question,
      acceptedAnswer: { "@type": "Answer", text: removeTags(pair.answer) },
    })),
  };

  return [article, faqPage];
}

// Builds the Markdown version of the page.
function buildMarkdown(page, sources, lookup, date) {
  const md = (text) => paragraphMarkdown(text, lookup);
  const lines = [];
  lines.push(`# ${page.title}`, "");
  lines.push(`*Last updated: ${readableDate(date)}*`, "");
  lines.push(md(page.answer), "");
  if (page.scopeNote) lines.push(`> ${page.scopeNote}`, "");

  for (const section of page.sections) {
    lines.push(`## ${section.heading}`, "");
    for (const paragraph of section.paragraphs) {
      lines.push(md(paragraph), "");
    }
  }

  if (page.faq.length > 0) {
    lines.push(`## ${FAQ_HEADING}`, "");
    for (const pair of page.faq) {
      lines.push(`### ${pair.question}`, "");
      lines.push(md(pair.answer), "");
    }
  }

  lines.push(`## ${SOURCES_HEADING}`, "");
  for (const s of sources) {
    lines.push(`- [${s.id}] ${s.title || s.url}: ${s.url}`);
  }

  return lines.join("\n") + "\n";
}

// Builds the standalone HTML file (the page itself, with the schema inside it).
function buildHtml(page, sources, lookup, jsonLd, date) {
  const counter = { next: 1 }; // numbers the sentences: s1, s2, s3…
  const p = (text) => `<p>${paragraphHtml(text, lookup, counter)}</p>`;

  const answerHtml = `<p class="answer">${paragraphHtml(page.answer, lookup, counter)}</p>`;

  // The honest "scope" note that code adds for a comparison question answered from one website.
  const noteHtml = page.scopeNote ? `\n    <p class="note">${escapeHtml(page.scopeNote)}</p>` : "";

  const sectionsHtml = page.sections
    .map((section) => `
    <section>
      <h2>${escapeHtml(section.heading)}</h2>
      ${section.paragraphs.map(p).join("\n      ")}
    </section>`)
    .join("\n");

  const faqHtml = page.faq.length === 0 ? "" : `
    <section class="faq">
      <h2>${FAQ_HEADING}</h2>
      ${page.faq.map((pair) => `<h3>${escapeHtml(pair.question)}</h3>\n      ${p(pair.answer)}`).join("\n      ")}
    </section>`;

  const sourcesHtml = sources
    .map((s) => `<li>[${s.id}] <a href="${escapeHtml(s.url)}">${escapeHtml(s.title || s.url)}</a></li>`)
    .join("\n        ");

  // "<" is escaped inside the schema so the text can never close the <script> tag early.
  const schemaHtml = jsonLd
    .map((item) => `<script type="application/ld+json">\n${JSON.stringify(item, null, 2).replace(/</g, "\\u003c")}\n</script>`)
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(removeTags(page.answer))}">
${schemaHtml}
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.6; color: #1f2933; background: #ffffff; margin: 0; }
  article { max-width: 720px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { font-size: 1.9rem; line-height: 1.25; margin: 0 0 8px; }
  h2 { font-size: 1.3rem; margin: 36px 0 8px; }
  h3 { font-size: 1.05rem; margin: 20px 0 4px; }
  p { margin: 0 0 12px; }
  .updated { color: #616e7c; font-size: 0.9rem; }
  .answer { font-size: 1.1rem; background: #f5f7fa; border-left: 4px solid #2f6f4f; padding: 12px 16px; }
  .note { color: #616e7c; font-size: 0.9rem; font-style: italic; }
  a { color: #2f6f4f; }
  a.src { font-size: 0.8em; text-decoration: none; }
  .sources { font-size: 0.9rem; color: #52606d; }
  .sources ul { padding-left: 18px; }
</style>
</head>
<body>
<article>
    <h1>${escapeHtml(page.title)}</h1>
    <p class="updated">Last updated: <time datetime="${isoDate(date)}">${readableDate(date)}</time></p>
    ${answerHtml}${noteHtml}
${sectionsHtml}
${faqHtml}
    <section class="sources">
      <h2>${SOURCES_HEADING}</h2>
      <ul>
        ${sourcesHtml}
      </ul>
    </section>
</article>
</body>
</html>
`;
}

// Removes the helper markup that only the tool needs (sentence spans and fact ids),
// leaving the clean page a person would publish.
function cleanForPublishing(html) {
  return html
    .replace(/<span class="s" id="s\d+">/g, "")
    .replace(/<\/span>/g, "")
    .replace(/ data-fact="[^"]*"/g, "");
}

// The one function other files call.
// `sources` is the list from step ① (only the ones that were fetched successfully are listed on the page).
// `facts` is the list from step ②: [{ id, source, type, fact }].
// `date` is optional and only passed in by tests; normally it is "now".
//
// Returns two versions of the HTML:
//   html      — the clean page, for the HTML tab and the Download button
//   checkHtml — the same page with sentence numbers and fact ids kept in, for the checker and the preview
export function buildPage(page, brand, sources, facts, date = new Date()) {
  const goodSources = sources.filter((s) => s.ok !== false);

  // Two small lookup tables: fact id → source id, and source id → URL.
  const lookup = { sourceOfFact: {}, urlOfSource: {} };
  for (const fact of facts) lookup.sourceOfFact[fact.id] = fact.source;
  for (const s of goodSources) lookup.urlOfSource[s.id] = s.url;

  const jsonLd = buildJsonLd(page, brand, goodSources, date);
  const checkHtml = buildHtml(page, goodSources, lookup, jsonLd, date);

  return {
    slug: slugify(page.title),
    html: cleanForPublishing(checkHtml),
    checkHtml,
    markdown: buildMarkdown(page, goodSources, lookup, date),
    jsonLd,
  };
}
