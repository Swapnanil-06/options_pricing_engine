import { blackScholes, impliedVolatility } from './pricing.mjs';

export function demoQuotes(option) {
  return [14, 30, 60, 90, 180, 365].flatMap(days =>
    Array.from({ length: 13 }, (_, i) => {
      const offset = (i - 6) * 0.035;
      const strike = option.spot * (1 + offset);
      const volatility = option.volatility + 1.8 * offset ** 2 - 0.22 * offset + 0.045 * Math.sqrt(days / 365);
      const { price } = blackScholes({ ...option, strike, time: days / 365, volatility });
      return { days, strike, price, type: option.type };
    }),
  );
}

export function parseQuotes(csv) {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.shift()?.trim().toLowerCase() !== 'days,strike,type,price') {
    throw new Error('Use the header days,strike,type,price in that order.');
  }
  const quotes = [];
  const seen = new Set();
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const fields = line.split(',').map(field => field.trim());
    const [days, strike, type, price] = [Number(fields[0]), Number(fields[1]), fields[2]?.toLowerCase(), Number(fields[3])];
    if (fields.length !== 4 || fields.some(field => !field) ||
        !Number.isSafeInteger(days) || days < 1 || days > 36500 ||
        !Number.isFinite(strike) || strike < 0.01 || strike > 1e9 || !['call', 'put'].includes(type) ||
        !Number.isFinite(price) || price < 0) {
      throw new Error(`Line ${i + 2}: use 1–36,500 days, a strike from 0.01 to 1 billion, call or put, and a nonnegative price.`);
    }
    const key = `${type}:${days}:${strike}`;
    if (seen.has(key)) throw new Error(`Line ${i + 2}: duplicate quote for this type, expiry and strike.`);
    seen.add(key);
    quotes.push({ days, strike, type, price });
  }
  if (!quotes.length) throw new Error('Add at least one quote below the header.');
  for (const type of ['call', 'put']) {
    const subset = quotes.filter(quote => quote.type === type);
    if (new Set(subset.map(quote => quote.days)).size > 30 || new Set(subset.map(quote => quote.strike)).size > 40) {
      throw new Error('Use at most 30 expiries and 40 strikes per option type.');
    }
  }
  return quotes;
}

export function volatilitySurface(quotes, option) {
  const selected = quotes.filter(quote => quote.type === option.type);
  return {
    strikes: [...new Set(selected.map(quote => quote.strike))].sort((a, b) => a - b),
    expiries: [...new Set(selected.map(quote => quote.days))].sort((a, b) => a - b),
    points: new Map(selected.map(({ days, strike, price }) => [
      `${days}:${strike}`,
      impliedVolatility({ ...option, strike, time: days / 365 }, price),
    ])),
  };
}
