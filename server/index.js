// The Express server. It exposes one API route per pipeline step.
// The frontend calls the steps in order, so it can show progress after each one:
//   /api/fetch → /api/extract → /api/write → /api/build   (and /api/check for the Re-check button)
// The server keeps nothing in memory between calls: each request carries what it needs.

import "dotenv/config"; // reads .env and puts the values into process.env
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchSources } from "./fetchPage.js";
import { extractFacts } from "./extractFacts.js";
import { writePage } from "./writePage.js";
import { buildPage } from "./buildPage.js";
import { checkPage } from "./checker.js";
import { modelStatus } from "./llm.js";
import { coverageProblem } from "../rules.js";

// ---- Settings ----
const PORT = process.env.PORT || 3000;
const MAX_BRAND_CHARS = 100;
const MAX_QUESTION_CHARS = 300;
const MAX_URLS = 4;
const MAX_SOURCE_CHARS = 15000; // same limit as the fetch step
const MAX_PASTED_CHARS = 60000; // most text a user may paste for one URL (it is trimmed to the limit above)
const MAX_FACTS = 40;
const MAX_HTML_CHARS = 300000; // largest page the checker will accept
const RATE_LIMIT_MAX = 60; // each visitor may make this many API calls…
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // …per 10 minutes (one full run uses 4 calls)

const app = express();

// On Render the app sits behind a proxy; this makes req.ip the visitor's real address.
// (Render puts more than one proxy in front of the app; "true" reads the visitor's address
// from the start of the forwarded list, so each visitor gets their own request limit.)
app.set("trust proxy", true);

// Lets the server read JSON sent by the frontend. The limit stops huge requests.
app.use(express.json({ limit: "1mb" }));

// Serves the built frontend (the files "npm run build" puts in client/dist).
const clientFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "client", "dist");
app.use(express.static(clientFolder));

// ---- Small helpers ----

// An error caused by bad input. The message is shown to the user with status 400.
function badInput(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

// Returns the value as trimmed text, or throws if it is missing or too long.
function requireText(value, name, maxChars) {
  if (typeof value !== "string" || value.trim() === "") {
    throw badInput(`Please enter ${name}.`);
  }
  if (value.length > maxChars) {
    throw badInput(`Too long: ${name} can be at most ${maxChars} characters.`);
  }
  return value.trim();
}

// Checks the list of sources sent by the frontend and keeps only the fields we use.
function requireSources(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_URLS) {
    throw badInput(`Send between 1 and ${MAX_URLS} sources.`);
  }
  return value.map((s, i) => ({
    id: `S${i + 1}`,
    url: String(s.url || ""),
    ok: s.ok === true,
    title: String(s.title || "").slice(0, 300),
    how: s.how ? String(s.how).slice(0, 100) : undefined,
    text: String(s.text || "").slice(0, MAX_SOURCE_CHARS),
    error: s.error ? String(s.error) : undefined,
  }));
}

// Checks the list of facts sent by the frontend and keeps only the fields we use.
function requireFacts(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_FACTS) {
    throw badInput("There are no facts to work from.");
  }
  return value.map((f) => ({
    id: String(f.id || ""),
    source: String(f.source || ""),
    type: String(f.type || "company"),
    fact: String(f.fact || "").slice(0, 600),
  }));
}

// Checks that the page content has the shape the build step expects.
function requirePage(page) {
  const ok =
    page &&
    typeof page.title === "string" &&
    typeof page.answer === "string" &&
    Array.isArray(page.sections) &&
    Array.isArray(page.faq) &&
    page.sections.every((s) => typeof s.heading === "string" && Array.isArray(s.paragraphs)) &&
    page.faq.every((f) => typeof f.question === "string" && typeof f.answer === "string") &&
    (page.scopeNote === undefined || typeof page.scopeNote === "string");
  if (!ok) {
    throw badInput("The page content is missing or has the wrong shape.");
  }
  return page;
}

// ---- Simple request limit ----
// Protects the free AI key on the public site. Counts calls per visitor in memory.
const callsByVisitor = new Map(); // visitor address → { count, windowStart }

function rateLimit(req, res, next) {
  const now = Date.now();
  const visitor = req.ip;
  let entry = callsByVisitor.get(visitor);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    entry = { count: 0, windowStart: now }; // start a fresh 10-minute window
    callsByVisitor.set(visitor, entry);
  }

  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: "Too many requests. Please wait a few minutes and try again." });
  }
  next();
}

// ---- Routes ----

