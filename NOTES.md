# 📝 NOTES — What the tool got wrong, what I fixed, who wrote what

> **In one paragraph:** I generated a page for Siolim on *"best espresso blend for home baristas in India"*, a question where Siolim appeared in **0 of 6** AI-engine checks in my audit. The tool's draft scored **99/100**, but reading it as a buyer, and as ChatGPT would (first sentence only), showed real problems. I made **4 targeted replacements**, each tied to a lever from my research. Final score **100/100**, 0 unsupported claims. The most useful part of the whole exercise was **breaking my own checker** four times while building it.

---

## 📄 The page

| | |
|---|---|
| **Buyer question** | Best espresso blend for home baristas in India |
| **Why this question** | AUDIT.md gap 1: Siolim sells espresso blends but appeared in **0 / 6** checks |
| **Tool's draft** | the raw `.md` in `pages/` (**99 / 100**) |
| **My edited version** | `pages/final/espresso-blend.html` (**100 / 100**) |
| **Sources** | [S1] siolim.coffee · [S2] About page · [S3] Assagao Blend listing |

*I chose to show one page done properly, tool draft next to final version, so every change is easy to trace.*

---

## ❌ What the tool got wrong

The draft *looked* finished. It scored 99. These four problems only showed up when I read it like a person:

1. **The opening didn't answer the question.**
   It said Assagao is *"described as a daily espresso option crafted for home baristas."* That's a marketing line, and it never says where to buy.

2. **The price had the wrong source and no size.**
   *"Regular price of Rs. 980.00"* was cited to the homepage. On Shopify, "regular price" is often the crossed-out price.

3. **A brand claim was stated as fact.**
   *"Every bean is chosen with care for the planet."* The checker flagged it as unsupported, and it had nothing to do with espresso anyway.

4. **A slogan slipped past the checker.**
   *"Your daily espresso, elevated"* and *"crafted for espresso lovers"*: my hype-word list didn't include "elevated" or "crafted".

---

## ✏️ The 4 changes I made, and why

> I **replaced** sentences instead of rewriting the page, so it's clear what the tool got right and what needed a human.

### 1️⃣ Rewrote the opening → **L1 · Answer first**

| Before | After |
|---|---|
| *Siolim offers the Assagao Blend, described as a daily espresso option crafted for home baristas.* | **For home espresso, Siolim Speciality Coffee Roasters sells the Assagao Blend, available in espresso grind at siolim.coffee.** |

**Why:** AI engines quote the top of a page far more than the rest; **44.2%** of ChatGPT citations come from the first 30% of a page (RESEARCH.md, L1). So I treated the first sentence as *the* answer. If an engine quotes only this line, the buyer should know **what** to buy and **where**.

**What it taught me:** the old line *passed* my `answer_first` rule (brand + topic words present) but *failed* the real goal. A rule can be satisfied without the goal being met, and only a human read caught it.

---

### 2️⃣ Fixed the price and its source → **L2 · Every claim has a source**

| Before | After |
|---|---|
| *…a regular price of Rs. 980.00* [S1 = homepage] | **…Rs. 980.00 for 250 grams** [S3 = Assagao listing] |

**Why:** I checked the live product page myself: the price, the 250 g size, and that it's in stock. A wrong price on a brand's own page is exactly what an AI shopping answer would repeat to a buyer. **This was the most important fix, even though the checker had already passed the old version.**

---

### 3️⃣ Replaced an unsupported, off-topic section → **L2 · Sources** + **L4 · Question headings**

| Before | After |
|---|---|
| ***What is the sourcing approach?*** *Works with farmers to ensure fair trade practices… every bean chosen with care for the planet.* | ***Where can home baristas learn to make espresso?*** **Siolim opened the Siolim Barista School in January 2024 to teach baristas, home brewers, café owners and enthusiasts.** [S2] |

