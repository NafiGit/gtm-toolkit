// Scrape ALL Google reviews for any business via the Google Search
// knowledge-panel "View all Google reviews" modal (more complete than Maps).
//
// Usage:
//   node src/scrape-reviews.js "<Business name + locality/city>"
//   node src/scrape-reviews.js "Blue Tokai Coffee Koramangala" --out blue-tokai
//
// Outputs (per business, never overwrites another):
//   reviews-<slug>.json, reviews-<slug>.csv
import { chromium } from 'playwright-extra';
import stealth from 'puppeteer-extra-plugin-stealth';
import fs from 'fs';

chromium.use(stealth());

const QUERY = process.argv[2];
if (!QUERY || QUERY.startsWith('--')) {
  console.error('Usage: node src/scrape-reviews.js "<Business name + locality/city>" [--out <basename>]');
  process.exit(1);
}
const outArg = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : QUERY;
const slug = outArg.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'reviews';
const OUT_JSON = `reviews-${slug}.json`;
const OUT_CSV = `reviews-${slug}.csv`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ctx = await chromium.launchPersistentContext('./chrome-profile', {
  headless: false, channel: 'chrome', viewport: null, locale: 'en-US', args: ['--start-maximized'],
});
const page = ctx.pages()[0] || (await ctx.newPage());

console.log(`Search: ${QUERY}`);
await page.goto('https://www.google.com/search?hl=en&q=' + encodeURIComponent(QUERY), { waitUntil: 'domcontentloaded' });
await sleep(3500);
for (const t of ['Accept all', 'I agree']) {
  const b = page.getByRole('button', { name: new RegExp(t, 'i') });
  if (await b.count().catch(() => 0)) { await b.first().click().catch(() => {}); await sleep(1500); break; }
}

// Open the reviews modal. Prefer the exact link, then the "<N> Google reviews" link.
let trigger = page.getByText('View all Google reviews', { exact: true }).first();
if (!(await trigger.count())) trigger = page.getByText(/^\s*[\d,]+\s+Google reviews\s*$/i).first();
if (!(await trigger.count())) trigger = page.getByRole('link', { name: /Google reviews/i }).first();
if (!(await trigger.count())) {
  console.log(`No Google reviews panel found for "${QUERY}".`);
  console.log('Tip: add the locality/city so Google shows the business knowledge panel, e.g. "<name> <area> <city>".');
  await ctx.close(); process.exit(2);
}
await trigger.scrollIntoViewIfNeeded().catch(() => {});
await trigger.click().catch(() => {});
await sleep(4000);
if (!(await page.locator('div.bwb7ce').count())) {
  const exact = page.getByText('View all Google reviews', { exact: true }).first();
  if (await exact.count()) { await exact.click().catch(() => {}); await sleep(3500); }
}

// Sort by newest if available.
const sortBtn = page.getByRole('button', { name: /Sort|Most relevant/i }).first();
if (await sortBtn.count().catch(() => 0)) {
  await sortBtn.click().catch(() => {});
  await sleep(1000);
  const newest = page.getByText(/^Newest$/).first();
  if (await newest.count().catch(() => 0)) { await newest.click().catch(() => {}); await sleep(2500); }
}

// Scroll the modal until the review count stops growing.
const rowSel = 'div.bwb7ce';
let last = 0, stable = 0;
for (let i = 0; i < 600 && stable < 8; i++) {
  await page.locator(rowSel).last().scrollIntoViewIfNeeded().catch(() => {});
  await page.evaluate(() => {
    const rows = document.querySelectorAll('div.bwb7ce');
    rows[rows.length - 1]?.scrollIntoView({ block: 'end' });
  }).catch(() => {});
  await sleep(700);
  const n = await page.locator(rowSel).count();
  if (n === last) stable++; else { stable = 0; last = n; }
  if (i % 5 === 0) process.stdout.write(`\r  loaded ${n} reviews...`);
}
process.stdout.write(`\r  loaded ${last} reviews total.            \n`);

// Expand truncated review text (inline "More" toggles).
await page.evaluate(() => {
  document.querySelectorAll('div.bwb7ce').forEach((r) => {
    [...r.querySelectorAll('a,span,div')].forEach((e) => {
      if ((e.textContent || '').trim() === 'More' && e.offsetParent !== null) e.click();
    });
  });
}).catch(() => {});
await sleep(1500);

const reviews = await page.evaluate(() => {
  return [...document.querySelectorAll('div.bwb7ce')].map((r) => {
    const author = r.querySelector('.Vpc5Fe')?.textContent?.trim() || null;
    const authorMeta = r.querySelector('.GSM50')?.textContent?.trim() || null;
    const ratingLabel = r.querySelector('[aria-label^="Rated"]')?.getAttribute('aria-label') || '';
    const rating = ratingLabel.match(/Rated\s+([\d.]+)/)?.[1] || null;
    let date = r.querySelector('.y3Ibjb, .k0Ysuc')?.textContent?.trim() || null;
    if (!date) {
      date = [...r.querySelectorAll('span,div')].map((e) => e.textContent?.trim())
        .find((t) => t && /\bago\b/i.test(t) && t.length < 25) || null;
    }
    const text = r.querySelector('.OA1nbd')?.textContent?.trim() || '';
    const ownerReply = r.querySelector('.PdaDLc')?.textContent?.trim() || null;
    const reviewId = r.querySelector('[data-review-id]')?.getAttribute('data-review-id') || r.getAttribute('data-id') || null;
    return { reviewId, author, rating: rating ? Number(rating) : null, date, text, authorMeta, ownerReply };
  });
});

if (!reviews.length) {
  console.log('\nPanel opened but 0 reviews extracted — Google may have shown a region-gated view. Try re-running.');
  await ctx.close(); process.exit(3);
}

const result = { query: QUERY, source: 'google-search-knowledge-panel', scrapedAt: new Date().toISOString(), count: reviews.length, reviews };
fs.writeFileSync(OUT_JSON, JSON.stringify(result, null, 2));

const esc = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/\n/g, ' ')}"`;
const cols = ['author', 'rating', 'date', 'text', 'authorMeta', 'ownerReply', 'reviewId'];
const csv = [cols.join(',')].concat(reviews.map((r) => cols.map((c) => esc(r[c])).join(','))).join('\n');
fs.writeFileSync(OUT_CSV, csv);

console.log(`\nSaved ${reviews.length} reviews -> ${OUT_JSON} + ${OUT_CSV}`);
await ctx.close();
