// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parseCSV, prepare, search } = require('../search.js');

const companies = prepare(parseCSV(fs.readFileSync(path.join(__dirname, '..', 'companies.csv'), 'utf8')));
const top = q => search(companies, q).results[0]?.company;

test('loads all rows', () => assert.strictEqual(companies.length, 600));

test('finds a misspelt name', () => assert.match(top('Vasundra Packging').name, /^Vasundhra Packaging/));

test('handles swapped letters and an extra space', () => {
  assert.match(top('Manthan Logitsics').name, /^Manthan Logistics/);
  assert.match(top('Blue Peak Chemicals').name, /^Bluepeak Chemicals/);
});

test('finds an old name', () => {
  const results = search(companies, 'Everline Foods').results;
  assert.ok(results.some(r => r.via === 'old' && r.company.name.startsWith('Quillon Agro')));
});

test('finds every company by its own number, first', () => {
  for (const c of companies) assert.strictEqual(top(c.company_number).company_number, c.company_number);
});

test('finds every company by its own name', () => {
  for (const c of companies) {
    assert.ok(search(companies, c.name).results.some(r => r.company === c), c.name);
  }
});

test('returns nothing for nonsense, and survives odd input', () => {
  assert.strictEqual(search(companies, 'qqqqzzzz').results.length, 0);
  assert.strictEqual(search(companies, 'Private Limited').kind, 'too-vague');
  for (const q of ['<script>', '!!!', 'x'.repeat(5000), 'a b c d e f g h i j k l']) {
    assert.doesNotThrow(() => search(companies, q));
  }
});

test('a short unrelated word does not match the start of a longer one', () => {
  assert.strictEqual(search(companies, 'tata').results.length, 0);
});
