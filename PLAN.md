# PLAN.md — build progress

We build one block at a time, in order. A box is ticked only when the item is done and checked. Details of what each thing must do are in `PRD.md`.

**Deadline:** 4 Dec 2026, 12:00 PM IST.

Legend: `[ ]` to do · `[x]` done · 💾 = commit point (Kaushal commits and pushes by hand)

---

## Block 0 — Before building

- [x] `RESEARCH.md` written
- [x] `AUDIT.md` written
- [x] Gemini API key created
- [x] GitHub repo created on Kaushal's account
- [x] Fine-grained GitHub token created
- [x] `CLAUDE.md`, `PRD.md`, `PLAN.md` written
- [x] Copy `audit-raw.pdf` into `audit/`
- [x] Git set up in this folder with Kaushal's name and email (repo-local, not global)

## Block 1 — Scaffold

- [x] `package.json` with scripts: `dev`, `start`, `test` (the `build` script is added with the frontend in Block 7)
- [x] `.gitignore` (`.env`, `node_modules`, build output)
- [x] `.env.example` (key names only)
- [x] Kaushal creates `.env` and puts the Gemini key in it (tested: key works)
- [x] Express server starts and answers a health check
- [x] Folder layout from `PRD.md` §8 (`server/`, `tests/`, `pages/`, `audit/`; each file is added in its own block)
- [x] 💾 Commit: "Scaffold project"

## Block 2 — Step ① Fetch

- [x] `fetchPage.js`: download a URL with a timeout and size limit
- [x] Strip nav, scripts, styles; keep clean text and the page title
- [x] Bad URL or failed fetch gives a clear error, does not crash
- [x] Tried on real Siolim URLs: `/pages/farms` and `/pages/about` work
- [ ] Siolim `/products/...` pages: site answered 429 (too many requests) during testing — re-test later, decide on a fallback if it stays blocked
- [x] 💾 Commit: "Add fetch step" (committed together as "Add fetch, extract and write steps")

## Block 3 — Steps ② Extract and ③ Write (the LLM part)

- [x] `llm.js`: one function that calls Gemini and returns JSON (tries `gemini-2.5-flash`, then `gemini-flash-lite-latest`)
- [x] `prompts.js`: extract prompt and write prompt
- [x] `extractFacts.js`: source text → facts tied to `[S1]`, `[S2]`…; code drops any fact whose numbers are not on its source page
- [x] `writePage.js`: brand + question + facts → page content (title, answer, sections, FAQ, missing info)
- [x] Broken JSON from the model: retry once, then a clear error
- [x] Tried on a real question (direct-trade, 2 Siolim pages): 32 facts, page in about 20 seconds
- [x] 💾 Commit: "Add extract and write steps" (committed together as "Add fetch, extract and write steps")

## Block 4 — Step ④ Build

- [x] `buildPage.js`: page content → HTML and Markdown
- [x] "Last updated" date added
- [x] `[Sn]` tags become links; Sources list at the bottom
- [x] FAQPage JSON-LD built from the same FAQ data as the visible page (plus an Article block)
- [x] Standalone HTML file opens correctly in a browser (checked with a screenshot)
- [x] 💾 Commit: "Add build step"

## Block 5 — Step ⑤ Checker (`rules.js`)

- [x] `rules.js`: constants at the top, 8 rules, weights total 100, on/off list at the bottom
- [x] `checker.js`: reads the finished HTML, runs the rules, returns score, per-rule result and unsourced claims
- [x] `tests/`: a good sample page (100/100) and a bad sample page (0/100)
- [x] `npm test` passes (9 tests)
- [x] Rehearsed by Claude: changed a threshold, the hype list, switched a rule off, added a new rule; then restored
- [ ] Kaushal practises the same changes himself (also in Block 12)
- [x] 💾 Commit: "Add checker and rules"

## Block 6 — API

- [x] Routes: `/api/fetch`, `/api/extract`, `/api/write`, `/api/build`, `/api/check`
- [x] Input checks and size limits (10 bad-input cases tested, each gives a plain message)
- [x] Simple request limit (60 calls per visitor per 10 minutes)
- [x] Full run works end to end from the command line (about 20 seconds)
- [x] 💾 Commit: "Add API routes"

## Block 7 — Frontend (React + Vite)

- [x] Form, pre-filled with the Siolim example
- [x] Progress strip for the five steps, with error state
- [x] Left: Preview / HTML / Markdown / JSON-LD tabs
- [x] Right: score, rule rows, unsourced claims, missing info, sources fetched, facts the code refused
- [x] Unsourced sentences highlighted in the preview
- [x] Copy and Download buttons (HTML, Markdown, report)
- [x] Re-check button
- [x] Looks fine on a phone (390 px wide, no sideways scroll)
- [x] `build` script added; Express serves the built frontend (`npm run build` then `npm start`)
- [x] Tested in a real browser (headless Chrome): full run, tabs, copy, downloads, re-check, bad URL, phone width
- [ ] Kaushal tries it in his own browser
- [ ] 💾 Commit: "Add frontend"

## Block 7b — Checker rebuild (after Kaushal found every page scored 100)

