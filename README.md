# govaudit

Where federal and state money comes from, where it goes, and the records behind it. Neutral by design: every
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
| `states.py` | Census state finances, state tax collections and population, all 50 states | yearly |
| `california.py` | eBudget: the enacted budget by department and program | yearly |
| `california_bills.py` | The Legislature's public database, read by range request | daily |
| `california_vendors.py` | FI$Cal vendor payments | monthly |
| `check.py` | Fails if totals do not reconcile | every run |

`curated/tax-distribution.json` is transcribed by hand from published tables and needs a yearly update.
So does `curated/california-tax.json` (Franchise Tax Board). `curated/state-who-pays.json` is ITEP's *Who Pays?*, 7th edition.
`.github/workflows/update-data.yml` runs everything daily once it is on the default branch; `deploy.yml` publishes to GitHub Pages.

## Decisions worth knowing

- **Spending means net outlays.** USAspending's agency totals count gross commitments ($11.3T against
  $7.4T of outlays in fiscal 2026), so they are used only for recipients and awards, never for totals.
- **Purpose view.** Treasury publishes one total per budget function. `ingest/crosswalk.py` assigns its
  program lines to functions; the remainder is displayed as "Not itemized".
- **Payroll tax always counts both halves**, worker and employer, following Treasury's distribution tables.
- **Tax ÷ wealth growth is our estimate**, not a published statistic. See `ingest/wealth.py`.
- **The top-400 and richest-25 figures come from separate studies** with different definitions, and are
  set apart in the chart.

- **Only bills that moved are listed:** passed a chamber, scheduled in the House, or put to a recorded vote.
  Naming and ceremonial bills are folded away by a fixed title rule in `ingest/bills.py`.
- `CONGRESS_API_KEY` is an optional repository secret. Without it, bill status can be a day or two behind.

- **State surplus or deficit** is Census revenue minus spending without pensions, unemployment insurance,
  utilities and liquor stores. It is not a state's own budget balance.
- **California's budget total counts all funds**, so departments that pay each other are counted twice.
- **Maps avoid red and blue**, which read as parties.

- **Bill analysis is in trial.** `ingest/analyze.py` runs only by hand (workflow "Analyze bills") and has a spending cap.
  Output goes to `analysis/`, which the site does not publish.

## Not built yet

Bill analysis (pro, con, neutral), own records for states other than California (most to least populous), accounts and proposals.
