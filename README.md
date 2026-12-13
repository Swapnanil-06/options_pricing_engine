# Strike Lab: Options Pricing Engine

Strike Lab is a browser workbench for European options. It implements Black–Scholes pricing, analytical Greeks, and implied-volatility inversion in plain JavaScript without a pricing library or build step.

## Run locally

From the repository root, serve the files over HTTP so the browser can load the JavaScript modules:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Open <http://localhost:8000>. With Node.js 20 or newer, run `node --test` to check the pricing and surface calculations.

## Explore a contract

Choose a call or put and enter spot, strike, calendar days to expiry, annualized volatility, the risk-free rate, and dividend yield. Prices use the same currency units as spot and strike. Rates and yields are continuously compounded and time uses ACT/365. Click any Greek to plot it against spot, holding the other inputs fixed.

Delta is per unit of spot; gamma is the change in delta per unit of spot. Vega and rho are per percentage point, and theta is per calendar day elapsed.

## Build an implied-volatility surface

The default heatmap uses synthetic quotes. To solve from your own quotes, load an unquoted CSV with this header and structure:

```csv
days,strike,type,price
30,100,call,3.22
30,105,call,1.35
90,100,call,5.85
90,105,call,3.47
```

Use quotes for one underlying and currency, with up to 30 expiries and 40 strikes per option type. The app uses the current spot, risk-free rate and dividend yield for every quote of the selected type. Each cell inverts its price independently; missing quotes stay blank, and prices outside the finite-volatility bounds show as invalid. A quote at the lower price bound maps to 0%, the zero-volatility limit. The heatmap does not interpolate, smooth, check arbitrage across quotes, or fetch market data. CSV files stay in the browser.
