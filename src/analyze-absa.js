// Aspect-Based Sentiment Analysis (lexicon baseline) over one or more scraped
// review files, with an optional competitive net-sentiment gap vs a target.
//
// Usage:
//   node src/analyze-absa.js reviews-acme.json
//   node src/analyze-absa.js reviews-*.json --target acme
//
// Method: sentence-level aspect-term matching + lexicon sentiment with negation
// handling + star-rating fallback. Net sentiment = (pos - neg) / mentions.
// Reproducible lexicon baseline (not a transformer). Edit ASPECTS/POS/NEG to retune.
import fs from 'fs';

const args = process.argv.slice(2);
const targetArg = args.includes('--target') ? args[args.indexOf('--target') + 1] : null;
const files = args.filter((a) => a.endsWith('.json') && fs.existsSync(a));
if (!files.length) {
  console.error('Usage: node src/analyze-absa.js <reviews-*.json ...> [--target <name-substring>]');
  process.exit(1);
}

const ASPECTS = {
  'Price / value': ['price', 'prices', 'pricing', 'cost', 'charge', 'charges', 'charged', 'affordable', 'reasonable', 'cheap', 'expensive', 'overcharg', 'overpriced', 'value', 'money', 'worth', 'refund'],
  'Speed / wait time': ['quick', 'quickly', 'fast', 'prompt', 'immediate', 'instantly', 'same day', 'within', 'on time', 'timely', 'delay', 'slow', 'took long', 'waiting', 'wait time', 'turnaround'],
  'Staff / service': ['staff', 'service', 'team', 'behaviour', 'behavior', 'polite', 'rude', 'friendly', 'professional', 'courteous', 'helpful', 'support', 'attitude', 'responsive'],
  'Quality': ['quality', 'fresh', 'clean', 'dirty', 'perfect', 'perfectly', 'excellent', 'poor', 'best', 'worst', 'amazing', 'authentic'],
  'Ambience / place': ['ambience', 'ambiance', 'atmosphere', 'place', 'interior', 'seating', 'crowd', 'noisy', 'cozy', 'decor', 'vibe', 'space'],
  'Wait / queue': ['queue', 'reservation', 'booking', 'appointment', 'slot', 'token', 'crowded'],
  'Cleanliness / hygiene': ['clean', 'hygiene', 'hygienic', 'dirty', 'unclean', 'tidy', 'sanit'],
  'Communication': ['call', 'whatsapp', 'responded', 'reply', 'replied', 'follow up', 'updates', 'informed', 'no response'],
};

const POS = new Set('good great excellent best amazing awesome perfect perfectly happy satisfied recommend recommended highly wonderful fantastic smooth reliable reasonable affordable genuine professional polite friendly helpful quick fast prompt fixed resolved solved trustworthy honest transparent worth superb nice love loved thankful thanks thank impressed courteous neat clean fair exceeded exceptional top outstanding brilliant efficient seamless delighted pleased grateful knowledgeable skilled expert glad comfortable tasty delicious fresh cozy'.split(' '));
const NEG = new Set('bad worst poor terrible horrible rude slow delay delayed expensive overcharged overcharge overpriced cheat cheated scam fraud fake duplicate disappointed disappointing waste wasted avoid unprofessional careless damage damaged broke broken problem problems issue issues pathetic useless unhappy refused ignored misbehaved loot looted fooled regret worse untrustworthy dirty unclean noisy cold stale bland rip arrogant nightmare frustrating unreliable faulty defective'.split(' '));
const NEGATORS = new Set('not no never dont don doesnt doesn didnt didn wont won cant can couldnt couldn wasnt wasn isnt isn arent aren without hardly neither nor nothing'.split(' '));

