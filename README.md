# Company search

Search 600 made-up companies by name, old name or company number, with spelling mistakes allowed. Filter by state and status.

## Run it

    python3 -m http.server 8000

Open http://localhost:8000. Opening index.html by double-click will not work, because the browser blocks loading the CSV from a file.

## Test it

    node --test

## How it works

1. `app.js` loads `companies.csv` in the browser.
2. `search.js` cleans each name (lower case, no punctuation, no "Private Limited").
3. Each typed word is matched to a word in the current or old name, allowing one or two typos by length.
4. Company numbers are matched exactly or in part first, then with up to two typos.
5. The page filters by state and status and draws the results.

## Limits

All searching happens in the browser. That suits 600 rows. For every Indian company it would need a server and a search index.
