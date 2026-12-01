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
 ② EXTRACT  list numbered facts, each tied to its source: [S1], [S2]…       LLM
 ③ WRITE    write the page using ONLY those facts; every factual             LLM
            sentence carries a source tag
 ④ BUILD    assemble HTML + Markdown, add "Last updated" date, turn tags     code
            into links, add a Sources list, build FAQPage JSON-LD
 ⑤ CHECK    rules.js scores the page; lists failed rules + unsourced claims  code

OUTPUT: page (HTML, Markdown, JSON-LD) + score report
```

Details:

- **Fetch:** only `http`/`https` URLs, a timeout, and a size limit. One bad URL does not stop the run; it is reported and the rest continue. If no URL works, the run stops with a clear message.
- **Fetch (politeness):** URLs are fetched one at a time; a "too many requests" answer gets one retry. The tool identifies itself honestly and does not pretend to be a browser, so some sites may refuse it.
- **Extract and Write:** the LLM is asked to answer in JSON (title, short answer, sections, FAQ pairs) so code can build the page reliably. If the JSON is broken, retry once, then show an error.
- **Code checks the AI's facts:** a fact is dropped if it points to a source that does not exist, or if it contains a number that is not on that source page. Dropped facts are shown to the user. Source tags that point to an unknown source are removed, so the checker flags those sentences.
- **Missing info:** the writer lists what a buyer would want that the facts do not cover (for example a price). These are shown as "needs input from the brand", never guessed.
- **Build:** the FAQ in the JSON-LD is built from the same FAQ data as the visible page, so they match by construction. The page gets two schema blocks: `Article` (headline, date, brand, source URLs) and `FAQPage`. **No `Product` schema is generated**: it needs a real price and availability, and the tool will not put a value in schema that it cannot tie to a source. Product schema is a hand-edit job when the facts are confirmed.
- **Check:** reads the finished HTML page (its headings, sentences, FAQ, date and JSON-LD), not the LLM's raw answer. `server/checker.js` reads the page; `rules.js` holds the rules and has no other code in it. Each rule gives all its points or none.

## 5. Checker rules

All in one file, `rules.js`, at the repo root. Names and weights come from `RESEARCH.md`.

| Rule | Lever | Weight | Passes when |
|---|---|---|---|
| `answer_first` | L1 | 20 | The text before the first H2 has 20+ words, and within the first 150 words it names the brand and reuses at least 2 key words from the question |
| `claims_have_sources` | L2 | 20 | Every sentence with a factual claim (numbers, prices, origins, named facts) has a `[Sn]` tag. Failing sentences are listed as "unsourced claims" |
| `no_vague_claims` | L3 | 10 | No words from the hype list ("world-class", "cutting-edge", "next-gen", "revolutionary"…) |
| `question_headings` | L4 | 10 | One H1; no skipped heading levels; at least half of the H2s are questions (the "FAQ" and "Sources" headings are not counted) |
| `has_faq` | L4 | 10 | FAQ section with 3 or more Q&A pairs |
| `has_updated_date` | L5 | 10 | Visible "Last updated" date within the last 12 months |
| `schema_valid` | L6 | 10 | JSON-LD parses and has an allowed `@type` (FAQPage / Product / Article) |
| `schema_matches_visible` | L6 | 10 | Every FAQ Q&A in the JSON-LD also appears in the visible text |

Weights total 100. Crawl access and earned media are off-page, so they are not rules (see `RESEARCH.md` §1).

**`rules.js` must be easy to edit live:**
- every number and word list is a named constant at the top;
- one small function per rule, weight beside it;
- one list at the bottom turns rules on or off;
- adding a rule = one function + one line;
- `npm test` proves a change worked (a good sample page and a bad one).

Known limits (to be stated in the README and `NOTES.md`):
- `claims_have_sources` finds "claim sentences" with simple patterns (a number, a price or percentage, a name in the middle of a sentence). It can miss a claim that has none of these, and it cannot tell whether a tagged sentence is actually true to its source (for example an added word like "directly").
- `answer_first` checks that the opening names the brand and reuses key words from the question. It cannot judge whether the answer is a good one.
- Sentence splitting is simple; an unusual abbreviation can split a sentence in the wrong place.

## 6. User interface

One page, no login.

- **Form:** brand, buyer question, source URLs (one per line). Pre-filled with a Siolim example. "Generate page" button.
- **Progress strip:** the five steps tick off one by one; a failed step turns red with a plain message.
- **Left — the page:** tabs for Preview, HTML, Markdown, JSON-LD. Source tags are clickable links. Unsourced sentences are highlighted.
- **Right — the report:** score out of 100; one row per rule with pass/fail, points and a one-line reason; list of unsourced claims; list of sources fetched (worked or failed, facts found).
- **Buttons:** Copy and Download for HTML, Markdown and the report. The downloaded HTML is a complete standalone file with the JSON-LD inside. File name comes from the question.
- **Re-check:** re-runs only the checker on the page already on screen (no LLM call). Used after changing a rule.
- Works on a phone (columns stack). Clean and light; no charts or animations.

**Out of scope (decided):** pasting or uploading an edited page to check it; login; saving history; a database.

## 7. Tech stack

| Part | Choice | Why |
|---|---|---|
| Language | JavaScript (Node 20, ES modules) | Kaushal must explain every line; no TypeScript |
| Backend | Express | Small and well known |
| LLM | Google Gemini API, free tier. Tries `gemini-2.5-flash`, then `gemini-flash-lite-latest` (list in `server/llm.js`, can be overridden in `.env`) | Free, no card. The newer Flash models were overloaded on the free tier when tested (1 Dec 2026), so the tool uses the ones that answer reliably and falls back automatically |
| Page cleaning | cheerio | Strip nav/scripts and read text from fetched HTML |
| Frontend | React + Vite, kept small (a few components) | Kaushal's choice; no heavy React |
| Tests | Node's built-in test runner (`node --test`) | No extra dependency |
| Hosting | Render, one free web service | Express serves the built React files, so one service is enough |
| Secrets | `.env` (git-ignored) + `.env.example`; on Render, an environment variable | No secrets in the repo |

Cost: zero.

## 8. Repo layout (planned)

```
rules.js            the checker rules — the file edited live on the call
server/
  index.js          Express app and API routes; serves the built frontend
  fetchPage.js      ① fetch + clean
  extractFacts.js   ② LLM: facts with source numbers
  writePage.js      ③ LLM: page content as JSON
  buildPage.js      ④ HTML, Markdown, JSON-LD, date, source links
  checker.js        ⑤ runs rules.js and builds the report
  llm.js            the one place that calls Gemini
  prompts.js        the two prompts
client/             React + Vite frontend
tests/              rules tests + good and bad sample pages
pages/              the raw page and the hand-edited page
audit/              audit-raw.pdf
RESEARCH.md  AUDIT.md  NOTES.md  README.md  PRD.md  PLAN.md  CLAUDE.md
```

## 9. API (planned)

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
