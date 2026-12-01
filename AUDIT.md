# AUDIT.md — Is Siolim cited by AI answer engines?

**Brand:** Siolim Speciality Coffee Roasters ([siolim.coffee](https://www.siolim.coffee/)) · **Run:** 1 Dec 2026, from India · **Raw answers:** [`audit/audit-raw.pdf`](audit/audit-raw.pdf) (full copy-paste of every answer, 214 pages)

**Method.** 7 real buyer questions × 4 free engines. ChatGPT free (Temporary Chat) run **3×** per question because answers vary between runs; Perplexity, Gemini and Google (AI Overview) run once. 42 checks total. "Named" = Siolim appears by name in the answer; position given where it's a ranked list.

## 1. Results

| # | Buyer question | ChatGPT (3 runs) | Perplexity | Gemini | Google AI Overview | Who won instead |
|---|---|---|---|---|---|---|
| Q1 | Best barrel-aged coffee in India | **2/3** (#1, #4) | **#1 "best overall"** | — | — | Genetics, Naivo, El Bueno, Fraction 9, Caffeine Baar, Toffee Coffee |
| Q2 | Where to buy Excelsa beans in India | **3/3** (#2–#4) | — | side note | **named first**, cites siolim.coffee | Blue Tokai, Bean By Nation, Monsoon, Genetics/Something's Brewing |
| Q3 | Best espresso blend for home baristas | 0/3 | — | — | — | Blue Tokai Silver Oak, Third Wave El Diablo, El Bueno, Bombay Island |
| Q4 | Fruity light roast with floral notes | **1/3** (#3) | — | — | source only, **not named** | Grey Soul, Bloom, Dream Hill |
| Q5 | Medium roast for beginners, French press | 0/3 | — | — | — | Blue Tokai, Third Wave, Bili Hu, Sidapur |
| Q6 | Best specialty roaster in Indore | **3/3 (#1)** | **#1** | **#1** | **#1** | — |
| Q7 | Roasters buying directly from farmers | 0/3 | — | — | — | Black Baza, Corridor Seven, Blue Tokai, Araku, Kapi Kottai |

**Visibility: 15 / 42 checks (36%)** — ChatGPT 9/21, Perplexity 2/7, Gemini 2/7, Google 2/7.

**Pattern:** Siolim wins where it is *unique* (Indore, Excelsa, barrel-aged) and is invisible where buyers ask *everyday use-case* questions (espresso, French press) or *values* questions (direct trade) — even though it sells espresso blends, French-press grinds and claims direct sourcing.

**Most-cited third-party sources** across the losing questions: indiancoffeebeans.com, coffeebeansindia, indiancoffeeguide.com, amazon.in, graycup.in, reddit.com, somethingsbrewing.in (see raw answers). In my searches I found Siolim on caramelly.in, district.in and in press ([Homegrown](https://homegrown.co.in/homegrown-supply/siolims-artisanal-roasts-are-bringing-a-community-driven-approach-to-central-indian-coffee), [Restaurant India](https://www.restaurantindia.in/news/siolim-specialty-coffee-roasters-aims-for-global-recognition-with-unique-indian-coffee-blends)), but **no listing on Amazon or indiancoffeebeans.com turned up**.

## 2. Top 5 gaps (ranked by buyer reach × how fixable)

| Rank | Gap | Evidence | Lever | Fix |
|---|---|---|---|---|
| **1** | **No page answers everyday brewing questions.** Siolim sells espresso blends (Anjuna, Assagao) and French-press grinds, but has no page answering "best espresso blend for home" or "beginner French press coffee". | Q3 + Q5: **0/12** checks. | **L1** answer first, **L4** question headings + FAQ | Answer-first guide pages per question → **the content tool's main job** |
| **2** | **Direct-sourcing story isn't told as an answer.** Siolim's Partner Farms page names estates (Sangameshwar, Ratnagiri, Raxidi Lobo), but Q7 winners publish *how* the relationship works (e.g. Black Baza paying 1.2–1.4× market rates; Corridor Seven "no middlemen") and engines quote those specifics. | Q7: **0/6**, despite direct sourcing being Siolim's core story. | **L3** concrete facts, **L1** answer first | One answer-first page: "Does Siolim buy directly from farmers?" — estates, how lots are bought, what's paid or how long the partnership runs (facts Siolim must supply) |
| **3** | **Absent from the third-party sites engines actually cite.** Retailers and roundups (indiancoffeebeans, Amazon, graycup, Reddit) supply most citations on competitive questions. | Q3, Q4, Q5, Q7 sources. | Off-page: earned mentions (RESEARCH §1) | List on 2–3 cited retailers; pitch roundup writers. Not fixable by the tool |
| **4** | **Read but not credited.** Google used siolim.coffee as a source for Q4 but recommended other brands; fruity microlots (Ripple, Stillness, Aster) surfaced in only 1 of 6 checks. | Q4 Google source [3]; Q4 1/6. | **L1** self-contained sentences that name the brand + product, **L6** Product schema | Product pages that state "Siolim Ripple is a light roast with stone-fruit and floral notes" in plain text, plus Product JSON-LD |
| **5** | **Missing from shopping-card answers.** Gemini and Google answer Q1 with product cards (price + seller) from other roasters; Siolim's Madeera never appears there, though it wins Q1 on ChatGPT and Perplexity. | Q1 Gemini + Google. | **L6** structured product data | Product schema with price/availability; Google Merchant Center feed ([Google guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)) |

**What's already working (don't break it):** local presence (Q6 — #1 on all four engines; Google Business Profile 4.2★ with ~1.2K reviews) and unique products with clear pages (Q2 Excelsa page is cited directly). **Crawl access: OK.** [siolim.coffee/robots.txt](https://www.siolim.coffee/robots.txt) (standard Shopify file) allows all crawlers on products, collections, pages and blogs; it blocks only cart, checkout, account and admin, and names no AI bot. Google and Perplexity both cite siolim.coffee directly.

## 3. Limits

One snapshot on one day; 3 runs only on ChatGPT, 1 elsewhere; Gemini and Google were run logged in, so results may be personalised; Google AI Overview didn't name a brand on several questions; "not found on Amazon" means not found in my searches, not proven absent.

Pages built with the tool target gaps **1, 2 and 4**; gaps **3 and 5** need work outside the page.
