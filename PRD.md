# PRD.md — AEO Content Engine

Product requirements. This is the source of truth for what we build. Progress is tracked in `PLAN.md`.

## 1. Purpose

A small web tool that helps a small brand get cited by AI answer engines (ChatGPT, Perplexity, Google AI Overviews).

You give it a **brand**, a **buyer question** and a few **source URLs**. It gives back an **AEO-ready page** and a **score report** that checks the page against the levers in `RESEARCH.md`.

It is the third deliverable of the Airmeet Labs intern take-home (from Jay Soni, Head of Engineering). Submission deadline: **4 Dec 2026, 12:00 PM IST**.

**Brand used for the demo and the pages:** Siolim Speciality Coffee Roasters, Indore (https://www.siolim.coffee/).

## 2. Deliverables

| # | Deliverable | Status |
|---|---|---|
| 1 | `RESEARCH.md` — how engines pick sources, 6 levers with evidence | Done |
| 2 | `AUDIT.md` — 7 buyer questions on 4 engines, top 5 gaps | Done (raw PDF still to add) |
| 3 | The content tool, deployed and openable | To build |
| 4 | Two pages in `pages/` + `NOTES.md` | To do |

**The two pages (decided by Kaushal):** one buyer question, two files.
1. `pages/<question>-raw.html` — exactly what the tool generated, untouched.
2. `pages/<question>-final.html` — the same page, hand-edited by Kaushal.

`NOTES.md` explains what the tool got wrong, what was fixed by hand, and what AI wrote vs what Kaushal wrote. It is written last.

## 3. Core principle: AI writes, code judges

- The LLM does two jobs only: pull facts out of the sources, and write the page from those facts.
- Everything else is plain code: fetching, building HTML, schema markup, and the checker.
- So the same page always gets the same score, and any rule can be read and changed in one place.

## 4. How it works

```
INPUT: brand, buyer question, 2–4 source URLs

 ① FETCH    download each URL, remove nav/scripts/styles → clean text       code
 ② EXTRACT  list facts, each with an id [F1], a type and its source [S1];   LLM + code
            code drops any fact it cannot find on the source page
 ③ WRITE    write the page using ONLY those facts; every sentence ends       LLM
            with the id of the fact it used
 ④ BUILD    assemble HTML + Markdown, add "Last updated" date, turn fact     code
            ids into source links, add a Sources list, build JSON-LD
 ⑤ CHECK    rules.js checks every sentence against the fact it cites and     code
            scores the page; lists unsupported claims and warnings

OUTPUT: page (HTML, Markdown, JSON-LD) + score report
```

Details:

- **Fetch:** only `http`/`https` URLs, a timeout, and a size limit. One bad URL does not stop the run; it is reported and the rest continue. If no URL works, the run stops with a clear message.
- **Fetch works in three layers**, because sites are built differently:
  1. **Download** the page and read its visible text **plus the data embedded in the HTML as JSON** (`application/json` and `application/ld+json` blocks). Many storefronts keep product names, prices and descriptions there. Each object's fields are kept on one line so a price stays with its product; ids, links, emails and interface labels are skipped.
  2. **Headless browser** (Puppeteer): if the download shows under 500 characters of visible text, the page is probably built by JavaScript, so it is opened in headless Chrome and read again. One page at a time; pictures and fonts are not loaded. Can be switched off with `USE_BROWSER=false`.
  3. **Paste box:** for a page the tool still cannot read, the user pastes the page's text into the form. The URL stays as the source, and the report says "text pasted by you".
  The report shows, for every source, how its text was obtained.
- **The tool does not get around a site's refusal.** If a site answers 401, 403 or 429, the headless browser is *not* tried; the user is told to paste the text. The browser uses the same honest name as the plain download.
- **Fetch (politeness):** URLs are fetched one at a time; a "too many requests" answer gets one retry. The tool identifies itself honestly and does not pretend to be a browser, so some sites may refuse it.
- **Extract and Write:** the LLM is asked to answer in JSON (title, short answer, sections, FAQ pairs) so code can build the page reliably. If the JSON is broken, retry once, then show an error.
- **Fact types:** each fact is labelled `product`, `sourcing`, `price`, `company`, `testimonial` or `slogan`. Slogans are dropped by code. Testimonials are kept but restricted: never in the opening answer, and only when presented as a customer review.
- **Code checks the AI's facts:** a fact is dropped if it points to a source that does not exist, is a slogan, contains a number that is not on that source page, or has fewer than 70% of its key words on that source page. Dropped facts are shown to the user with the reason. Citations that point to an unknown fact are removed, so the checker flags those sentences.
- **Coverage gate (between Extract and Write):** plain code works out the question's *topic words* — the question without small words, comparison words ("best"), place names ("India") and the brand's name. If fewer than 2 facts mention any topic word, the run stops with "Not enough evidence…" and the writer is never called. Example: "best protein powder in india" with coffee pages → topic words *protein, powder* → 0 facts → stopped. The gate is deliberately lenient: it only stops when the sources say nothing about the topic, because word matching cannot see synonyms ("beginner" vs "new to coffee") and a wrong stop is worse than a thin page. Partial gaps are reported by the `uncovered_topic` warning instead.
- **Comparison question, one website:** a question like "best roaster in India" cannot be answered honestly from the brand's own pages. Code detects this case (`isOneSidedComparison` in `rules.js`). The writer is then told to describe the brand without ranking it and to use a title that names the brand; and code (not the AI) adds a fixed scope note under the answer: "every source for this page is siolim.coffee… it does not compare or rank other brands."
- **Two copies of the HTML:** `html` is the clean page for publishing. `checkHtml` is the same page with each sentence numbered and each source link remembering its fact ids; the checker and the preview highlight use this copy.
- **Too few facts:** the AI sometimes stops early (5–10 facts where 30 are available). If it returns fewer than 15, the code asks once more and keeps the bigger list.
- **Missing info:** the writer lists what a buyer would want that the facts do not cover (for example a price). These are shown as "needs input from the brand", never guessed.
- **Build:** the FAQ in the JSON-LD is built from the same FAQ data as the visible page, so they match by construction. The page gets two schema blocks: `Article` (headline, date, brand, source URLs) and `FAQPage`. **No `Product` schema is generated**: it needs a real price and availability, and the tool will not put a value in schema that it cannot tie to a source. Product schema is a hand-edit job when the facts are confirmed.
- **Check:** reads the finished HTML page (its headings, sentences, FAQ, date and JSON-LD), not the LLM's raw answer. `server/checker.js` reads the page; `rules.js` holds the rules and has no other code in it. Each rule gives all its points or none.

## 5. Checker rules

All in one file, `rules.js`, at the repo root. Names and weights come from `RESEARCH.md`.

**How the checker can verify a sentence without AI.** Every fact gets an id (`F1`, `F2`…) and a type in the extract step. The writer must end each sentence with the id of the fact it used. The checker then compares the sentence with that fact using plain text matching. So a claim is traced twice: source page → fact (checked in the extract step) → sentence (checked by `claims_have_sources`).

| Rule | Lever | Weight | Passes when |
|---|---|---|---|
| `answer_first` | L1 | 20 | The opening (before the first H2) is 12–150 words; its **first sentence** names the brand and reuses at least 2 key words from the question; the first sentence is not a negation ("the facts do not show…"); and the opening does not cite a customer review. Only **topic words** count: not "best", not place names like "India", and not words inside the brand name (otherwise "Siolim Speciality Coffee Roasters started in 2023" would seem to answer any question about roasters). The reason shows which words matched |
| `claims_have_sources` | L2 | 20 | Every factual sentence cites a fact, and the fact supports it: every **number** and every **name** in the sentence is in the cited fact; at least **50%** of the sentence's key words are in the cited fact; it adds no **strengthening word** ("directly", "only", "certified"…) the fact does not use; a **self-claim** ("first", "ethically", "traceable"…) is attributed ("Siolim says…"); a sentence built on a **customer review** says it is a review. Gives **part marks**: the share of sentences that are supported. Failing sentences are listed with the reason |
| `no_vague_claims` | L3 | 10 | No word from the hype list in the body text ("best", "finest", "unique", "premium", "expertly", "world-class"…). Headings are not checked, because the buyer's question may say "best" |
| `question_headings` | L4 | 10 | One H1; no skipped heading levels; at least half of the H2s are questions (the "FAQ" and "Sources" headings are not counted) |
| `has_faq` | L4 | 10 | FAQ section with 3 or more Q&A pairs |
| `has_updated_date` | L5 | 10 | Visible "Last updated" date within the last 12 months |
| `schema_valid` | L6 | 10 | JSON-LD parses and has an allowed `@type` (FAQPage / Product / Article) |
| `schema_matches_visible` | L6 | 10 | Every FAQ Q&A in the JSON-LD also appears in the visible text |

Weights total 100. Crawl access and earned media are off-page, so they are not rules (see `RESEARCH.md` §1).

**Warnings** (shown, but they do not change the score):
- `one_sided_sources` — all sources are one website and the question is a comparison ("best", "top", "vs"…).
- `title_overclaims` — on such a page, the title still promises a comparison.
- `uncovered_topic` — a topic word of the question that no fact mentions.
- `too_many_reviews` — more than 30% of the citations are customer reviews.
- `repeated_sentences` — the same sentence appears more than once.

**`rules.js` must be easy to edit live:**
- every number and word list is a named constant at the top;
- one small function per rule, weight beside it in the rule list;
- one list at the bottom turns rules on or off;
- adding a rule = one function + one line;
- `npm test` proves a change worked.

**Tests** (`npm test`, 35 tests; 6 of them cover the fetch layers without needing internet) score three sample pages:
- `good.html` — honest page → 100.
- `sneaky.html` — same tidy structure and a citation on every sentence, but with changed numbers, an invented award, an added "directly", hype words, and an answer built on a customer review → 59, with each problem named.
- `bad.html` — broken structure → 0.

**What the score means, honestly.** Five rules (headings, FAQ, date, both schema rules: 50 points) are about structure, and the build step creates that structure itself, so a tool-made page always earns those 50. The other 50 points (`answer_first`, `claims_have_sources`, `no_vague_claims`) are where pages differ. A dishonest but tidy page therefore lands around 50–60, not near 0.

Known limits (to be stated in the README and `NOTES.md`):
- The checker compares words, not meaning. A sentence that reuses a fact's words but twists its sense can still pass. It also cannot judge reasoning: "suits coffee buyers because a 250 g bag makes 15 to 18 cups" is built from a true fact and passes, though it is not a reason.
- The coverage gate and `answer_first` match words, so they miss synonyms, and the list of place names is short and hand-written.
- The fact **type** (testimonial, slogan…) is chosen by the AI in the extract step. Code then enforces what each type may be used for, but a mislabelled fact slips through.
- `answer_first` checks that the first sentence names the brand and uses the question's words. It cannot judge whether the answer is a good one.
- A sentence with no citation is only flagged if it looks like a claim (a number, a price, or a name in it).
- Sentence splitting is simple; an unusual abbreviation can split a sentence in the wrong place.

## 6. User interface

One page, no login.

- **Form:** brand, buyer question, source URLs (one per line). Pre-filled with a Siolim example. "Generate page" button. Under the URLs, one fold-out paste box per URL; it opens by itself for a URL the last run could not read.
- **Progress strip:** the five steps tick off one by one; a failed step turns red with a plain message.
- **Left — the page:** tabs for Preview, HTML, Markdown, JSON-LD. Source tags are clickable links. Unsupported sentences are highlighted.
- **Right — the report:** score out of 100; one row per rule with pass/fail, points and a one-line reason; warnings; list of unsupported claims, each with its reason; missing info; facts found by type; sources fetched; facts the code refused.
- **Buttons:** Copy and Download for HTML, Markdown and the report. The downloaded HTML is a complete standalone file with the JSON-LD inside. File name comes from the question.
- **Re-check:** re-runs only the checker on the page already on screen (no LLM call). Used after changing a rule.
- Works on a phone (columns stack). Clean and light; no charts or animations.

**Out of scope (decided):** pasting or uploading an *edited page* to check it (pasting a *source page's text* is supported, see Fetch); login; saving history; a database.

## 7. Tech stack

| Part | Choice | Why |
|---|---|---|
| Language | JavaScript (Node 20, ES modules) | Kaushal must explain every line; no TypeScript |
| Backend | Express | Small and well known |
| LLM | Three free providers, no card: Google Gemini, Groq and OpenRouter. A small router in `server/llm.js` holds one list of 14 models written as `provider:model`, mixed so that a failure moves to a different company next (can be overridden with `LLM_MODELS` in `.env`). A provider with no key is skipped | **Every free model has small per-minute and daily limits, and one provider's models tend to fail together** (seen live: five Gemini models hit the per-minute limit at once). So the router remembers how long each failed model must rest (the error usually says), skips resting models at once, waits and goes round again when a model will be ready within 20 seconds, and gives up after 85 seconds with a message that says what happened to each model. `/api/health` shows the providers and which models are ready |
| Page cleaning | cheerio | Strip nav/scripts and read text from fetched HTML |
| Headless browser | Puppeteer 24 (works on Node 20) | Reads pages that are built by JavaScript. Its Chrome is kept in `.cache/` inside the project (see `.puppeteerrc.cjs`) so Render can find it. Tested on Render's free tier (2 Dec 2026): it works, but one page takes about 30 seconds there, so it is only used for pages with almost no visible text |
| Frontend | React + Vite, kept small (a few components) | Kaushal's choice; no heavy React |
| Tests | Node's built-in test runner (`node --test`) | No extra dependency |
| Hosting | Render, one free web service | Express serves the built React files, so one service is enough |
| Secrets | `.env` (git-ignored) + `.env.example`; on Render, an environment variable | No secrets in the repo |

Cost: zero.

## 8. Repo layout

```
rules.js            the checker rules — the file edited live on the call
server/
  index.js          Express app and API routes; serves the built frontend
  fetchPage.js      ① fetch + clean (three layers: download + embedded data, headless browser, pasted text)
  renderPage.js     opens one page in headless Chrome (layer 2)
  extractFacts.js   ② LLM: facts with source numbers
  writePage.js      ③ LLM: page content as JSON
  buildPage.js      ④ HTML, Markdown, JSON-LD, date, source links
  checker.js        ⑤ runs rules.js and builds the report
  text.js           plain text helpers shared by the steps and the rules (key words, numbers, names, sentences)
  llm.js            the one place that calls Gemini
  prompts.js        the two prompts
client/             React + Vite frontend
tests/              rules tests + good and bad sample pages
pages/              the raw page and the hand-edited page
audit/              audit-raw.pdf
RESEARCH.md  AUDIT.md  NOTES.md  README.md  PRD.md  PLAN.md  CLAUDE.md
```

## 8a. Commands

| Command | Does |
|---|---|
| `npm run build` | Builds the React frontend into `client/dist` |
| `npm run dev` | Starts the server at http://localhost:3000 and restarts it whenever a file (for example `rules.js`) is saved |
| `npm start` | Starts the server normally (what Render runs) |
| `npm test` | Runs the checker tests |
| `npm run client` | Optional: frontend dev server with instant reload, for working on the UI only |

## 9. API

The frontend calls one step at a time, so it can show progress and each request stays short.

| Route | Does |
|---|---|
| `POST /api/fetch` | URLs → clean text per source |
| `POST /api/extract` | source text → numbered facts |
| `POST /api/write` | brand + question + facts → page content (JSON) |
| `POST /api/build` | page content → HTML, Markdown, JSON-LD, plus the score report |
| `POST /api/check` | a built page → score report only (the Re-check button) |

## 10. Non-functional requirements

- Works on **any** brand, question and URLs, not only the Siolim demo.
- Never crashes on bad input; every error is a plain message on screen.
- A full run finishes in well under a minute on the free tier.
- Basic protection for the public deploy: input size limits and a simple request limit, so the free API key is not burned.
- Render's free tier sleeps when idle; the first request can take about a minute. Open the site before the call.

## 11. Git and hosting

- GitHub repo under **Kaushal's** account, public, single `main` branch.
- Kaushal makes every commit and push himself (see `CLAUDE.md`).
- Render deploys from `main`.

## 12. The call (design for this)

On the 30-minute call Kaushal will: walk through the research, run the tool on a new question, and change one checker rule live.

- Make the rule change on the **local** copy (restarts at once), then press Re-check.
- Be ready to explain: why code judges instead of the LLM; why there is no "add statistics" rule; why schema has weak evidence but still has rules.

## 13. Open items

- Add `audit/audit-raw.pdf` (linked from `AUDIT.md`).
- Final choice of buyer question for the two pages (suggested: "Best espresso blend for home baristas in India").
- Jay's email asks for 10 buyer questions; `AUDIT.md` uses 7 and says so. Decide whether to add 3 more before submitting.
- Decide whether to keep the rule weights from `RESEARCH.md` or move points from the structure rules to the content rules.
