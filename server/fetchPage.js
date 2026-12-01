// Step ① FETCH — get the readable text of each source page.
// Plain code, no AI. The text from here is what the LLM is allowed to use as facts.
//
// Websites are built in different ways, so the text is collected in layers:
//   Layer 1  Download the page and read (a) its visible text and (b) the data many sites
//            hide inside the HTML as JSON (product names, prices, descriptions).
//   Layer 2  If that gives very little, the page probably builds itself with JavaScript,
//            so open it in a real headless browser and read it again.
//   Layer 3  If the site refuses us or still shows nothing, the user can paste the page's
//            text by hand. The URL is still recorded as the source.

import * as cheerio from "cheerio";
import { renderPage } from "./renderPage.js";
import { tidy } from "./text.js";

// ---- Settings ----
const USER_AGENT = "Mozilla/5.0 (compatible; AEOContentEngine/1.0)"; // the tool says honestly who it is
const FETCH_TIMEOUT_MS = 25000; // give up on a page after 25 seconds (some small sites are slow)
const MAX_HTML_CHARS = 2000000; // ignore anything past ~2 MB of HTML
const MAX_TEXT_CHARS = 15000; // keep at most this much text per page (keeps the LLM prompt small)
const MAX_EMBEDDED_CHARS = 6000; // of which at most this much may be embedded data
const MIN_TEXT_CHARS = 100; // less than this is not a usable page
const THIN_PAGE_CHARS = 500; // less visible text than this → also try the headless browser (slow: ~30 s on the free server)
const MAX_URLS = 4; // the tool takes 2–4 source URLs
const RETRY_WAIT_MS = 3000; // if a site says "too many requests", wait this long and try once more
const PASTE_HINT = "Open the page in your own browser, copy its text, and paste it under this URL in the form.";

// Parts of a page that are never the real content.
const JUNK_TAGS = "script, style, noscript, svg, iframe, nav, header, footer, form, button, template";

// Tags that start a new line when read as text (so words from two blocks do not stick together).
const BLOCK_TAGS = "p, div, section, article, li, br, tr, h1, h2, h3, h4, h5, h6";

// Embedded data: fields with these words in their name are not facts about the brand
// (ids, pictures, links, colours, settings, interface labels…), so they are skipped.
const SKIPPED_FIELDS = new Set([
  "id", "ids", "uuid", "slug", "image", "images", "img", "icon", "logo", "thumbnail", "banner", "url", "link",
  "href", "token", "key", "keys", "color", "colors", "theme", "position", "created", "updated", "config",
  "payment", "seo", "menu", "language", "languages", "translation", "translations", "locale", "preferences",
  "plugin", "context", "type", "email", "mobile", "phone", "seller", "version", "cookie", "host", "query",
  "platform", "code", "default", "app",
]);
// Number fields that ARE facts.
const NUMBER_FIELDS = new Set([
  "price", "cost", "mrp", "amount", "weight", "size", "rating", "discount", "quantity", "qty", "stock",
  "count", "charge", "charges", "volume",
]);

// Checks that a URL is a normal public web address.
// Returns an error message, or null if the URL is fine.
export function checkUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "This is not a valid URL.";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "Only http and https URLs are allowed.";
  }
  // Do not let the tool be used to read this server's own private network.
  const host = parsed.hostname;
  const isPrivate =
    host === "localhost" ||
    host.endsWith(".local") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith("[");
  if (isPrivate) {
    return "Private or local addresses are not allowed.";
  }
  return null;
}

// Turns a block of raw text into clean lines: no extra spaces, no empty lines.
function cleanLines(text) {
  return text
    .split("\n")
    .map(tidy)
    .filter((line) => line.length > 0)
    .join("\n");
}

// "sellingPrice" or "selling_price" → ["selling", "price"]
function fieldWords(name) {
  return name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

// True if a piece of embedded text is worth keeping: real words, not a link, code or id.
function isReadable(value) {
  if (value.length < 3 || !/[a-zA-Z]/.test(value)) return false;
  if (/^(https?:|\/|www\.|data:|#)/i.test(value)) return false; // a link, a path or a colour
  if (/@/.test(value) && !/\s/.test(value)) return false; // an email address
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return false; // a timestamp
  if (!/\s/.test(value) && value.length > 30) return false; // a long code with no spaces
  return true;
}

// Turns one field of embedded data into text like "selling price: 199", or "" if it is not a fact.
function fieldText(name, value) {
  const nameWords = fieldWords(name);
  const label = nameWords.join(" ");
  const isNumberField = nameWords.some((word) => NUMBER_FIELDS.has(word));

  if (typeof value === "number") {
    return isNumberField ? `${label}: ${value}` : "";
  }
  if (typeof value === "string") {
    // Some fields hold HTML (a product description); keep only its text.
    const text = tidy(value.includes("<") ? cheerio.load(value).text() : value);
    const isNumberFact = /^\d+(\.\d+)?$/.test(text) && isNumberField;
    return isReadable(text) || isNumberFact ? `${label}: ${text}` : "";
  }
  return "";
}

// Walks through embedded data (objects inside objects) and collects readable lines.
// All the simple fields of ONE object go on ONE line, so a price stays next to its product:
//   "name: Ubtan Face & Body Mask; original price: 199; selling price: 199"
function collectLines(value, lines) {
  if (Array.isArray(value)) {
    for (const item of value) collectLines(item, lines);
    return;
  }
  if (!value || typeof value !== "object") return;

  const fields = [];
  for (const [name, inner] of Object.entries(value)) {
    if (fieldWords(name).some((word) => SKIPPED_FIELDS.has(word))) continue; // not a fact about the brand
    if (inner && typeof inner === "object") {
      collectLines(inner, lines); // a nested object or list gets its own lines
    } else {
      const text = fieldText(name, inner);
      if (text) fields.push(text);
    }
  }
  if (fields.length > 0) lines.push(fields.join("; "));
}

// Layer 1b: reads the data a page carries inside <script type="application/json"> or
// <script type="application/ld+json"> blocks and returns it as readable lines.
export function embeddedData(html) {
  const $ = cheerio.load(html);
  const lines = [];

  $('script[type*="json"]').each((_, el) => {
    try {
      collectLines(JSON.parse($(el).html()), lines);
    } catch {
      // not valid JSON; ignore this block
    }
  });

  const unique = [...new Set(lines)]; // the same object is often repeated in the data
  return unique.join("\n").slice(0, MAX_EMBEDDED_CHARS);
}

// Layer 1a: takes raw HTML and returns { title, text } with menus, scripts and styling removed.
export function cleanHtml(html) {
  const $ = cheerio.load(html);

  const title = $("title").first().text().trim();

  $(JUNK_TAGS).remove();

  // Prefer the <main> part of the page if there is one; otherwise use the whole body.
  const content = $("main").length ? $("main").first() : $("body");

  // Put a line break after each block so the text reads line by line.
  content.find(BLOCK_TAGS).append("\n");

  return { title, text: cleanLines(content.text()) };
}

// Pauses for the given number of milliseconds.
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Makes one web request, with a time limit.
function downloadOnce(url) {
  return fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT },
  });
}

