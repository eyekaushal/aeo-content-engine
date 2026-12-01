# RESEARCH.md — How answer engines pick and cite sources

**Brand:** Siolim Speciality Coffee Roasters ([siolim.coffee](https://www.siolim.coffee/)), Indore · **Researched:** Dec 2026

## 1. How engines pick sources today

1. **Retrieve.** The engine searches its index. Google AI Overviews/AI Mode run a "query fan-out" of related sub-searches ([Google](https://developers.google.com/search/docs/appearance/ai-features)) and sit on Google's core ranking systems ([Google AI guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). ChatGPT search uses OAI-SearchBot; blocked sites aren't shown in answers ([OpenAI](https://developers.openai.com/api/docs/bots)). Perplexity uses PerplexityBot ([Perplexity](https://docs.perplexity.ai/docs/perplexitybot)).
2. **Select.** An LLM reads the retrieved passages and decides what to quote. **Where a page sits in the retrieved list matters most**: moving a document to position 1 in the LLM's context gave +2.77 rank (retail), while the best content edit gave +0.36 ([C-SEO Bench, NeurIPS 2025](https://arxiv.org/abs/2506.11097)).
3. **Answer + cite.** Output is non-deterministic. *My test:* the same ChatGPT prompt, run 3×, mentioned Siolim once (run 2, side list). So the audit records a **rate over runs**, not yes/no.

**Takeaway:** on-page writing helps engines *use* a page once retrieved; it can't replace being retrievable and trusted. Two things sit outside any single page and are handled in `AUDIT.md`, not the checker: **crawl access** (Strong — OpenAI, Perplexity and Google docs above) and **earned third-party mentions** (Medium — AI search shows a "systematic and overwhelming bias towards Earned media" and a big-brand bias that niche players must overcome, [Chen et al. 2025](https://arxiv.org/abs/2509.08919)). For a small roaster like Siolim, the second is likely the biggest gap.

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
