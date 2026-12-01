// Step ④ BUILD — turn the page content into a finished page. Plain code, no AI.
// Input:  the page content from step ③ and the fetched sources.
// Output: a standalone HTML file, a Markdown version, and the JSON-LD schema.
// The FAQ in the schema is built from the same data as the visible FAQ, so the two always match.

// ---- Settings ----
const FAQ_HEADING = "Frequently asked questions";
const SOURCES_HEADING = "Sources";
const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

// Makes text safe to put inside HTML (so a "<" in the text cannot break the page).
function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Removes source tags like [S1] and tidies the spaces left behind.
// Used for the schema and the page description, where tags do not belong.
export function removeTags(text) {
  return text
    .replace(/\s*\[S\d+\]/g, "")
    .replace(/\s+([.,])/g, "$1")
    .trim();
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
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";
}

// Escapes a piece of text for HTML and turns each [S1] tag into a link to that source.
function htmlWithLinks(text, urlById) {
  return escapeHtml(text).replace(/\[(S\d+)\]/g, (tag, id) => {
    const url = urlById[id];
    return url ? `<a class="src" href="${escapeHtml(url)}">[${id}]</a>` : tag;
  });
}

// Same idea for Markdown: [S1] becomes a Markdown link.
function markdownWithLinks(text, urlById) {
  return text.replace(/\[(S\d+)\]/g, (tag, id) => {
    const url = urlById[id];
    return url ? `[\\[${id}\\]](${url})` : tag;
  });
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
function buildMarkdown(page, sources, urlById, date) {
  const lines = [];
  lines.push(`# ${page.title}`, "");
  lines.push(`*Last updated: ${readableDate(date)}*`, "");
  lines.push(markdownWithLinks(page.answer, urlById), "");

  for (const section of page.sections) {
    lines.push(`## ${section.heading}`, "");
    for (const paragraph of section.paragraphs) {
      lines.push(markdownWithLinks(paragraph, urlById), "");
    }
  }

  if (page.faq.length > 0) {
    lines.push(`## ${FAQ_HEADING}`, "");
    for (const pair of page.faq) {
      lines.push(`### ${pair.question}`, "");
      lines.push(markdownWithLinks(pair.answer, urlById), "");
    }
  }

  lines.push(`## ${SOURCES_HEADING}`, "");
  for (const s of sources) {
    lines.push(`- [${s.id}] ${s.title || s.url}: ${s.url}`);
  }

  return lines.join("\n") + "\n";
}

// Builds the standalone HTML file (the page itself, with the schema inside it).
function buildHtml(page, sources, urlById, jsonLd, date) {
  const p = (text) => `<p>${htmlWithLinks(text, urlById)}</p>`;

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
    <p class="answer">${htmlWithLinks(page.answer, urlById)}</p>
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

// The one function other files call.
// `sources` is the list from step ① (only the ones that were fetched successfully are listed on the page).
// `date` is optional and only passed in by tests; normally it is "now".
export function buildPage(page, brand, sources, date = new Date()) {
  const goodSources = sources.filter((s) => s.ok !== false);

  const urlById = {};
  for (const s of goodSources) {
    urlById[s.id] = s.url;
  }

  const jsonLd = buildJsonLd(page, brand, goodSources, date);

  return {
    slug: slugify(page.title),
    html: buildHtml(page, goodSources, urlById, jsonLd, date),
    markdown: buildMarkdown(page, goodSources, urlById, date),
    jsonLd,
  };
}
