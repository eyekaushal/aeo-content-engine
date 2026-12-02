# RESEARCH.md — How answer engines pick and cite sources

**Brand:** Siolim Speciality Coffee Roasters ([siolim.coffee](https://www.siolim.coffee/)), Indore · **Researched:** Dec 2026

## 1. How AI answer engines pick sources today

When someone asks ChatGPT, Perplexity or Google's AI a question, three things happen:

**Step 1: The engine searches the web.**
It doesn't answer from memory alone. It runs web searches first, often several related ones: Google calls this "query fan-out" ([Google](https://developers.google.com/search/docs/appearance/ai-features)) and builds it on its normal search ranking ([Google AI guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). Each engine uses its own crawler: ChatGPT uses OAI-SearchBot, and sites that block it don't appear in ChatGPT's answers ([OpenAI](https://developers.openai.com/api/docs/bots)); Perplexity uses PerplexityBot ([Perplexity](https://docs.perplexity.ai/docs/perplexitybot)).

**Step 2: It picks which pages to quote.**
An AI model reads the pages it found and chooses the passages it trusts. **The biggest factor is how high a page ranks in those search results.** In one benchmark, moving a page to the top of the search results lifted its position in the AI's answer about 8 times more than the best rewrite of the page's text did ([C-SEO Bench, NeurIPS 2025](https://arxiv.org/abs/2506.11097)).

**Step 3: It writes the answer and names its sources.**
The answer changes every time. *My own test:* I asked ChatGPT the same question 3 times, and Siolim was mentioned only once. That's why my audit counts how often a brand appears across several runs, not just yes or no.

**What this means for Siolim:** a well-written page helps once an engine *finds* it, but it can't make the engine find it. Two things matter before any page is read, so I cover them in `AUDIT.md`, not in the page checker:

- **Can the engines' crawlers reach the site?** *(Strong evidence: OpenAI, Perplexity and Google docs above.)* Siolim's robots.txt allows them.
- **Do other websites mention the brand?** *(Medium evidence.)* AI search strongly prefers third-party sources (reviews, articles, retailers) over a brand's own site, and favours big brands ([Chen et al. 2025](https://arxiv.org/abs/2509.08919)). For a small roaster like Siolim, this is probably the biggest gap.

## 2. Levers (each one = one checker rule)

Strength: **Strong** = engine's own docs or peer-reviewed controlled test · **Medium** = large observational study, or official advice without data · **Mixed** = good studies disagree · **Weak** = correlation/vendor only.

| # | Lever | Evidence | Strength | Rule (weight) |
|---|---|---|---|---|
| **L1** | **Answer first, in self-contained sentences.** Direct answer to the question in the opening ~150 words; sentences that make sense when lifted alone. | 44.2% of 18,012 ChatGPT citations come from the first 30% of a page ([Indig via SEL](https://searchengineland.com/chatgpt-citations-content-study-469483)). Microsoft: use "one- to two-sentence responses" and sentences that "make sense even when pulled out of context" ([Microsoft/Bing](https://about.ads.microsoft.com/en/blog/post/october-2025/optimizing-your-content-for-inclusion-in-ai-search-answers)). | **Medium** — big sample plus an engine's own advice agree, but the study is observational: it shows where citations land, not that moving the answer up causes them. | `answer_first` (20) |
| **L2** | **Every factual claim has a source.** No unsourced numbers, prices or origins. | Cite Sources lifted visibility +27% ([GEO, KDD '24](https://arxiv.org/abs/2311.09735)) — but C-SEO Bench found such edits "largely ineffective" on citation rank ([C-SEO Bench](https://arxiv.org/abs/2506.11097)). | **Mixed** — two peer-reviewed papers disagree on the ranking effect; kept at high weight because unsourced claims make a page unsafe to publish, whatever the ranking effect. | `claims_have_sources` (20) |
| **L3** | **Concrete facts, no vague hype.** Measurable facts (origin, altitude, price, roast date) instead of "world-class", "best", "cutting-edge". | Microsoft lists "unanchored claims such as 'next-gen' or 'cutting-edge'" as a mistake ([Microsoft](https://about.ads.microsoft.com/en/blog/post/october-2025/optimizing-your-content-for-inclusion-in-ai-search-answers)). Keyword stuffing *lowered* visibility −8% ([GEO](https://arxiv.org/html/2311.09735v3)). | **Medium** — official engine guidance plus one controlled result against stuffing; no study isolates "vague words" alone. | `no_vague_claims` (10) |
| **L4** | **Question-shaped headings + FAQ.** One H1, H2s phrased as real buyer questions, 3+ FAQ pairs. | Microsoft: headings as specific questions; "direct questions with clear answers" can be lifted directly ([Microsoft](https://about.ads.microsoft.com/en/blog/post/october-2025/optimizing-your-content-for-inclusion-in-ai-search-answers)). 68.7% of ChatGPT-cited URLs use sequential headings vs 23.9% of Google top results ([AirOps](https://www.airops.com/research/structuring-content-for-llms)). | **Medium** — Microsoft recommends it directly; the supporting data is a vendor correlation, not a controlled test. | `question_headings` (10), `has_faq` (10) |
| **L5** | **Visible freshness.** "Last updated" date within 12 months. | Adding only a newer date shifted rankings in 7 LLMs; up to 25% of pairwise preferences flipped ([Fang et al. 2025](https://arxiv.org/abs/2509.11353)) . Bing says up-to-date content matters for inclusion in AI answers ([Bing Webmaster Blog](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview)). | **Medium** — a clean controlled experiment, but on lab rerankers, not live ChatGPT/Perplexity. | `has_updated_date` (10) |
| **L6** | **Structured data that matches the page.** JSON-LD (FAQPage; Product with price) whose content is also visible. | ChatGPT shopping considers "structured metadata from first-party and third-party providers (e.g., price, product description)" ([OpenAI](https://help.openai.com/en/articles/11128490)). Google: not required for AI features; must match visible text ([Google](https://developers.google.com/search/blog/2025/05/succeeding-in-ai-search)). | **Medium for product questions, Weak otherwise** — OpenAI documents using product metadata for shopping, but I found no controlled study showing schema raises general AI citations. | `schema_valid` (10), `schema_matches_visible` (10) |

Weights add to 100 and follow evidence strength; they live in one `rules.js` file so any rule or weight can be changed in one line.

## 3. Hype I'm not using

| Claim | Why not |
|---|---|
| **llms.txt boosts AI visibility** | 97% of llms.txt files got zero requests; AI retrieval bots ~1% of requests ([Ahrefs, 137K sites](https://ahrefs.com/blog/llmstxt-study/)). Google: "You don't need to create new machine readable files" ([Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). |
| **Add statistics to rank higher** | GEO: +31% on a word-count metric; C-SEO Bench: statistics *lowered* rank in 19 of 24 settings ([C-SEO Bench](https://arxiv.org/html/2506.11097v3)). I use numbers for truth, not as a ranking trick. |
| **Special AEO/GEO hacks, chunking, rewriting for AI** | Google's own guide: not needed; treat it as ordinary SEO ([Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). |
| **Schema = AI ranking boost** | Not required by Google; no controlled evidence it lifts citations (L6). |

## 4. Limits

Most evidence is observational or from lab setups; GEO and C-SEO Bench disagree on content edits; engines change monthly; nothing here proves an effect size for one small Indian roaster. The audit and before/after re-checks are the real test.