// Makes the web request. If the site is too slow to answer, it tries one more time,
// because a slow server often answers on the second try.
async function download(url) {
  try {
    return await downloadOnce(url);
  } catch (err) {
    if (err.name !== "TimeoutError") throw err;
    return await downloadOnce(url);
  }
}

// Puts visible text and embedded data together into the text the AI will read.
function combine(visibleText, embedded) {
  const parts = [visibleText];
  if (embedded) parts.push(`--- Data embedded in the page ---\n${embedded}`);
  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

// Gets one source. Never throws.
// Returns { url, ok: true, title, text, how } or { url, ok: false, error }.
// `how` says in plain words how the text was obtained; it is shown to the user.
// `pastedText` is optional: text the user pasted by hand for this URL (layer 3).
export async function fetchPage(url, pastedText = "") {
  const problem = checkUrl(url);
  if (problem) {
    return { url, ok: false, error: problem };
  }

  // Layer 3: the user pasted the page's text, so there is nothing to download.
  if (pastedText.trim()) {
    const text = cleanLines(pastedText).slice(0, MAX_TEXT_CHARS);
    if (text.length < MIN_TEXT_CHARS) {
      return { url, ok: false, error: "The pasted text is too short to use." };
    }
    return { url, ok: true, title: "", text, how: "text pasted by you" };
  }

  try {
    let response = await download(url);

    // 429 means "too many requests". Wait a moment and try one more time.
    if (response.status === 429) {
      await wait(RETRY_WAIT_MS);
      response = await download(url);
    }

    // The site refused us. We do not try to get around that; the user can paste the text instead.
    if ([401, 403, 429].includes(response.status)) {
      return { url, ok: false, error: `This site does not allow automated reading (error ${response.status}). ${PASTE_HINT}` };
    }
    if (!response.ok) {
      return { url, ok: false, error: `The site answered with error ${response.status}.` };
    }

    const type = response.headers.get("content-type") || "";
    if (!type.includes("html")) {
      return { url, ok: false, error: "This URL is not a web page (it may be a PDF or an image)." };
    }

    // Layer 1: visible text + embedded data from the downloaded HTML.
    let html = (await response.text()).slice(0, MAX_HTML_CHARS);
    let page = cleanHtml(html);
    let how = "downloaded";

    // Layer 2: very little visible text usually means the page is built by JavaScript.
    // Open it in a headless browser and keep that version if it shows more.
    if (page.text.length < THIN_PAGE_CHARS) {
      const renderedHtml = await renderPage(url, (requestUrl) => checkUrl(requestUrl) === null);
      if (renderedHtml) {
        const renderedPage = cleanHtml(renderedHtml);
        if (renderedPage.text.length > page.text.length) {
          html = renderedHtml;
          page = renderedPage;
          how = "opened in a headless browser";
        }
      }
    }

    const embedded = embeddedData(html);
    const text = combine(page.text, embedded);
    if (embedded) how += " + data embedded in the page";

    if (text.length < MIN_TEXT_CHARS) {
      return { url, ok: false, error: `Almost no readable text was found on this page. ${PASTE_HINT}` };
    }

    return { url, ok: true, title: page.title, text, how };
  } catch (err) {
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return {
      url,
      ok: false,
      error: timedOut ? `The site took too long to answer (tried twice). ${PASTE_HINT}` : "Could not reach this site.",
    };
  }
}

// Gets the sources one after another and gives each a source id: S1, S2, S3…
// The id follows the order the user typed the URLs in.
// One at a time (not all at once) so we do not hammer a small site and get blocked.
// `pasted` is optional: { "https://…": "text the user pasted for that URL" }.
export async function fetchSources(urls, pasted = {}) {
  const list = urls.slice(0, MAX_URLS);
  const sources = [];
  for (let i = 0; i < list.length; i++) {
    const page = await fetchPage(list[i], pasted[list[i]] || "");
    sources.push({ id: `S${i + 1}`, ...page });
  }
  return sources;
}
