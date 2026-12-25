// d4.11 (Rà soát – phiên 3) phần máy chủ: P1 app và máy chủ tính kỳ giống nhau qua mọi mốc cuối năm, tuần 53, năm nhuận · P2 "gần nhất"
// không bao giờ là ngày chưa tới · P3 gợi ý khoảng ngày nộp
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer } from '../helpers.mjs';
import * as P from '../../js/periods.js';

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

test('P1 tình trạng hồ sơ: máy chủ = app trên 900 ngày, mọi loại kỳ, nơi làm, hồ sơ và ngày từ M&E ngẫu nhiên', () => {
  const env = freshServer({ now: '2026-11-11T08:00:00+07:00' });
  const g = env.g;
  const sCal = g.offCal_(), cCal = P.offCal(JSON.parse(JSON.stringify(g.settings_())));
  assert.equal(cCal.dates['2027-02-14'], 'TET');
  const r = rng(7), pick = (a) => a[Math.floor(r() * a.length)];
  const days = [];
  for (let d = '2026-11-01'; d < '2029-04-20'; d = P.addDays(d, 1)) if (/-(01|02|03|04|05|27|28|29|30|31)$/.test(d) || r() < 0.15) days.push(d);
  let n = 0;
  for (const today of days) {
    for (let k = 0; k < 14; k++) {
      const type = pick(P.PERIOD_TYPES);
      const it = { item_id: 'i', status: pick(['ISSUED', 'ISSUED', 'ISSUED', 'DRAFTING', 'NA']), where: pick(['MANUAL', 'ME', 'CS', 'ME_PART', 'CS_PART', 'CS_PROPOSED']), period_type: type,
        issued_source: pick(['', 'IMPORT']), issued_at: pick(['', P.addDays(today, -Math.floor(r() * 900))]), records_from: pick(['', '', P.addDays(today, -Math.floor(r() * 500))]) };
      const recs = Array.from({ length: Math.floor(r() * 4) }, () => { const a = P.addDays(today, 20 - Math.floor(r() * 500)); const b = P.addDays(a, Math.floor(r() * 90)); return { period_from: a, period_to: b, record_date: b < today ? b : (a > today ? a : today), status: 'SUBMITTED' }; });
      const evs = Array.from({ length: Math.floor(r() * 3) }, () => { const p = type === 'EVENT' ? { from: P.addDays(today, -200), to: P.addDays(today, -3), key: '' } : P.periodOf(type, P.addDays(today, -Math.floor(r() * 400))); return { period_from: p.from, period_to: p.to, count: Math.floor(r() * 3), last_date: p.to < today ? p.to : today }; }).filter((e) => e.count > 0);
      const src = pick(['', 'ME', 'CS', 'ME,CS']), grace = pick([0, 3, 10]), startSetting = pick(['', '2026-11-06']);
      const srcs = P.parseSources(src);
      const off = k % 2 === 1; // d4.17: xen kẽ không có lịch nghỉ / lịch nghỉ mặc định
      const s = g.itemRecordStatus_(it, recs, today, grace, startSetting, 12, evs, srcs, off ? sCal : null);
      const c = P.itemRecordStatus(it, recs, { today, grace, startSetting, evidence: evs, sources: src, cal: off ? cCal : null });
      const a = { type: s.type, counted: s.counted, reason: s.reason, start: s.start, src: s.src, cells: s.cells.map((x) => [x.key, x.from, x.to, x.st]), due_key: s.due_key, due_st: s.due_st, overdue: s.overdue, late_n: s.late_n, last_date: s.last_date, count: s.count };
      const b = { type: c.type, counted: c.counted, reason: c.reason, start: c.start, src: c.src, cells: c.cells.map((x) => [x.key, x.from, x.to, x.st]), due_key: c.due_key, due_st: c.due_st, overdue: c.overdue, late_n: c.late_n, last_date: c.last_date, count: c.count };
      assert.deepEqual(JSON.parse(JSON.stringify(a)), b, today + ' ' + JSON.stringify(it));
      if (type !== 'EVENT') { // các kỳ nối liền nhau, kỳ cuối chứa hôm nay
        for (let i = 1; i < c.cells.length; i++) assert.equal(P.addDays(c.cells[i - 1].to, 1), c.cells[i].from, today + type);
        assert.ok(c.cells[11].from <= today && today <= c.cells[11].to);
      }
      n++;
    }
  }
  assert.ok(n > 5000, String(n));
});

test('P2 hồ sơ tháng / tuần nộp sớm: "gần nhất" là ngày ghi, không phải cuối kỳ chưa tới', () => {
  const env = freshServer({ now: '2026-11-12T08:00:00+07:00' });
  const it = { item_id: 'i', status: 'ISSUED', where: 'MANUAL', period_type: 'MONTH', issued_at: '2026-01-01', records_from: '' };
  const recs = [{ period_from: '2026-11-01', period_to: '2026-11-30', record_date: '2026-11-10', status: 'SUBMITTED' }];
  assert.equal(P.itemRecordStatus(it, recs, { today: '2026-11-12' }).last_date, '2026-11-10');
  assert.equal(env.g.itemRecordStatus_(it, recs, '2026-11-12', 3, '', 12, [], {}).last_date, '2026-11-10');
  // Kỳ đã qua thì là cuối kỳ như trước
  assert.equal(P.itemRecordStatus(it, recs, { today: '2026-12-05' }).last_date, '2026-11-30');
  assert.equal(env.g.itemRecordStatus_(it, recs, '2026-12-05', 3, '', 12, [], {}).last_date, '2026-11-30');
});
