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

function dateInDays(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date / 86_400_000 : NaN;
}

export function parseQuoteFile(csv) {
  const [header] = csv.trimStart().split(/\r?\n/, 1);
  const columns = header.toLowerCase().split(',').map(field => field.trim());
  if (!columns.includes('underlying') && !columns.includes('quote_date')) return { quotes: parseQuotes(csv) };

  const required = ['underlying', 'style', 'settlement_time', 'quote_date', 'underlying_close', 'expiration', 'strike', 'type', 'bid', 'ask'];
  if (required.some(field => columns.indexOf(field) === -1)) {
    throw new Error('Load an unmodified HistoricalData.net daily options CSV with SPXW quotes.');
  }
  const indexes = required.map(field => columns.indexOf(field));
  const candidates = [];
  const seen = new Set();
  let snapshot;
  for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const fields = line.split(',');
    const [underlying, style, settlement, date, close, expiry, rawStrike, type, rawBid, rawAsk] = indexes.map(i => fields[i]?.trim());
    if (underlying !== 'SPXW' || style !== 'E' || settlement !== 'PM') continue;
    const spot = Number(close);
    const quoteDay = dateInDays(date);
    if (!Number.isFinite(quoteDay) || !Number.isFinite(spot) || spot < 0.01 || spot > 1e9) {
      throw new Error('Historical SPXW quotes need a valid session date and underlying close.');
    }
    if (snapshot && (date !== snapshot.date || spot !== snapshot.spot)) {
      throw new Error('Load one historical session at a time. All SPXW rows must share a date and underlying close.');
    }
    snapshot ??= { date, spot };

    const days = dateInDays(expiry) - quoteDay;
    const strike = Number(rawStrike);
    const bid = Number(rawBid);
    const ask = Number(rawAsk);
    if (!(days >= 7 && days <= 90 && Math.abs(strike / spot - 1) <= 0.0125 &&
          strike >= 0.01 && strike <= 1e9 && bid > 0 && ask >= bid && Number.isFinite(ask)) ||
        !['call', 'put'].includes(type)) continue;
    const key = `${days}:${strike}:${type}`;
    if (seen.has(key)) throw new Error('This historical file has duplicate SPXW quotes for the same contract.');
    seen.add(key);
    candidates.push({ days, strike, type, price: bid + (ask - bid) / 2 });
  }
  if (!candidates.length) {
    throw new Error('No usable SPXW quotes within 1.25% of the session close and 7–90 days to expiry.');
  }

  // Keep a readable grid while sampling the short, medium, and long end of the range.
  const expiries = [...new Set(candidates.map(quote => quote.days))].sort((a, b) => a - b);
  const selected = new Set([7, 14, 30, 60, 90].map(target =>
    expiries.reduce((best, days) => Math.abs(days - target) < Math.abs(best - target) ? days : best),
  ));
  const dated = candidates.filter(quote => selected.has(quote.days));
  const strikes = new Set([...new Set(dated.map(quote => quote.strike))]
    .sort((a, b) => Math.abs(a - snapshot.spot) - Math.abs(b - snapshot.spot) || a - b).slice(0, 21));
  return { ...snapshot, quotes: dated.filter(quote => strikes.has(quote.strike)) };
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
