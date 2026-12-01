// Step ① FETCH — download a web page and turn it into clean, readable text.
// Plain code, no AI. The text from here is what the LLM is allowed to use as facts.

import * as cheerio from "cheerio";

// ---- Settings ----
const FETCH_TIMEOUT_MS = 10000; // give up on a page after 10 seconds
const MAX_HTML_CHARS = 2000000; // ignore anything past ~2 MB of HTML
const MAX_TEXT_CHARS = 15000; // keep at most this much clean text per page (keeps the LLM prompt small)
const MAX_URLS = 4; // the tool takes 2–4 source URLs
const RETRY_WAIT_MS = 3000; // if a site says "too many requests", wait this long and try once more

// Parts of a page that are never the real content.
const JUNK_TAGS = "script, style, noscript, svg, iframe, nav, header, footer, form, button, template";

// Tags that start a new line when read as text (so words from two blocks do not stick together).
const BLOCK_TAGS = "p, div, section, article, li, br, tr, h1, h2, h3, h4, h5, h6";

// Checks that a URL is a normal public web address.
// Returns an error message, or null if the URL is fine.
function checkUrl(url) {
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

// Takes raw HTML and returns { title, text } with menus, scripts and styling removed.
export function cleanHtml(html) {
  const $ = cheerio.load(html);

  const title = $("title").first().text().trim();

  $(JUNK_TAGS).remove();

  // Prefer the <main> part of the page if there is one; otherwise use the whole body.
  const content = $("main").length ? $("main").first() : $("body");

  // Put a line break after each block so the text reads line by line.
  content.find(BLOCK_TAGS).append("\n");

  const text = content
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim()) // squeeze spaces inside each line
    .filter((line) => line.length > 0) // drop empty lines
    .join("\n")
    .slice(0, MAX_TEXT_CHARS);

  return { title, text };
}

// Pauses for the given number of milliseconds.
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Makes the actual web request, with a time limit.
function download(url) {
  return fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AEOContentEngine/1.0)" },
  });
}

// Downloads one URL and cleans it.
// Never throws: returns { url, ok: true, title, text } or { url, ok: false, error }.
export async function fetchPage(url) {
  const problem = checkUrl(url);
  if (problem) {
    return { url, ok: false, error: problem };
  }

  try {
    let response = await download(url);

    // 429 means "too many requests". Wait a moment and try one more time.
    if (response.status === 429) {
      await wait(RETRY_WAIT_MS);
      response = await download(url);
    }

    if (response.status === 429) {
      return { url, ok: false, error: "The site is limiting requests right now. Try again in a minute." };
    }
    if (!response.ok) {
      return { url, ok: false, error: `The site answered with error ${response.status}.` };
    }

    const type = response.headers.get("content-type") || "";
    if (!type.includes("html")) {
      return { url, ok: false, error: "This URL is not a web page (it may be a PDF or an image)." };
    }

    const html = (await response.text()).slice(0, MAX_HTML_CHARS);
    const { title, text } = cleanHtml(html);

    if (text.length < 100) {
      return { url, ok: false, error: "Almost no readable text was found on this page." };
    }

    return { url, ok: true, title, text };
  } catch (err) {
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return {
      url,
      ok: false,
      error: timedOut ? "The site took too long to answer." : "Could not reach this site.",
    };
  }
}

// Downloads the URLs one after another and gives each a source id: S1, S2, S3…
// The id follows the order the user typed the URLs in.
// One at a time (not all at once) so we do not hammer a small site and get blocked.
export async function fetchSources(urls) {
  const list = urls.slice(0, MAX_URLS);
  const sources = [];
  for (let i = 0; i < list.length; i++) {
    const page = await fetchPage(list[i]);
    sources.push({ id: `S${i + 1}`, ...page });
  }
  return sources;
}
