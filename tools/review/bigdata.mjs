// Tốc độ khi nhiều dữ liệu: chạy mọi thao tác một lần trên máy chủ giả có dữ liệu cỡ 2 năm (tests/big.mjs), xếp theo thời gian ước lượng.
// Cách chạy: node tools/review/bigdata.mjs [ra.json]   — ONLY=audit.view,record.submit  SCALE=1 (1 ≈ 2 năm)  TOP=30
import fs from 'node:fs';
import { world, requests } from '../../tests/world.mjs';
import { bigWorld, sheetCost } from '../../tests/big.mjs';
import { OWNER_CODE } from '../../tests/helpers.mjs';

const SCALE = Number(process.env.SCALE || 1);
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const rows = [];
let w = null;
const probe = world();
const acts = Object.keys(requests(probe)).filter((a) => !only.length || only.includes(a));
for (const a of acts) {
  const write = probe.env.g.ACTION_REGISTRY[a].write || /reset|sync\.push|logout|backup/i.test(a);
  if (!w || w.dirty) { w = bigWorld(SCALE); w.dirty = false; }
  const [p, extra = {}] = requests(w)[a];
  // Lần đầu: bộ đệm trống (tệ nhất); lần hai với thao tác đọc: đệm nóng
  w.env.g.dbReset_();
  const c = sheetCost(w.env, () => w.c[OWNER_CODE].write(a, p, extra));
  const row = { a, code: c.r.ok ? 'OK' : c.r.code, calls: c.calls, kcells: Math.round(c.cells / 1000), sec: c.sec, kb: Math.round(JSON.stringify(c.r).length / 1024),
    top: Object.entries(c.by).sort((x, y) => y[1] - x[1]).slice(0, 5).filter(([, n]) => n > 5000).map(([k, n]) => k + ' ' + Math.round(n / 1000)).join(', ') };
  if (!write) { const c2 = sheetCost(w.env, () => w.c[OWNER_CODE].write(a, p, extra)); row.sec2 = c2.sec; row.calls2 = c2.calls; }
  else w.dirty = true;
  rows.push(row);
}
rows.sort((x, y) => y.sec - x.sec);
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
console.log('thao tác'.padEnd(26), 'mã'.padEnd(18), 'lượt', 'nghìn ô', '~giây', 'KB', '· lần hai');
rows.slice(0, Number(process.env.TOP || 40)).forEach((r) => console.log(r.a.padEnd(26), r.code.padEnd(18), String(r.calls).padStart(4), String(r.kcells).padStart(6), String(r.sec).padStart(6), String(r.kb).padStart(5), r.sec2 === undefined ? '' : `· ${r.calls2} lượt ~${r.sec2} giây`, r.top ? '· ' + r.top : ''));
