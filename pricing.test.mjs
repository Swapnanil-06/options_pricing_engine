import assert from 'node:assert/strict';
import test from 'node:test';
import { blackScholes, impliedVolatility } from './web/pricing.mjs';
import { parseQuoteFile, volatilitySurface } from './web/surface.mjs';

function near(actual, expected, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected} by more than ${tolerance}`);
}

test('one-year Black–Scholes benchmark prices and implied volatility', () => {
  const option = { spot: 100, strike: 100, rate: 0.05, time: 1, volatility: 0.2 };
  for (const [type, price] of [['call', 10.4505835722], ['put', 5.5735260223]]) {
    near(blackScholes({ ...option, type }).price, price);
    near(impliedVolatility({ ...option, type }, price), 0.2);
  }
});

test('Greeks match price derivatives with dividends and negative rates', () => {
  const base = { spot: 118, strike: 103, time: 0.63, rate: -0.012, dividend: 0.037, volatility: 0.29 };
  for (const type of ['call', 'put']) {
    const option = { ...base, type };
    const output = blackScholes(option);
    const price = (field, offset) => blackScholes({ ...option, [field]: option[field] + offset }).price;
    const slope = (field, h) => (price(field, h) - price(field, -h)) / (2 * h);
    near(output.delta, slope('spot', 0.001));
    near(output.gamma, (price('spot', 0.01) + price('spot', -0.01) - 2 * output.price) / 0.01 ** 2);
    near(output.vega, slope('volatility', 0.0001) / 100);
    near(output.theta, -slope('time', 0.0001) / 365);
    near(output.rho, slope('rate', 0.0001) / 100);
  }
});

test('implied volatility distinguishes the two price bounds from attainable prices', () => {
  const option = { spot: 107, strike: 80, time: 0.025, dividend: 0, rate: 0, type: 'call' };
  assert.equal(impliedVolatility(option, 26.99), null);
  assert.equal(impliedVolatility(option, 27), 0);
  assert.ok(impliedVolatility(option, 27.01) > 0);
  assert.ok(impliedVolatility(option, 106.99) > 8);
  assert.equal(impliedVolatility(option, 107), null);
});

test('a sparse CSV surface preserves expiry, strike, type and invalid quotes', () => {
  const { quotes } = parseQuoteFile('days,strike,type,price\n365,100,call,10.4505835722\n30,80,call,101\n365,80,put,2');
  const surface = volatilitySurface(quotes, { spot: 100, rate: 0.05, type: 'call' });
  assert.deepEqual(surface.expiries, [30, 365]);
  assert.deepEqual(surface.strikes, [80, 100]);
  near(surface.points.get('365:100'), 0.2);
  assert.equal(surface.points.get('30:80'), null);
  assert.equal(surface.points.has('365:80'), false);
  assert.throws(() => parseQuoteFile('days,strike,type,price\n30,80,call,1\n30,80,call,2'), /duplicate/);
});

test('a dated SPXW file uses the session close and eligible quote midpoints', () => {
  const csv = [
    'underlying,style,settlement_time,quote_date,underlying_close,expiration,strike,type,bid,ask',
    'SPXW,E,PM,2024-02-28,4000,2024-03-06,4010,call,47,53',
    'SPXW,E,PM,2024-02-28,4000,2024-03-28,3980,put,84,90',
    'SPXW,E,PM,2024-02-28,4000,2024-03-06,4005,put,55,45',
    'SPXW,E,PM,2024-02-28,4000,2024-03-06,4015,put,,45',
    'SPXW,E,PM,2024-02-28,4000,2024-03-05,4000,call,40,44',
    'SPXW,E,PM,2024-02-28,4000,2024-03-06,4100,call,40,44',
    'SPX,E,AM,2024-02-28,4000,2024-03-06,4000,call,40,44',
    'SPY,A,PM,2024-02-28,400,2024-03-06,400,call,4,5',
  ].join('\n');
  assert.deepEqual(parseQuoteFile(csv), {
    date: '2024-02-28', spot: 4000,
    quotes: [
      { days: 7, strike: 4010, type: 'call', price: 50 },
      { days: 29, strike: 3980, type: 'put', price: 87 },
    ],
  });
  assert.throws(() => parseQuoteFile(`${csv}\nSPXW,E,PM,2024-02-29,4010,2024-03-28,4010,call,41,45`), /one historical session/);
});
