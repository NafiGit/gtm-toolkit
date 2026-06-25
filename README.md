# GTM Toolkit

**Go-to-market intelligence from public reviews.** Scrape **all** Google reviews for any business, run **aspect-based sentiment analysis**, and **benchmark against competitors** to find where you win, where you lose, and what customers actually care about — driven by a real, signed-in Chrome session for reliability.

Reviews are read from the **Google Search knowledge-panel "View all Google reviews" modal**, which is more complete than the Maps place page (some Maps pages show zero reviews even for businesses with hundreds).

## Features
- 📥 **Scrape any business** → `reviews-<slug>.json` + `.csv` (author, rating, date, full text, owner reply)
- 🧠 **Aspect-Based Sentiment Analysis** (price, speed, staff, quality, ambience, cleanliness, …) — a reproducible lexicon baseline
- 📊 **Competitive gap** — pass several businesses + a `--target` to see where the target wins/loses per aspect
- 🖥️ **Self-contained HTML dashboard** (gap chart + per-business heatmap)
- 🥷 Stealth + real Chrome profile to minimise bot friction

## Install
```bash
git clone https://github.com/NafiGit/gtm-toolkit.git
cd gtm-toolkit
npm install
npx playwright install chromium
```

## Usage

### 1. One-time Google sign-in (persists to `./chrome-profile`)
```bash
npm run login
# sign in to Google in the window that opens
```

### 2. Scrape a business
```bash
node src/scrape-reviews.js "<Business name + locality/city>"
# e.g.
node src/scrape-reviews.js "Blue Tokai Coffee Koramangala"
node src/scrape-reviews.js "Apollo Pharmacy MG Road Bangalore" --out apollo-mg
```
Include the locality/city so Google surfaces the business knowledge panel. Output: `reviews-<slug>.json` / `.csv`.

### 3. Analyze (single or competitive)
```bash
# single business
node src/analyze-absa.js reviews-blue-tokai-coffee-koramangala.json

# benchmark several, marking your target
node src/analyze-absa.js reviews-*.json --target "blue tokai"
```
Writes `absa.json` and prints a per-aspect table (with a competitive gap when `--target` is set).

### 4. Dashboard
```bash
node src/dashboard.js   # reads absa.json -> dashboard.html
```

## How it works
1. Searches Google for the business, opens the **"View all Google reviews"** modal.
2. Scrolls the review list (`div.bwb7ce`) until the count stabilises, expanding inline "More" toggles.
3. Extracts each row (author, rating, date, text, owner reply) to JSON/CSV.
4. ABSA: splits reviews into sentences, matches aspect terms, scores sentiment with a lexicon (negation-aware) and a star-rating fallback; net sentiment = `(pos − neg) / mentions`.

The aspect lists and sentiment lexicon live at the top of `src/analyze-absa.js` — edit them to fit your domain.

## Limitations & notes
- The Search reviews modal **caps scrolling around ~2,000** reviews for very large listings, so big businesses yield a large representative sample rather than literally every review.
- Runs **headful** (a real Chrome window opens) and uses a signed-in profile saved in `./chrome-profile` (git-ignored — it contains your cookies; never commit it).
- ABSA here is a transparent **lexicon baseline** — directional, not a fine-tuned transformer. Swap in an LLM/transformer pass for publication-grade results.
- Google's HTML class names change periodically; if extraction returns 0, the selectors in `src/scrape-reviews.js` may need updating.

## Legal / ethical
Scraping Google may be against Google's Terms of Service. This tool is intended for **low-volume, legitimate use** — e.g. a business analysing its **own** public reviews, academic research, or competitive analysis of **public** data. Respect rate limits and applicable laws. For production or high-volume needs, use the official **Google Places API**. No warranty; use at your own risk.

## License
MIT — see [LICENSE](LICENSE).
