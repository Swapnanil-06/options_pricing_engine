const pdf = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);

// West's rational approximation of the standard normal tail.
function cdf(x) {
  const z = Math.abs(x);
  let tail = 0;
  if (z < 37) {
    if (z < 7.07106781186547) {
      const p = ((((((0.0352624965998911 * z + 0.700383064443688) * z + 6.37396220353165) * z + 33.912866078383) * z + 112.079291497871) * z + 221.213596169931) * z + 220.206867912376);
      const q = (((((((0.0883883476483184 * z + 1.75566716318264) * z + 16.064177579207) * z + 86.7807322029461) * z + 296.564248779674) * z + 637.333633378831) * z + 793.826512519948) * z + 440.413735824752);
      tail = Math.exp(-z * z / 2) * p / q;
    } else {
      tail = pdf(z) / (z + 1 / (z + 2 / (z + 3 / (z + 4 / (z + 0.65)))));
    }
  }
  return x > 0 ? 1 - tail : tail;
}

function contract({ spot, strike, time, rate, dividend = 0, type }) {
  if (![spot, strike, time, rate, dividend].every(Number.isFinite) ||
      spot <= 0 || strike <= 0 || time <= 0 || !['call', 'put'].includes(type)) {
    throw new RangeError('Use positive spot, strike and time, finite rates, and a call or put.');
  }
  const discount = Math.exp(-rate * time);
  const carry = Math.exp(-dividend * time);
  const s = spot * carry;
  const k = strike * discount;
  if (![s, k].every(x => Number.isFinite(x) && x > 0)) {
    throw new RangeError('Discounted spot and strike must be finite and positive.');
  }
  return { spot, time, rate, dividend, s, k, carry, sign: type === 'call' ? 1 : -1 };
}

function evaluate({ spot, time, rate, dividend, s, k, carry, sign }, volatility) {
  const root = Math.sqrt(time);
  const width = volatility * root;
  const moneyness = (Math.log(s) - Math.log(k)) / width;
  const d1 = moneyness + width / 2;
  const d2 = moneyness - width / 2;
  const n1 = cdf(sign * d1);
  const n2 = cdf(sign * d2);
  const density = pdf(d1);
  // Price the out-of-the-money side directly; add discounted intrinsic value for the other side.
  const intrinsic = sign * (s - k);
  const timeValue = intrinsic > 0
    ? -sign * (s * cdf(-sign * d1) - k * cdf(-sign * d2))
    : sign * (s * n1 - k * n2);
  return {
    price: Math.max(0, intrinsic) + Math.max(0, timeValue),
    delta: sign * carry * n1,
    gamma: carry * density / (spot * width),
    vega: s * density * root / 100,
    theta: (-s * density * volatility / (2 * root) + sign * (dividend * s * n1 - rate * k * n2)) / 365,
    rho: sign * k * time * n2 / 100,
  };
}

export function blackScholes(option) {
  if (!Number.isFinite(option.volatility) || option.volatility <= 0) {
    throw new RangeError('Volatility must be finite and positive.');
  }
  return evaluate(contract(option), option.volatility);
}

export function impliedVolatility(option, price) {
  const values = contract(option);
  const { s, k, sign, time } = values;
  const lower = Math.max(0, sign * (s - k));
  const upper = sign === 1 ? s : k;
  if (!Number.isFinite(price) || price < lower || price >= upper) return null;
  if (price === lower) return 0;

  // Bisect in total standard deviation so short and long expiries share a bracket.
  const root = Math.sqrt(time);
  let lo = 0;
  let hi = 1;
  while (evaluate(values, hi / root).price < price) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (evaluate(values, mid / root).price < price) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / (2 * root);
}