const tokenize = (s) => (s.toLowerCase().match(/[a-z']+/g) || []);
const splitSentences = (t) => t.split(/(?<=[.!?])\s+|·|\n|;/).map((s) => s.trim()).filter(Boolean);
function sentiment(sentence) {
  const toks = tokenize(sentence);
  let score = 0, hits = 0;
  for (let i = 0; i < toks.length; i++) {
    let v = POS.has(toks[i]) ? 1 : NEG.has(toks[i]) ? -1 : 0;
    if (v) { for (let j = Math.max(0, i - 3); j < i; j++) if (NEGATORS.has(toks[j])) { v *= -1; break; } score += v; hits++; }
  }
  return { score, hits };
}
const matchers = Object.entries(ASPECTS).map(([name, terms]) => ({
  name, re: new RegExp('\\b(' + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'i'),
}));

const data = {}, meta = {};
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const name = j.query || f.replace(/\.json$/, '');
  meta[name] = { reviews: (j.reviews || []).length, sumRating: 0, rated: 0 };
  data[name] = {};
  for (const r of j.reviews || []) {
    if (r.rating) { meta[name].sumRating += r.rating; meta[name].rated++; }
    if (!r.text) continue;
    for (const s of splitSentences(r.text)) {
      const matched = matchers.filter((m) => m.re.test(s));
      if (!matched.length) continue;
      const { score, hits } = sentiment(s);
      let pol = score > 0 ? 1 : score < 0 ? -1 : 0;
      if (pol === 0 && hits === 0) pol = r.rating >= 4 ? 1 : r.rating <= 2 ? -1 : 0;
      for (const m of matched) {
        const d = (data[name][m.name] ||= { pos: 0, neg: 0, mentions: 0 });
        d.mentions++; if (pol > 0) d.pos++; else if (pol < 0) d.neg++;
      }
    }
  }
}

const businesses = Object.keys(meta);
const target = targetArg ? businesses.find((b) => b.toLowerCase().includes(targetArg.toLowerCase())) : null;
const net = (d) => d && d.mentions ? Number((((d.pos - d.neg) / d.mentions) * 100).toFixed(1)) : null;

const aspects = Object.keys(ASPECTS).map((a) => {
  const per = Object.fromEntries(businesses.map((b) => [b, { net: net(data[b]?.[a]), mentions: data[b]?.[a]?.mentions || 0 }]));
  let target_net = null, comp_mean = null, gap = null;
  if (target) {
    target_net = per[target].net;
    const others = businesses.filter((b) => b !== target).map((b) => per[b].net).filter((x) => x !== null);
    comp_mean = others.length ? Number((others.reduce((s, x) => s + x, 0) / others.length).toFixed(1)) : null;
    gap = (target_net !== null && comp_mean !== null) ? Number((target_net - comp_mean).toFixed(1)) : null;
  }
  return { aspect: a, target_net, comp_mean, gap, per_business: per };
});
if (target) aspects.sort((x, y) => (y.gap ?? -999) - (x.gap ?? -999));

const out = {
  target,
  businesses: businesses.map((b) => ({ name: b, reviews: meta[b].reviews, avg_rating: meta[b].rated ? Number((meta[b].sumRating / meta[b].rated).toFixed(2)) : null })),
  aspects,
};
fs.writeFileSync('absa.json', JSON.stringify(out, null, 2));

console.log(`\nBusinesses: ${businesses.map((b) => `${b} (${meta[b].reviews})`).join(', ')}`);
if (target) {
  console.log(`\nTarget: ${target}\n`);
  console.log('ASPECT'.padEnd(22), 'TARGET'.padStart(7), 'COMP'.padStart(7), 'GAP'.padStart(7));
  for (const a of aspects) console.log(a.aspect.padEnd(22), String(a.target_net ?? '—').padStart(7), String(a.comp_mean ?? '—').padStart(7), String(a.gap ?? '—').padStart(7));
} else {
  for (const a of aspects) console.log(`${a.aspect.padEnd(22)} ${businesses.map((b) => `${b}:${a.per_business[b].net ?? '—'}`).join('  ')}`);
}
console.log('\nWrote absa.json');
