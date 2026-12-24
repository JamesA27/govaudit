# govaudit

Where federal money comes from, where it goes, and the records behind it. Neutral by design: every
number links to its source, estimates are labelled, and gaps are shown.

## Run it

```
npm install
npm run dev          # http://localhost:3000
npm run build        # static site in out/
```

## Data

`ingest/` needs only Python 3. Each script writes JSON to `public/data`.

| Script | Source | Changes |
|---|---|---|
| `treasury.py` | Monthly Treasury Statement, tables 4, 5 and 9 | monthly |
| `evidence.py` | USAspending recipients and awards; Federal Register documents | daily |
| `wealth.py` | Federal Reserve Distributional Financial Accounts | quarterly |
| `bills.py` | GovInfo bulk bill status, House Clerk and Senate roll calls, House floor schedule | daily |
| `check.py` | Fails if totals do not reconcile | every run |

`curated/tax-distribution.json` is transcribed by hand from published tables and needs a yearly update.
`.github/workflows/update-data.yml` runs everything daily once it is on the default branch; `deploy.yml` publishes to GitHub Pages.

## Decisions worth knowing

- **Spending means net outlays.** USAspending's agency totals count gross commitments ($11.3T against
  $7.4T of outlays in fiscal 2026), so they are used only for recipients and awards, never for totals.
- **Purpose view.** Treasury publishes one total per budget function. `ingest/crosswalk.py` assigns its
  program lines to functions; the remainder is displayed as "Not itemized".
- **Tax ÷ wealth growth is our estimate**, not a published statistic. See `ingest/wealth.py`.
- **The top-400 and richest-25 figures come from separate studies** with different definitions, and are
  set apart in the chart.

- **Only bills that moved are listed:** passed a chamber, scheduled in the House, or put to a recorded vote.
  Naming and ceremonial bills are folded away by a fixed title rule in `ingest/bills.py`.
- `CONGRESS_API_KEY` is an optional repository secret. Without it, bill status can be a day or two behind.

## Not built yet

Bill analysis (pro, con, neutral), states (most to least populous), accounts and proposals.
