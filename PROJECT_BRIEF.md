# PROJECT_BRIEF.md — AEO Content Engine (Airmeet Labs intern take-home)

Context file for Claude Code. Read this first, then `RESEARCH.md` and `AUDIT.md` (both already written and final).

## 1. What this is

Kaushal is applying for an engineering internship at **Airmeet Labs** (team building **AirPulse.ai**, an AEO platform that helps brands get recommended by AI assistants). The hiring manager, Jay Soni (Head of Engineering), sent a take-home: **"Intern take-home: AEO Content Engine."**

**Deadline:** received 1 Dec 2026, 12:16 PM IST → submit **before Thu 4 Dec 2026, 12:00 PM IST**. Expected effort ~6 hours, hard cap 1 day.

## 2. The assignment (from Jay's email)

**What they're looking for**
- Research a new field fast and separate evidence from hype.
- Turn that research into rules a program can actually follow.
- Build a small working tool, not a slide deck.
- Write content a human would read and an answer engine would cite.
- Check your own output honestly, including where it falls short.

**Task:** Pick one real, small, not-famous brand. Help it get cited by AI answer engines (ChatGPT, Perplexity, Google AI Overviews).

**Deliver four things**
1. `RESEARCH.md` (~1 page): how answer engines pick and cite sources today; 5–7 levers with real evidence (papers, engine docs, own tests); one line per lever on evidence strength; link every claim. → **DONE**
2. `AUDIT.md` (~1 page): 10 real buyer questions on free tools (Perplexity, ChatGPT free, Gemini, Google); record who got cited and whether the brand showed up; top 5 gaps, ranked, each tied to a lever. → **DONE** (we used 7 questions; noted in the file)
3. **The content tool**: small app or CLI, **free or local models only**. Input: brand + buyer question + a few source URLs. Output: an AEO-ready page — answer first, clear structure, real facts with sources, FAQ, schema markup. Built-in **checker** that scores the draft against the research levers and **flags any claim with no source**. **Deploy** somewhere openable (Vercel / Render / Hugging Face Spaces). → **TO BUILD**
4. **Two finished pages** for the brand, made with the tool then hand-edited, plus `NOTES.md`: what the tool got wrong, what was fixed by hand, what AI wrote vs what Kaushal wrote. → **TO DO**

**Rules:** any AI tools allowed; cost at or near zero; **no secrets in the repo**.

**After submission — 30-min call:** walk through the research, **run the tool live on a new question they give**, and **change one rule in the checker live**.

## 3. Decisions already made

- **Brand:** Siolim Speciality Coffee Roasters, Indore — https://www.siolim.coffee/ (Shopify store; robots.txt allows all crawlers).
- **Language:** **JavaScript** (Node.js), not TypeScript — Kaushal must be able to explain every line on the call.
- **Suggested stack:** Node + Express backend, plain HTML/CSS/JS frontend (or minimal React), **Groq free tier** for the LLM (Gemini free tier as fallback). API key via `.env` (in `.gitignore`), with a `.env.example`.
- **Principle:** *AI writes, code judges.* Fetching, schema building and the checker are **plain deterministic code**, so scores are reproducible and rules are editable live.

## 4. How the tool should work

```
INPUT: brand, buyer question, 2–4 source URLs
 ① FETCH    download each URL, strip nav/scripts → clean text            (code)
 ② EXTRACT  numbered facts, each tied to its URL: [S1] fact ← url        (LLM + code)
 ③ WRITE    LLM writes the page using ONLY those facts; every factual     (LLM)
            sentence tagged [S1], [S2]…
 ④ BUILD    code adds FAQPage JSON-LD (+ Product/Article where relevant), (code)
            "Last updated" date, turns [Sn] tags into links
 ⑤ CHECK    rules.js scores the page, lists failed rules + unsourced claims (code)
OUTPUT: page (HTML + Markdown) + score report
```

**UI:** form (brand, question, URLs one per line) → left: rendered page preview; right: score, ✅/❌ per rule, list of unsourced claims; buttons to copy HTML / JSON-LD.

## 5. Checker rules (from RESEARCH.md — keep these names and weights)

All rules live in **one file, `rules.js`**: one small function per rule, weight next to it, thresholds as named constants, so any rule can be changed in one line during the call.

| Rule | Lever | Weight | Passes when |
|---|---|---|---|
| `answer_first` | L1 | 20 | A direct answer to the question (mentions the brand/subject) appears in the first ~150 words |
| `claims_have_sources` | L2 | 20 | Every sentence containing a factual claim (numbers, prices, origins, named facts) has a [Sn] source; failing sentences are listed as "unsourced claims" |
| `no_vague_claims` | L3 | 10 | No hype words from a configurable list (e.g. "best-in-class", "world-class", "cutting-edge", "next-gen", "revolutionary") |
| `question_headings` | L4 | 10 | One H1; H2s in order; at least half the H2s phrased as questions |
| `has_faq` | L4 | 10 | FAQ section with ≥ 3 Q&A pairs |
| `has_updated_date` | L5 | 10 | Visible "Last updated" date within 12 months |
| `schema_valid` | L6 | 10 | JSON-LD parses and has a valid `@type` (FAQPage / Product / Article) |
| `schema_matches_visible` | L6 | 10 | Every FAQ Q&A in JSON-LD also appears in the visible page text |

Weights total 100. Crawl access and earned media are **off-page** and intentionally not page rules (see RESEARCH.md §1).

## 6. What the two finished pages should target (from AUDIT.md gaps)

- **Gap 1:** everyday brewing questions Siolim never appears for — e.g. *"Best espresso blend for home baristas in India"* (Siolim sells Anjuna/Assagao espresso blends) or *"Best medium roast for beginners, ground for French press"*.
- **Gap 2:** *"Indian coffee roasters that buy directly from farmers"* — Siolim's Partner Farms page names Sangameshwar, Ratnagiri and Raxidi Lobo estates; facts not on Siolim's pages (prices paid, partnership length) must **not** be invented — mark them as "needs input from Siolim" in NOTES.md.
- Use only facts present in the source URLs. Never fabricate prices, estates or claims.

## 7. Remaining checklist

- [ ] Scaffold repo (README, `.env.example`, `.gitignore`)
- [ ] Build fetch → extract → write → build → check pipeline
- [ ] `rules.js` with the 8 rules above + unit tests on a good and a bad sample page
- [ ] Minimal UI
- [ ] Deploy (Render or Vercel) and test with a fresh question
- [ ] Generate 2 pages, hand-edit them, save in `pages/`
- [ ] `NOTES.md`: tool errors, manual fixes, AI vs human split
- [ ] Add `audit/audit-raw.pdf` (raw copy of all engine answers, referenced by AUDIT.md)
- [ ] README: what it is, how to run locally, live link, how to change a rule
- [ ] Final check: no keys committed, every link in RESEARCH/AUDIT works, deployed app works on a new question
- [ ] Reply to Jay's email with repo + live link

## 8. Call prep (build with this in mind)

- Tool must work on **any** question + URLs, not just the demo inputs; handle bad URLs and model errors gracefully.
- Be ready to explain: why code judges instead of the LLM; why no "statistics" rule (GEO paper vs C-SEO Bench disagree — see RESEARCH.md); why schema is weighted low-evidence.
- Practise: changing a threshold (e.g. freshness 12 → 6 months) or a weight live, and re-running.
