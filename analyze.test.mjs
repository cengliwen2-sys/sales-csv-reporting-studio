import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, clean, analyze, report } from './analyze.mjs';
const h='order_id,date,sku,quantity,unit_price,currency\n';
test('CSV handles quoted commas and embedded newlines', () => {
  assert.deepEqual(parseCSV('a,b\r\n"one, two","hi\nthere"\r\n'),[['a','b'],['one, two','hi\nthere']]);
});
test('rejects invalid dates and removes duplicate or conflicting lines', () => {
  const r=clean([h+'A,2025-01-01,X,1,2.00,USD\nA,01/01/2025,X,1,2,USD\nB,2025-02-30,X,1,2,USD\nC,2025-01-02,X,1,3,USD\nC,2025-01-02,X,2,3,USD\n']);
  assert.equal(r.rows.length,1); assert.deepEqual(r.audit,{input:5,invalid:1,duplicates:1,conflicts:2});
});
test('does not mix currencies', () => {
  assert.throws(()=>clean([h+'A,2025-01-01,X,1,2,USD\nB,2025-01-02,X,1,2,CNY\n']),/Multiple currencies/);
});
test('forecast uses consecutive months and escapes product labels', () => {
  const r=clean([h+[1,2,3,4].map(m=>`A${m},2025-0${m}-01,<script>,1,10,USD`).join('\n')]);
  const a=analyze(r.rows); assert.equal(a.forecast.month,'2025-05'); assert.equal(a.forecast.cents,1000);
  assert.ok(report(a,r.audit,r.currency).includes('&lt;script&gt;'));
  const gap=analyze(r.rows.filter(x=>!x.date.startsWith('2025-03'))); assert.equal(gap.forecast,null);
});
