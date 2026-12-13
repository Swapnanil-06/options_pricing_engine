import { blackScholes } from './pricing.mjs';
import { demoQuotes, parseQuotes, volatilitySurface } from './surface.mjs';

const byId = id => document.getElementById(id);
const form = byId('contract');
const fileInput = byId('quotes');
const greeks = {
  delta: 'Price change per one-unit increase in spot.',
  gamma: 'Delta change per one-unit increase in spot.',
  vega: 'Price change per one percentage-point increase in volatility.',
  theta: 'Price change per calendar day elapsed.',
  rho: 'Price change per one percentage-point increase in the risk-free rate.',
};
const nameOf = key => key[0].toUpperCase() + key.slice(1);
const decimal = new Intl.NumberFormat('en', { maximumSignificantDigits: 5 });
const money = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const format = value => value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 1e7)
  ? value.toExponential(2) : decimal.format(value);
const percent = value => `${format(value * 100)}%`;

let option;
let result;
let metric = 'delta';
let importedQuotes;

byId('metrics').innerHTML = Object.keys(greeks).map(key =>
  `<button type="button" class="metric" data-metric="${key}" aria-pressed="false">${nameOf(key)}<strong></strong></button>`,
).join('');

function renderGreeks() {
  for (const button of byId('metrics').children) {
    const key = button.dataset.metric;
    button.setAttribute('aria-pressed', key === metric);
    button.lastElementChild.textContent = format(result[key]);
  }
  const title = `${nameOf(metric)} vs. spot`;
  byId('greeks-title').textContent = title;
  byId('greek-unit').textContent = greeks[metric];

  const spots = Array.from({ length: 121 }, (_, i) => option.spot * (0.6 + i / 150));
  const values = spots.map(spot => blackScholes({ ...option, spot })[metric]);
  values[60] = result[metric];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const margin = span ? span * 0.08 : Math.max(Math.abs(max) * 0.1, 0.0001);
  const x = i => 80 + i / 120 * 534;
  const y = value => 170 - (value - min + margin) / (span + 2 * margin) * 156;
  const line = values.map((value, i) => `${x(i)},${y(value)}`).join(' ');
  const ticks = Array.from({ length: 5 }, (_, i) => {
    const value = min - margin + (span + 2 * margin) * i / 4;
    return `<line x1="80" x2="614" y1="${y(value)}" y2="${y(value)}" stroke="#e8e3da"/>
      <text x="72" y="${y(value)}" dy=".32em" text-anchor="end">${format(value)}</text>`;
  });
  const spotTicks = [0, 30, 60, 90, 120].map(i =>
    `<text x="${x(i)}" y="190" text-anchor="middle">${format(spots[i])}</text>`,
  );
  const chart = byId('greek-chart');
  chart.setAttribute('aria-label', `${title} from ${format(spots[0])} to ${format(spots.at(-1))}. Current ${metric}: ${format(result[metric])} at spot ${format(option.spot)}.`);
  chart.innerHTML = `<defs><linearGradient id="chart-fill" x2="0" y2="1"><stop stop-color="#cc5d3f" stop-opacity=".24"/><stop offset="1" stop-color="#cc5d3f" stop-opacity=".025"/></linearGradient></defs>
    ${ticks.join('')}
    <polygon points="80,170 ${line} 614,170" fill="url(#chart-fill)"/>
    <polyline points="${line}" fill="none" stroke="#aa4027" stroke-width="2.5" stroke-linejoin="round"/>
    <line x1="${x(60)}" x2="${x(60)}" y1="14" y2="170" stroke="#aa4027" stroke-dasharray="4 4"/>
    <circle cx="${x(60)}" cy="${y(result[metric])}" r="5" fill="#aa4027" stroke="white" stroke-width="2"/>
    ${spotTicks.join('')}<text x="347" y="213" text-anchor="middle">Spot price</text>`;
}

function cell(value, min, max) {
  if (value === undefined) return '<td class="missing" aria-label="No quote">—</td>';
  if (value === null) return '<td class="invalid" title="Price has no finite implied volatility">Invalid</td>';
  const weight = min === max ? 0.5 : (value - min) / (max - min);
  const background = `color-mix(in srgb, #8e3626 ${weight * 100}%, #f9ede0)`;
  return `<td style="background:${background};color:${weight > 0.62 ? '#fff' : '#211f1c'}">${percent(value)}</td>`;
}

function renderSurface() {
  const { strikes, expiries, points } = volatilitySurface(importedQuotes ?? demoQuotes(option), option);
  const valid = [...points.values()].filter(value => value !== null);
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const invalid = points.size - valid.length;
  const missing = strikes.length * expiries.length - points.size;
  byId('source').textContent = importedQuotes ? 'IMPORTED QUOTES' : 'DEMO QUOTES';
  byId('use-demo').hidden = !importedQuotes;
  byId('surface-grid').innerHTML = points.size ? `<table class="heatmap" aria-label="Annualized implied volatility">
    <thead><tr><th scope="col">Expiry / Strike</th>${strikes.map(strike => `<th scope="col" title="${strike}">${format(strike)}</th>`).join('')}</tr></thead>
    <tbody>${expiries.map(days => `<tr><th scope="row">${days}d</th>${strikes.map(strike => cell(points.get(`${days}:${strike}`), min, max)).join('')}</tr>`).join('')}</tbody>
  </table>` : '';
  byId('surface-grid').hidden = !points.size;
  byId('surface-status').textContent = points.size
    ? `${valid.length} solved · ${strikes.length} strikes × ${expiries.length} expiries${invalid ? ` · ${invalid} invalid` : ''}${missing ? ` · ${missing} missing` : ''}`
    : `No ${option.type} quotes in this CSV. Switch option type or load a different file.`;
  byId('scale').hidden = !valid.length || min === max;
  if (valid.length) {
    byId('low').textContent = percent(min);
    byId('high').textContent = percent(max);
  }
}

function updateContract() {
  const valid = form.checkValidity();
  byId('input-error').hidden = valid;
  if (!valid) return;
  const data = new FormData(form);
  const days = Number(data.get('days'));
  option = {
    type: data.get('type'), spot: Number(data.get('spot')), strike: Number(data.get('strike')),
    time: days / 365, volatility: Number(data.get('volatility')) / 100,
    rate: Number(data.get('rate')) / 100, dividend: Number(data.get('dividend')) / 100,
  };
  result = blackScholes(option);
  byId('price-label').textContent = `THEORETICAL ${option.type.toUpperCase()} PRICE`;
  byId('price').value = result.price >= 1e7 ? format(result.price) : money.format(result.price);
  byId('expiry').textContent = `${days}D TO EXPIRY`;
  renderGreeks();
  renderSurface();
}

form.addEventListener('input', updateContract);
form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('reset', () => requestAnimationFrame(updateContract));
byId('metrics').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  metric = button.dataset.metric;
  renderGreeks();
});
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  const error = byId('csv-error');
  try {
    if (file.size > 250_000) throw new Error('Use a CSV smaller than 250 KB.');
    const csv = await file.text();
    if (fileInput.files[0] !== file) return;
    importedQuotes = parseQuotes(csv);
    error.hidden = true;
    renderSurface();
  } catch (problem) {
    if (fileInput.files[0] !== file) return;
    error.textContent = problem.message;
    error.hidden = false;
  } finally {
    if (fileInput.files[0] === file) fileInput.value = '';
  }
});
byId('use-demo').addEventListener('click', () => {
  importedQuotes = undefined;
  fileInput.value = '';
  byId('csv-error').hidden = true;
  renderSurface();
  fileInput.focus();
});
updateContract();
