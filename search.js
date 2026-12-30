// Search logic only: no page code here, so it can be tested with Node.

// Legal endings say nothing about which company is meant, so they are ignored.
const LEGAL_WORDS = new Set(['private', 'pvt', 'limited', 'ltd', 'llp']);

function parseCSV(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows[rows.length - 1].push(cell); cell = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows[rows.length - 1].length) rows[rows.length - 1].push(cell);
  const [head, ...body] = rows.filter(r => r.length > 1);
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

function words(text) {
  return text.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').filter(w => w && !LEGAL_WORDS.has(w));
}

// Number of typos between two strings. A swapped pair ("tradnig") counts as one.
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// Longer words are allowed more typos. Very short ones none.
const allowedTypos = w => (w.length <= 3 ? 0 : w.length <= 6 ? 1 : 2);

// How well one typed word matches one word of a name, from 0 to 1.
function wordScore(q, w) {
  if (q === w) return 1;
  if (w.startsWith(q)) return 0.9;
  const max = allowedTypos(q);
  if (!max) return 0;
  const full = distance(q, w);
  if (full <= max) return 0.85 - 0.15 * full;
  // A typo in a half-typed word, e.g. "vasundr" for "vasundhra".
  // Only from 5 letters: with 4, "tata" would match "tarangini".
  if (q.length >= 5 && w.length > q.length && distance(q, w.slice(0, q.length)) <= 1) return 0.6;
  return 0;
}

// Score a typed query against one name. "matched" is the share of typed words found.
function nameScore(query, name) {
  const used = new Set();
  let total = 0, found = 0;
  for (const q of query) {
    let best = 0, at = -1;
    name.forEach((w, i) => {
      const s = used.has(i) ? 0 : wordScore(q, w);
      if (s > best) { best = s; at = i; }
    });
    if (at >= 0) { used.add(at); total += best; found++; }
  }
  // A missing or extra space: "blue peak" or "manthanlogistics".
  const a = query.join(''), b = name.join('');
  let joined = 0;
  if (a.length >= 5) {
    if (b.startsWith(a)) joined = 0.9;
    else if (distance(a, b) <= allowedTypos(a)) joined = 0.7;
  }
  const byWord = total / query.length;
  const matched = joined ? 1 : found / query.length;
  // Small bonus when the name has few words the person did not type.
  const score = Math.max(byWord, joined) + 0.1 * (used.size / name.length);
  return { score, matched };
}

function prepare(rows) {
  return rows.map(c => ({ ...c, nameWords: words(c.name), oldWords: words(c.old_name) }));
}

function looksLikeNumber(raw) {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  return /^[LU]\d{3,}[A-Z0-9]*$/.test(s) || /^\d{5,}$/.test(s) ? s : null;
}

function byNumber(companies, num) {
  let hits = companies.filter(c => c.company_number.includes(num))
    .map(c => ({ company: c, score: 2, via: 'number' }));
  if (!hits.length && num.length >= 15) {
    hits = companies.map(c => ({ company: c, d: distance(num, c.company_number) }))
      .filter(x => x.d <= 2)
      .map(x => ({ company: x.company, score: 1 - 0.1 * x.d, via: 'number-typo' }));
  }
  return hits;
}

// Ties between identical names: active companies first, then the newest.
function order(a, b) {
  return b.score - a.score
    || (b.company.status === 'Active') - (a.company.status === 'Active')
    || b.company.incorporated.localeCompare(a.company.incorporated);
}

// Returns { kind, results, close }. Filters are applied by the page, not here.
function search(companies, raw) {
  const text = raw.trim().slice(0, 150);
  if (!text) {
    const all = companies.map(company => ({ company, score: 0 }))
      .sort((a, b) => a.company.name.localeCompare(b.company.name) || order(a, b));
    return { kind: 'all', results: all, close: [] };
  }
  const num = looksLikeNumber(text);
  if (num) return { kind: 'number', results: byNumber(companies, num).sort(order), close: [] };

  const query = words(text).slice(0, 10);
  if (!query.length || query.join('').length < 2) return { kind: 'too-vague', results: [], close: [] };

  const results = [], close = [];
  for (const company of companies) {
    const now = nameScore(query, company.nameWords);
    const old = company.oldWords.length ? nameScore(query, company.oldWords) : { score: 0, matched: 0 };
    // The current name wins a tie with an old name.
    const useOld = old.matched > now.matched || (old.matched === now.matched && old.score - 0.05 > now.score);
    const best = useOld ? old : now;
    const hit = { company, score: best.score - (useOld ? 0.05 : 0), via: useOld ? 'old' : 'name' };
    if (best.matched === 1) results.push(hit);
    else if (best.matched >= 0.5) close.push(hit);
  }
  return { kind: 'name', results: results.sort(order), close: close.sort(order).slice(0, 5) };
}

if (typeof module !== 'undefined') module.exports = { parseCSV, prepare, search, distance, words };
