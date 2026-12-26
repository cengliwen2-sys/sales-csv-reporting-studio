import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); if (row.some(x => x !== '')) rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (quoted) throw Error('Unclosed CSV quote');
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}
const columns = ['order_id', 'date', 'sku', 'quantity', 'unit_price', 'currency'];
const escapeHTML = v => String(v).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const csvCell = v => '"' + String(v).replaceAll('"', '""') + '"';
function normalizeDate(s) {
  let y, m, d;
  let a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (a) [, y, m, d] = a;
  else { a = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (!a) return null; [, m, d, y] = a; }
  const date = new Date(Date.UTC(+y, +m - 1, +d));
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return null;
  return date.toISOString().slice(0, 10);
}
export function clean(files) {
  const groups = new Map(); const audit = { input: 0, invalid: 0, duplicates: 0, conflicts: 0 };
  for (const text of files) {
    const [header, ...rows] = parseCSV(text);
    if (!header) continue;
    const index = Object.fromEntries(columns.map(c => [c, header.map(x => x.trim()).indexOf(c)]));
    if (columns.some(c => index[c] < 0)) throw Error('Required columns: ' + columns.join(', '));
    for (const row of rows) {
      audit.input++;
      const v = Object.fromEntries(columns.map(c => [c, (row[index[c]] ?? '').trim()]));
      v.date = normalizeDate(v.date); v.currency = v.currency.toUpperCase();
      const qty = Number(v.quantity), price = Number(v.unit_price);
      if (!v.order_id || !v.sku || !v.date || !/^[A-Z]{3}$/.test(v.currency) || !/^\d+$/.test(v.quantity) || !Number.isSafeInteger(qty) || qty < 1 || !/^\d+(\.\d{1,2})?$/.test(v.unit_price) || !Number.isFinite(price) || price > 1e9 || qty > 1e6) { audit.invalid++; continue; }
      v.quantity = qty; v.cents = Math.round(price * 100); v.unit_price = (v.cents / 100).toFixed(2);
      const key = JSON.stringify([v.order_id, v.sku]);
      const group = groups.get(key) ?? []; group.push(v); groups.set(key, group);
    }
  }
  const rows = [];
  for (const group of groups.values()) {
    if (new Set(group.map(v => JSON.stringify(v))).size > 1) { audit.conflicts += group.length; continue; }
    rows.push(group[0]); audit.duplicates += group.length - 1;
  }
  const currencies = new Set(rows.map(v => v.currency));
  if (currencies.size > 1) throw Error('Multiple currencies: split files by currency first.');
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.order_id.localeCompare(b.order_id));
  return { rows, audit, currency: [...currencies][0] ?? 'N/A' };
}
const monthIndex = s => +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1;
const monthName = n => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
function linear(values) {
  const n = values.length, xbar = (n - 1) / 2, ybar = values.reduce((a,b) => a+b, 0) / n;
  let cov = 0, variance = 0;
  values.forEach((v,i) => { cov += (i-xbar)*(v-ybar); variance += (i-xbar)**2; });
  return Math.max(0, ybar + (variance ? cov/variance : 0) * (n-xbar));
}
export function analyze(rows) {
  const monthly = new Map(), products = new Map(), weekdays = Array(7).fill(0), orders = new Map();
  for (const r of rows) {
    const value = r.quantity * r.cents;
    if (!Number.isSafeInteger(value)) throw Error('Amount exceeds safe integer range');
    const m = r.date.slice(0, 7);
    monthly.set(m, (monthly.get(m) ?? 0) + value);
    products.set(r.sku, (products.get(r.sku) ?? 0) + value);
    weekdays[new Date(r.date + 'T00:00:00Z').getUTCDay()] += value;
    orders.set(m, (orders.get(m) ?? new Set()).add(r.order_id));
  }
  const months = [...monthly].sort(([a],[b]) => a.localeCompare(b));
  let recent = [];
  for (const [m,v] of months) {
    if (recent.length && monthIndex(m) !== monthIndex(recent.at(-1)[0]) + 1) recent = [];
    recent.push([m,v]);
  }
  let forecast = null;
  if (recent.length >= 4) {
    const values = recent.map(x => x[1]); let linearError = 0, naiveError = 0, count = 0;
    for (let i = Math.max(2, values.length - 3); i < values.length; i++) {
      linearError += Math.abs(linear(values.slice(0,i)) - values[i]);
      naiveError += Math.abs(values[i-1] - values[i]); count++;
    }
    const method = linearError < naiveError ? 'linear' : 'last-month';
    forecast = { month: monthName(monthIndex(recent.at(-1)[0]) + 1), method,
      cents: Math.round(method === 'linear' ? linear(values) : values.at(-1)),
      linearMAE: linearError / count, naiveMAE: naiveError / count, backtests: count };
  }
  return { months, products: [...products].sort((a,b) => b[1]-a[1]), weekdays, orders: [...orders].sort(([a],[b]) => a.localeCompare(b)).map(([m,s]) => [m,s.size]), forecast };
}
function chart(title, entries, unit) {
  const max = Math.max(1, ...entries.map(x => x[1]));
  return `<section><h2>${escapeHTML(title)}</h2>${entries.map(([label,v]) => `<div class="barrow"><span>${escapeHTML(label)}</span><div class="track"><i style="width:${(v/max*100).toFixed(2)}%"></i></div><b>${(v/unit.scale).toLocaleString('en-US',{maximumFractionDigits:2})}</b></div>`).join('')}</section>`;
}
export function report(result, audit, currency) {
  const f = result.forecast, unit = {scale:100};
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const total = result.months.reduce((a,x) => a+x[1],0)/100;
  const forecastText = f ? `${f.month} estimate ${currency} ${(f.cents/100).toFixed(2)} · ${f.method} · backtest MAE ${currency} ${(Math.min(f.linearMAE,f.naiveMAE)/100).toFixed(2)} across ${f.backtests} months.` : 'Insufficient consecutive months for a forecast.';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sales analysis</title><style>body{margin:0;background:#f3f6fa;color:#19304b;font:16px system-ui,sans-serif}main{max-width:1050px;margin:auto;padding:28px}header,section,aside{background:white;border:1px solid #dbe4ef;border-radius:14px;padding:20px;margin-bottom:16px}header{background:#16324e;color:white}h1{margin:0 0 8px;font-size:32px}h2{font-size:20px;margin:0 0 14px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}.barrow{display:grid;grid-template-columns:minmax(65px,1fr) 2fr minmax(42px,auto);gap:10px;align-items:center;margin:8px 0;font-size:13px}.track{background:#e6edf5;border-radius:5px;height:12px;overflow:hidden}.track i{display:block;background:#167b91;height:100%}b{text-align:right}small{color:#52677f}header small{color:#c6daee}@media print{body{background:white}.grid{display:block}section{break-inside:avoid}}</style><main><header><small>SALES ANALYTICS · SAMPLE WORKFLOW</small><h1>Sales performance</h1><div>Revenue ${currency} ${total.toLocaleString('en-US',{maximumFractionDigits:2})} · ${result.months.length} observed months</div></header><aside><strong>Next month</strong><p>${escapeHTML(forecastText)}</p><small>Forecast uses the latest consecutive months. The final observed month must be complete. Short histories and promotions can distort estimates.</small></aside><div class="grid">${chart('Monthly revenue ('+currency+')',result.months,unit)}${chart('Top products ('+currency+')',result.products.slice(0,8),unit)}${chart('Revenue by weekday ('+currency+')',result.weekdays.map((v,i)=>[days[i],v]),unit)}${chart('Orders per month',result.orders,{scale:1})}</div><section><h2>Data quality</h2><p>${audit.input} input rows · ${audit.duplicates} duplicate rows removed · ${audit.invalid} invalid rows rejected · ${audit.conflicts} conflicting rows excluded.</p><small>Revenue is quantity × unit price, excluding tax, refunds and discounts. Orders are distinct order IDs per month. Currency is not converted.</small></section></main></html>`;
}
export function run(out, files) {
  const { rows, audit, currency } = clean(files); const result = analyze(rows);
  fs.mkdirSync(out, {recursive:true});
  fs.writeFileSync(path.join(out,'cleaned.csv'), [columns.join(','), ...rows.map(r => columns.map(c => csvCell(r[c])).join(','))].join('\n')+'\n');
  fs.writeFileSync(path.join(out,'report.html'), report(result,audit,currency));
  fs.writeFileSync(path.join(out,'audit.json'), JSON.stringify({audit,currency,forecast:result.forecast},null,2));
  const money = cents => `${currency} ${(cents/100).toFixed(2)}`;
  const total = result.months.reduce((a,x)=>a+x[1],0);
  const best = [...result.months].sort((a,b)=>b[1]-a[1])[0];
  const top = result.products[0]; const f = result.forecast;
  const summary = [
    'Sales summary', '',
    `Observed revenue: ${money(total)} across ${result.months.length} months.`,
    best ? `Highest observed month: ${best[0]} (${money(best[1])}).` : 'No valid monthly data.',
    top ? `Leading product: ${top[0]} (${money(top[1])}).` : 'No valid product data.',
    f ? `Next-month estimate for ${f.month}: ${money(f.cents)} using ${f.method}. Backtest MAE: ${money(Math.min(f.linearMAE,f.naiveMAE))} over ${f.backtests} months.` : 'Forecast unavailable: at least four consecutive observed months are needed.',
    '', `Data quality: ${audit.invalid} invalid, ${audit.duplicates} duplicate and ${audit.conflicts} conflicting rows excluded.`,
    'Revenue excludes adjustments for tax, refunds and discounts. The last observed month must be complete. Forecasts are estimates and may miss seasonal changes.'
  ].join('\n');
  fs.writeFileSync(path.join(out,'summary.txt'), summary+'\n');
  return {rows:rows.length,audit,forecast:result.forecast};
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [out,...inputs] = process.argv.slice(2);
  if (!out || !inputs.length) { console.error('Usage: node analyze.mjs OUTPUT_DIR INPUT.csv [INPUT2.csv ...]'); process.exitCode = 1; }
  else try { console.log(JSON.stringify(run(out,inputs.map(f => fs.readFileSync(f,'utf8'))))); } catch(e) { console.error(e.message); process.exitCode = 1; }
}
