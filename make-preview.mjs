import fs from 'node:fs';
import { clean, analyze } from './analyze.mjs';

const files = fs.readdirSync('sample-data').filter(f => f.endsWith('.csv'))
  .map(f => fs.readFileSync(`sample-data/${f}`, 'utf8'));
const { rows, audit, currency } = clean(files);
const { months, forecast } = analyze(rows);
const total = months.reduce((sum, [, cents]) => sum + cents, 0) / 100;
const max = Math.max(...months.map(([, cents]) => cents));
const money = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bars = months.map(([month, cents], i) => {
  const x = 76 + i * 65, h = Math.round(180 * cents / max);
  return `<rect x="${x}" y="${430-h}" width="38" height="${h}" rx="5" fill="#167d83"/><text x="${x+19}" y="455" text-anchor="middle" font-size="13" fill="#466174">${month.slice(5)}</text>`;
}).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520" role="img" aria-label="Synthetic sales report preview"><rect width="900" height="520" fill="#edf3f4"/><g font-family="Arial,sans-serif"><rect x="20" y="20" width="860" height="480" rx="18" fill="white"/><text x="48" y="61" font-size="14" font-weight="bold" letter-spacing="2" fill="#167d83">SYNTHETIC DATA  /  SALES REPORT</text><text x="48" y="103" font-size="32" font-weight="bold" fill="#183749">Sales performance</text><g fill="#edf5f5"><rect x="48" y="124" width="250" height="83" rx="10"/><rect x="310" y="124" width="250" height="83" rx="10"/><rect x="572" y="124" width="280" height="83" rx="10"/></g><g font-size="14" fill="#466174"><text x="62" y="149">Observed revenue</text><text x="324" y="149">Next month estimate</text><text x="586" y="149">Rows flagged</text></g><g font-size="22" font-weight="bold" fill="#183749"><text x="62" y="184">${currency} ${money(total)}</text><text x="324" y="184">${currency} ${money(forecast.cents/100)}</text><text x="586" y="184">${audit.invalid + audit.duplicates + audit.conflicts}</text></g><text x="48" y="247" font-size="18" font-weight="bold" fill="#183749">Monthly revenue</text><path d="M48 430 H852" stroke="#cadadd"/>${bars}<text x="48" y="485" font-size="12" fill="#466174">2025 sample · Forecast is an estimate · Revenue excludes tax, refunds and discounts</text></g></svg>`;
fs.writeFileSync('preview.svg', svg);
