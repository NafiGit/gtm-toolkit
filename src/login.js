// One-time Google sign-in: opens a real Chrome window and persists the session
// to ./chrome-profile so the scraper can read review panels reliably.
// Usage: node src/login.js   (then sign in to Google in the window that opens)
import { chromium } from 'playwright-extra';
import stealth from 'puppeteer-extra-plugin-stealth';

chromium.use(stealth());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ctx = await chromium.launchPersistentContext('./chrome-profile', {
  headless: false,
  channel: 'chrome',
  viewport: null,
  locale: 'en-US',
  args: ['--start-maximized'],
});
const page = ctx.pages()[0] || (await ctx.newPage());
await page.goto('https://accounts.google.com/', { waitUntil: 'domcontentloaded' });

console.log('>> Sign in to Google in the open window. Waiting up to 4 minutes...');
let signedIn = false;
for (let i = 0; i < 48; i++) {
  await sleep(5000);
  try {
    const cookies = await ctx.cookies('https://www.google.com');
    if (cookies.some((c) => c.name === 'SID' || c.name === '__Secure-1PSID')) { signedIn = true; break; }
  } catch { /* ignore */ }
}
console.log(signedIn ? 'Signed in — session saved to ./chrome-profile' : 'Sign-in not detected (you can still continue if you logged in).');
await ctx.close();