- [x] Facts get an id (`F1`…) and a type; slogans dropped; testimonials restricted
- [x] Extract step: code also drops a fact when most of its words are not on the source page
- [x] Writer cites fact ids; build step turns them into `[S1]` source links
- [x] `claims_have_sources` now verifies each sentence against the fact it cites (numbers, names, word overlap, strengthening words, reviews) and gives part marks
- [x] `answer_first` stricter: first sentence, question words (brand words do not count), no customer review
- [x] `no_vague_claims`: longer hype list, whole-word matching, body text only
- [x] Warnings that do not change the score: one-sided sources, too many reviews, repeated sentences
- [x] Tests: honest page 100, tidy-but-dishonest page 59, broken page 0
- [x] UI shows warnings, each unsupported claim with its reason, and facts by type
- [x] AI model list lengthened and a busy model is retried once (found: `gemini-2.5-flash` allows 20 requests a day)
- [x] `answer_first` fix: "best" is no longer a required word; words inside the brand name do not count; the reason lists the matched words
- [x] Comparison question from one website: writer scopes the answer and title; code adds a scope note; `title_overclaims` warning
- [x] Self-claims ("first", "ethically", "traceable") must be attributed; checker flags them when stated as plain fact
- [x] Tests include the exact "Best roaster in India" case
- [x] Stress test by Kaushal: "best protein powder in india" with coffee pages scored 100. Fixed with a coverage gate before Write (topic words only), a negation check in `answer_first`, and an `uncovered_topic` warning
- [x] Tests now 29; the protein-powder case confirmed in the real app (stops after Extract, no page)
- [x] Second-brand test by Kaushal (Odika, a JavaScript storefront): the tool could not read the pages. Fixed with three fetch layers: embedded data, headless browser, paste box
- [x] Tested on Odika: home, category and product pages are read; "Chemical-free lip balm for dry lips" gives a page scored 80 with a warning that the sources never mention "chemical-free"
- [x] Paste box tested in the browser: unreadable URL → box opens → pasted text → page generated, source marked "text pasted by you"
- [x] Tests now 35
- [x] Third-brand test by Kaushal (a physiotherapy clinic): "Dr." split sentences in two and caused 9 false "unsupported" flags; a brand name containing "Best" failed the hype rule; a slow home page timed out at 10 s. Fixed: short forms in the splitter (and the initials rule, which had never worked), brand name removed before the hype check, 25 s timeout with one retry
- [x] Clinic re-run with the short brand name: all 3 pages read, score 98, fees/address/phone listed as missing. Tests now 38
- [x] Headless browser on Render's free tier: works (Odika product page read, about 28 seconds)
- [ ] More brands and site types (WordPress, Hindi, SaaS, one-page site)
- [ ] Decide: keep weights from `RESEARCH.md`, or move points to the content rules
- [x] Decided: Groq and OpenRouter added as second and third free AI providers
- [ ] Kaushal re-tests in his own browser
- [ ] 💾 Commit: "Add frontend and rebuild checker"

## Block 8 — Deploy

- [x] Render web service connected to the GitHub repo
- [x] Gemini key set as an environment variable on Render
- [x] Live URL opens and a full run works: https://aeo-content-engine.onrender.com (Siolim example, 100/100, about 52 seconds)
- [x] Live fix: health checks no longer count against the request limit (Render was restarting the app); AI calls refused for "user location" are retried on a new connection
- [x] AI router in `server/llm.js`: 8 models, each failed model rests for as long as its error says, resting models are skipped, real reasons shown. Tested locally: 3 runs in a row (5–8 s each); 2 runs with the out-of-quota models placed first (both finished, 67–72 s). Tests now 45
- [x] Router extended to three providers (Gemini, Groq, OpenRouter). Unit tests pass (49); **no real AI call made by Claude — Kaushal tests by hand**
- [ ] Kaushal: three-provider router tested locally and on the live site (keys added on Render)
- [ ] Tested live with a question we have never tried
- [ ] 💾 Commit: "Deploy fixes" (only if needed)

## Block 9 — The two pages

- [ ] Choose the buyer question and source URLs
- [ ] Generate the page; save as `pages/<question>-raw.html` (never edited)
- [ ] Kaushal reviews it and lists what he does not like
- [ ] Kaushal hand-edits a copy: `pages/<question>-final.html`
- [ ] Facts missing from Siolim's site are marked "needs input from Siolim", not invented
- [ ] 💾 Commit: "Add raw and final pages"

## Block 10 — NOTES.md and README

- [ ] `NOTES.md`: what the tool got wrong, what was fixed by hand, AI vs Kaushal
- [ ] `README.md`: what it is, how to run locally, live link, how to change a rule, known limits
- [ ] 💾 Commit: "Add NOTES and README"

## Block 11 — Final checks and submit

- [ ] No keys or tokens anywhere in the repo or its history
- [ ] Every link in `RESEARCH.md` and `AUDIT.md` opens
- [ ] `audit/audit-raw.pdf` is in the repo and the link in `AUDIT.md` works
- [ ] Fresh clone → install → run works by following the README
- [ ] Live app works on a new question
- [ ] Decide: add 3 more audit questions (email asks for 10, we have 7)?
- [ ] Reply to Jay with the repo link and the live link

## Block 12 — Call practice

- [ ] Explain each pipeline step in one or two sentences
- [ ] Run the tool on a new question, start to finish
- [ ] Change one rule locally and press Re-check (try three different kinds of change)
- [ ] Answers ready: why code judges; why no "statistics" rule; why schema is weak evidence