// Health check: is the server alive, and was the Gemini key found? (Never shows the key.)
// It must stay ABOVE the request limit below. The hosting service (Render) calls this every
// few seconds to see that the app is alive. When it was counted against the limit, it was
// refused after 60 calls, Render thought the app had died, and restarted it.
app.get("/api/health", (req, res) => {
  // "models" shows which AI models are ready and which are resting (and why).
  res.json({ ok: true, geminiKeyFound: Boolean(process.env.GEMINI_API_KEY), models: modelStatus() });
});

// Every route below this line counts against the request limit.
app.use("/api", rateLimit);

// Step ① FETCH — URLs in, clean text per source out. For a URL the tool cannot read,
// the user may send the page's text pasted by hand.
app.post("/api/fetch", async (req, res) => {
  const urls = req.body.urls;
  if (!Array.isArray(urls) || urls.length === 0) {
    throw badInput("Please enter at least one source URL.");
  }
  if (urls.length > MAX_URLS) {
    throw badInput(`Please enter at most ${MAX_URLS} source URLs.`);
  }

  // Optional: text the user pasted by hand for a URL the tool cannot read, as { url: text }.
  const pasted = {};
  for (const [url, text] of Object.entries(req.body.pasted || {})) {
    if (typeof text === "string" && text.trim()) pasted[url.trim()] = text.slice(0, MAX_PASTED_CHARS);
  }

  const sources = await fetchSources(urls.map((url) => String(url).trim()), pasted);

  // If nothing could be read, the sources are still sent back (with ok: false on each),
  // so the screen can show which URL failed and why, and offer the paste box.
  res.json({ sources });
});

// Step ② EXTRACT — source text in, numbered and labelled facts out (AI, then checked by code).
app.post("/api/extract", async (req, res) => {
  const brand = requireText(req.body.brand, "a brand", MAX_BRAND_CHARS);
  const question = requireText(req.body.question, "a buyer question", MAX_QUESTION_CHARS);
  const sources = requireSources(req.body.sources);

  const { facts, dropped } = await extractFacts(brand, question, sources);

  // Coverage gate: if the sources say nothing about the question's topic, stop here.
  // The writer is never called, so no page is produced from irrelevant facts.
  const problem = coverageProblem(question, brand, facts);
  if (problem) {
    throw badInput(problem);
  }

  res.json({ facts, dropped });
});

// Step ③ WRITE — facts in, page content out (AI). The sources are sent too, so the writer
// knows when every fact comes from one website.
app.post("/api/write", async (req, res) => {
  const brand = requireText(req.body.brand, "a brand", MAX_BRAND_CHARS);
  const question = requireText(req.body.question, "a buyer question", MAX_QUESTION_CHARS);
  const facts = requireFacts(req.body.facts);
  const sources = requireSources(req.body.sources);

  const page = await writePage(brand, question, facts, sources);
  res.json({ page });
});

// Steps ④ BUILD and ⑤ CHECK — page content and facts in; HTML, Markdown, schema and the score report out.
app.post("/api/build", (req, res) => {
  const brand = requireText(req.body.brand, "a brand", MAX_BRAND_CHARS);
  const question = requireText(req.body.question, "a buyer question", MAX_QUESTION_CHARS);
  const sources = requireSources(req.body.sources);
  const facts = requireFacts(req.body.facts);
  const page = requirePage(req.body.page);

  const built = buildPage(page, brand, sources, facts);
  const report = checkPage(built.checkHtml, brand, question, facts);
  res.json({ ...built, report });
});

// Step ⑤ only — score an already built page again (the Re-check button, used after changing a rule).
app.post("/api/check", (req, res) => {
  const brand = requireText(req.body.brand, "a brand", MAX_BRAND_CHARS);
  const question = requireText(req.body.question, "a buyer question", MAX_QUESTION_CHARS);
  const html = requireText(req.body.html, "a page", MAX_HTML_CHARS);
  const facts = requireFacts(req.body.facts);

  res.json({ report: checkPage(html, brand, question, facts) });
});

// ---- Errors ----

// Any /api address that does not exist.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "This API route does not exist." });
});

// Every error thrown above ends up here and becomes a plain message for the user.
// (The 4 arguments tell Express this is the error handler.)
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "The request was not valid JSON." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "The request is too large." });
  }
  const status = err.status === 400 ? 400 : 500;
  if (status === 500) console.error(err.message);
  res.status(status).json({ error: err.message || "Something went wrong." });
});

app.listen(PORT, () => {
  console.log(`AEO Content Engine running at http://localhost:${PORT}`);
});
