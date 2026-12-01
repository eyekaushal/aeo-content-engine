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
- [ ] 💾 Commit: "Add API routes"

## Block 7 — Frontend (React + Vite)

- [ ] Form, pre-filled with the Siolim example
- [ ] Progress strip for the five steps, with error state
- [ ] Left: Preview / HTML / Markdown / JSON-LD tabs
- [ ] Right: score, rule rows, unsourced claims, sources fetched
- [ ] Unsourced sentences highlighted in the preview
- [ ] Copy and Download buttons (HTML, Markdown, report)
- [ ] Re-check button
- [ ] Looks fine on a phone
- [ ] `build` script added; Express serves the built frontend (`npm run build` then `npm start`)
- [ ] 💾 Commit: "Add frontend"

## Block 8 — Deploy

- [ ] Render web service connected to the GitHub repo
- [ ] Gemini key set as an environment variable on Render
- [ ] Live URL opens and a full run works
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
