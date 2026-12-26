import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from './analyze.mjs';
const root = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(root,'sample-data'); fs.mkdirSync(input,{recursive:true});
const header = 'order_id,date,sku,quantity,unit_price,currency';
const batches = [[],[],[]];
for (let m=1; m<=12; m++) for (let d=1; d<=24; d++) {
  const id = `DEMO-${m}-${d}`, date = `2025-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  const sku = ['Notebook','Desk lamp','USB cable'][(d+m)%3];
  const price = {Notebook:'12.50','Desk lamp':'34.00','USB cable':'6.90'}[sku];
  const qty = 1 + (m + d*3)%5;
  batches[Math.floor((m-1)/4)].push([id,date,sku,qty,price,'USD'].join(','));
}
batches[1].push(batches[0][0]);
batches[2].push('DEMO-BAD,2025-02-30,Notebook,1,12.50,USD');
const contents = batches.map((rows,i) => {
  const s = header+'\n'+rows.join('\n')+'\n'; fs.writeFileSync(path.join(input,`sales-${i+1}.csv`),s); return s;
});
console.log(run(path.join(root,'demo-output'),contents));
const reportPath = path.join(root,'demo-output','report.html');
fs.writeFileSync(reportPath,fs.readFileSync(reportPath,'utf8').replace('SALES ANALYTICS · SAMPLE WORKFLOW','SALES ANALYTICS · SYNTHETIC DATA'));
