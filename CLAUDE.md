# CLAUDE.md — instructions for Claude in this repo

Read `PRD.md` (what we are building) and `PLAN.md` (where we are) before doing any work.
`PROJECT_BRIEF.md` is the original brief; where it disagrees with `PRD.md`, **`PRD.md` wins**.

## Who you are working with

- The user is **Kaushal**. This is his take-home for an engineering internship at Airmeet Labs.
- He has to explain every line on a live call, run the tool on a new question, and change one checker rule live. Build for that.

## Git rules (strict)

- **Never run `git commit`, `git push`, or any command that changes history or talks to the remote.** Kaushal does these himself.
- When a block in `PLAN.md` is finished, say it is a commit point and print the exact commands for him to type (`git add`, `git status`, `git commit -m "..."`, `git push`).
- Read-only git commands (`git status`, `git diff`, `git log`) are fine.
- Never use `git config --global`. Never use the `gh` CLI. This laptop's global identity belongs to someone else; this repo uses Kaushal's identity through repo-local config only.
- Single branch: `main`. No feature branches.

## How to work

- Work **one `PLAN.md` block at a time**, in order. Do not start the next block until Kaushal says so.
- Tick a checkbox in `PLAN.md` (`- [x]`) only when that item is actually done and verified. Tick a whole block only after Kaushal confirms it.
- If a decision changes, update `PRD.md` in the same turn so the docs never go stale.
- Verify before saying something works: run it, run the tests, show the result. If something fails or was skipped, say so plainly.

## Code rules

- **Plain JavaScript only** (Node 20, ES modules). No TypeScript.
- Keep code simple enough to explain line by line: small files, small functions, clear names, no clever tricks, no abstractions "for later".
- Add a short comment above each function saying what it does and why.
- Keep dependencies few. Ask before adding one that is not listed in `PRD.md`.
- **AI writes, code judges.** The LLM is used only in the extract and write steps. Fetching, page building, schema and the checker are plain deterministic code. Never call the LLM from the checker.
- Handle failures gracefully: bad URL, fetch timeout, model error, model returning bad JSON. Show a plain message, never crash.

## `rules.js` rules 

- All checker rules live in the single file `rules.js` at the repo root.
- Every number and word list is a named constant at the top with a one-line comment.
- One small function per rule, with its lever and weight next to it.
- One list at the bottom switches rules on or off. Adding a rule = one function + one line.
- Weights must total 100; a test checks this.
- Keep the rule names and weights from `PRD.md` unless Kaushal asks to change them.
- After any change to `rules.js`, run `npm test`.

## Content rules

- Use only facts found in the source URLs. Never invent prices, estates, numbers or claims.
- Every factual sentence carries a source tag like `[S1]`.
- Missing facts are listed as "needs input from Siolim", not guessed.

## Secrets

- No secrets in the repo, ever. API keys live in `.env`, which is git-ignored. `.env.example` holds names only.
- Never ask Kaushal to paste a key or token into the chat, and never print one.

## Do not touch without asking

- `RESEARCH.md` and `AUDIT.md` are final.
- The two pages in `pages/`: the raw file is never edited; the final file is hand-edited by Kaushal. Help only when he asks, and record that help honestly in `NOTES.md`.

## Talking to Kaushal

- Plain, simple English. Explain new terms the first time. Short answers, steps as numbered lists.