**Why:** it removed the page's only unsupported claim and kept the page about espresso. The new heading is a question a real home barista asks, which gives an answer engine one more thing to match.

---

### 4️⃣ Swapped a slogan for a fact → **L3 · Concrete facts, no hype**

| Before | After |
|---|---|
| *…described as "Your daily espresso, elevated" and crafted for espresso lovers and home baristas.* | **…features the Assagao Blend, sold in a grind size for espresso machines.** |

**Why:** an engine can't quote a slogan as an answer. It can quote a grind size.

---

## 📊 Score along the way

| Step | Score | What happened |
|---|---|---|
| Tool's draft | **99** | 1 unsupported claim |
| After my 4 edits | **97** ⬇️ | My edits made it *worse*: the checker read "980" and "980.00" as different numbers |
| After fixing the price wording + one duplicate FAQ | **100** ✅ | 0 unsupported claims |

**The 99 → 97 drop is my favourite finding.** The price was right; the rule was too literal. I worked around it by citing the exact text. The proper fix, comparing numbers as numbers, is the next change to the checker.

One warning stays on purpose: every source is Siolim's own site and the question says *"best"*, so the page **can't rank Siolim against other roasters**. It says that openly in a scope note instead of pretending.

---

## 🔧 How the tool changed while I built it

> I learned the most from the tool **failing**.

| Version | What went wrong | How I noticed | What I changed |
|---|---|---|---|
| **v1** | The checker gave **~100/100 to almost everything**, including a page whose "answer" was customer testimonials | Every question scored 100. That felt wrong, so I read the pages properly | The rules checked **form, not truth**. Sentences now cite specific facts, and numbers + key words are verified against them |
| **v2** | Testimonials and slogans used as facts (*"India's Finest"*, *"amazing job"*) | Reading the output | Facts are labelled *product / sourcing / price / testimonial / slogan*. Slogans banned, testimonials only with attribution |
| **v3** | *"Best roaster in India"* produced a company history instead of an answer | The checker failed it, correctly, but also had a key-word bug | Honest, scoped answers for comparison questions; key-word matching fixed |
| **v4** | *"Best **protein powder** in India"* + coffee URLs → a **100/100** page | I tried to break it on purpose | **Coverage gate**: no relevant facts → no page. "India" no longer counts as a topic word, and a "no" sentence isn't an answer |

✅ Tests now check that a good page scores **≥ 85**, a bad page (testimonials, hype, an invented number) scores **< 50**, and an off-topic question is **refused**.

---

## 🤝 AI vs me

| | |
|---|---|
| 🤖 **AI wrote** | First drafts: section text, headings, FAQ wording |
| ⚙️ **Code did (no AI)** | Fetching pages, fact IDs, JSON-LD, the "Last updated" date, source links, every score |
| 👤 **I did** | Picked the brand · ran the audit · chose the question from an audit gap · chose the sources · wrote the checker rules and weights from my research · verified price, size and stock on the live site · chose which 4 sentences to replace and wrote the replacements · broke the tool on purpose to find v1–v4 |

---

## ⚠️ What the tool still can't do

- **It checks that a claim matches its source, not that the source is right.** A wrongly extracted fact still passes.
- **It misses soft marketing words** like *"crafted"* or *"elevated"* unless they're on the list.
- **It can't tell if an opening is useful when quoted alone.** That's still a human read.
- **It compares numbers as text** ("980" ≠ "980.00"). Known, not yet fixed.
- **It can't prove a price belongs to a size**, only that both numbers appear on the page. I confirmed the pairing by hand.
- **With only brand-owned sources, it can't fairly answer "best" questions.** It can only say so honestly.

> **The big one:** a score of 100 doesn't mean Siolim will get cited. My research shows that being *found and trusted* (search ranking, third-party mentions) matters more than how a page is written. The real test is to **re-run the AUDIT.md questions 2–4 weeks after this page goes live** and see whether the 0 / 6 moves.
