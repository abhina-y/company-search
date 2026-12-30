// Page code: reads the inputs, calls search(), draws the results.
const $ = id => document.getElementById(id);
const PAGE = 20;
let companies = [], nameCounts = {}, shown = PAGE;

// All text goes in through textContent, so typed or CSV text never runs as HTML.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const date = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function money(value) {
  const n = Number(value);
  const short = x => Number(x.toFixed(2));
  return n >= 1e7 ? `₹${short(n / 1e7)} crore` : `₹${short(n / 1e5)} lakh`;
}

function card({ company: c, via }) {
  const li = el('li', 'card');
  const top = el('div', 'top');
  top.append(el('h2', '', c.name), el('span', 'status ' + c.status.toLowerCase().replace(/ /g, '-'), c.status));
  li.append(top);
  if (c.old_name) li.append(el('p', via === 'old' ? 'old hit' : 'old', (via === 'old' ? 'Matched old name: ' : 'Formerly: ') + c.old_name));

  const facts = el('dl');
  for (const [label, value] of [['State', c.state], ['Incorporated', date(c.incorporated)], ['Paid-up capital', money(c.paid_up_capital_inr)], ['Company number', c.company_number]]) {
    const pair = el('div');
    pair.append(el('dt', '', label), el('dd', '', value));
    facts.append(pair);
  }
  li.append(facts);

  const twins = nameCounts[c.name] - 1;
  if (twins) li.append(el('p', 'twins', `${twins} other ${twins === 1 ? 'company has' : 'companies have'} this exact name. Check the state, date and number.`));
  return li;
}

function action(text, run) {
  const b = el('button', 'link', text);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}

function render() {
  const q = $('q').value, state = $('state').value, status = $('status').value;
  const found = search(companies, q);
  const passes = r => (!state || r.company.state === state) && (!status || r.company.status === status);
  const list = found.results.filter(passes);
  const summary = $('summary'), results = $('results');
  results.replaceChildren();
  summary.replaceChildren();
  let visible = list;

  const clearFilters = () => { $('state').value = ''; $('status').value = ''; update(); };

  if (found.kind === 'too-vague') {
    summary.textContent = 'Type a distinctive part of the name, such as “Manthan”. Words like “Private Limited” match almost everything.';
  } else if (list.length) {
    summary.append(found.kind === 'all'
      ? `${list.length} companies, A to Z`
      : `${list.length} ${list.length === 1 ? 'match' : 'matches'}`);
    if (found.results[0].via === 'number-typo') summary.append('. No exact number, so these are the closest.');
  } else if (found.results.length) {
    const n = found.results.length;
    summary.append(`Nothing with these filters, but ${n} ${n === 1 ? 'match' : 'matches'} without them. `, action('Clear filters', clearFilters));
  } else {
    visible = found.close.filter(passes);
    const what = q.trim() ? `No company matches “${q.trim().slice(0, 60)}${q.trim().length > 60 ? '…' : ''}”.` : 'No companies have this state and status.';
    const tip = !q.trim() ? '' : found.kind === 'number'
      ? ' Check the digits, or search by name.'
      : ' Try one distinctive word, or the old name or company number.';
    summary.append(what + tip);
    if (state || status) summary.append(' ', action('Clear filters', clearFilters));
    if (visible.length) summary.append(el('strong', 'close', 'Partial matches, which may not be what you want:'));
  }

  results.append(...visible.slice(0, shown).map(card));
  $('more').hidden = visible.length <= shown;
}

// Runs on every change. The address bar keeps the search, so it can be shared.
function update() {
  shown = PAGE;
  const params = new URLSearchParams();
  for (const id of ['q', 'state', 'status']) if ($(id).value) params.set(id, $(id).value);
  history.replaceState(null, '', params.size ? '?' + params : location.pathname);
  render();
}

async function start() {
  try {
    const response = await fetch('companies.csv');
    if (!response.ok) throw new Error(response.status);
    companies = prepare(parseCSV(await response.text()));
  } catch {
    $('summary').textContent = 'The company list could not be loaded. Check your connection and reload the page.';
    return;
  }
  for (const c of companies) nameCounts[c.name] = (nameCounts[c.name] || 0) + 1;
  for (const [id, key] of [['state', 'state'], ['status', 'status']]) {
    for (const v of [...new Set(companies.map(c => c[key]))].sort()) $(id).append(new Option(v, v));
  }
  const params = new URLSearchParams(location.search);
  for (const id of ['q', 'state', 'status']) if (params.has(id)) $(id).value = params.get(id);

  let timer;
  $('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 150); });
  $('state').addEventListener('change', update);
  $('status').addEventListener('change', update);
  $('form').addEventListener('submit', e => { e.preventDefault(); update(); });
  $('more').addEventListener('click', () => { shown += PAGE; render(); });
  for (const b of document.querySelectorAll('[data-q]')) {
    b.addEventListener('click', () => { $('q').value = b.dataset.q; $('state').value = ''; $('status').value = ''; update(); });
  }
  render();
}

start();
