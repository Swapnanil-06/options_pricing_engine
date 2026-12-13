# Strike Lab · Options Pricing Engine

**Price a European option, see which inputs move its value, and build an implied-volatility surface from market quotes.** Strike Lab implements Black–Scholes, five analytical Greeks, and implied-volatility inversion from scratch in JavaScript. It runs in a browser with no backend, API key, or build step.

![Strike Lab showing the option calculator, Delta curve, and implied-volatility heatmap with synthetic demo quotes](docs/strike-lab.webp)

## Quick start

Clone the repository and serve the `web/` folder over HTTP so the browser can load its JavaScript modules:

```sh
git clone https://github.com/Swapnanil-06/options_pricing_engine.git
cd options_pricing_engine
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Open [http://localhost:8000](http://localhost:8000). The default call is worth **5.30** in the same currency units as spot and strike. Switch to **Put** or change an input to see the price update. Click **Delta**, **Gamma**, **Vega**, **Theta**, or **Rho** to plot that Greek against spot while holding the other contract inputs fixed.

## Explore an implied-volatility surface

Each row is a time to expiry, each column is a strike, and each cell shows the annualized volatility that makes the model match one option price. Darker blue means higher implied volatility within the current grid. The app solves each cell independently; it does not interpolate missing quotes or smooth the surface.

| Data source | How to use it | Spot used by the surface |
| --- | --- | --- |
| Demo | Open the page or select **Use demo**. Quotes are synthetic. | Calculator spot |
| Historical SPXW | Load a daily HistoricalData.net options CSV. | The index close recorded in the file |
| Custom CSV | Load your own rows of `days,strike,type,price`. | Calculator spot |

### Replay a historical SPXW session

1. Download the [HistoricalData.net options sample](https://historicaldata.net/samples.html) and unzip it. `2022-09-15_options.csv` and `2022-10-13_options.csv` are two sessions verified with this app.
2. In **Implied volatility surface**, choose **Load CSV** and select one daily `*_options.csv` file, up to 20 MB. The surface displays its quote date and index close. Use **Call** or **Put** to switch sides.
3. Set the risk-free rate and dividend yield you want to assume for that session. The app does not fetch historical rates. Changing the calculator’s spot does not change the historical surface.

The import uses European-style, PM-settled SPXW contracts and takes the midpoint of positive, non-crossed bids and asks. It selects up to five available expiries nearest 7, 14, 30, 60 and 90 calendar days, and up to 21 strikes within 1.25% of the session close. A midpoint is an estimate, not a trade price. The sample is free to evaluate, but its [terms restrict redistribution](https://historicaldata.net/terms.html). No market quotes are bundled with this repository, and imported files stay in your browser.

### Load your own quotes

Use one underlying, date, and currency per file. Supply calendar days to expiry and an option price per unit, not a whole-contract premium multiplied by the contract multiplier:

```csv
days,strike,type,price
30,100,call,3.22
30,105,call,1.35
90,100,call,5.85
90,105,call,3.47
```

Use `call` or `put` for the type, with up to 30 expiries and 40 strikes per type. An absent quote appears as `—`. An incompatible price appears as **Invalid** rather than being forced into an implied-volatility value.

## What the model calculates

The [pricing engine](web/pricing.mjs) uses dividend-adjusted Black–Scholes with European exercise, continuously compounded rates and dividend yield, and calendar time on an ACT/365 basis. The implied-volatility solver checks the discounted price bounds, then bisects in total standard deviation. A price at the lower bound maps to 0%, the zero-volatility limit; a price at or above the upper bound has no finite solution.

| Greek | Displayed unit |
| --- | --- |
| Delta | Price change per one-unit increase in spot |
| Gamma | Delta change per one-unit increase in spot |
| Vega | Price change per one percentage-point increase in annualized volatility |
| Theta | Price change per calendar day elapsed |
| Rho | Price change per one percentage-point increase in the risk-free rate |

These are model estimates. American-style options can be exercised early and are outside this model. The app does not fetch a live feed, check arbitrage across quotes, or account for execution costs.

## Deploy to Cloudflare

### Pages

Connect the repository to a [Cloudflare Pages project](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/) and use:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | Leave blank (repository root) |
| Build command | `exit 0` |
| Build output directory | `web` |

For Direct Upload, upload `web/` so `index.html` is at the site root. The `docs/` folder and tests are not part of the deployed site.

### Workers Static Assets

The included [`wrangler.jsonc`](wrangler.jsonc) serves `web/` without a Worker script. Use `npx wrangler@4 dev` to preview locally and `npx wrangler@4 deploy --dry-run` to check the configuration without publishing. When ready, run `npx wrangler@4 deploy` from an authenticated Cloudflare session. For a Git-connected Worker, leave the build command blank and use `npx wrangler@4 deploy` as the deploy command.

## Run the tests

Use Node.js 20 or newer:

```sh
node --test
```

The suite checks benchmark call and put prices, Greeks against numerical derivatives, implied-volatility price bounds, sparse custom CSVs, and historical SPXW import rules. It uses no network or market data downloads.
