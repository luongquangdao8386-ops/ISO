// Lịch ngày nghỉ (d4.17, người dùng bắt đầu dùng thật 01/01/2027): Chủ nhật, lễ, Tết không báo quá hạn (ô OFF); ngày nghỉ có hồ sơ vẫn ✓; tuần
// chỉ nghỉ khi cả 7 ngày nghỉ; hạn chót rơi vào ngày nghỉ dời tới ngày làm việc kế tiếp; máy chủ = app; sửa lịch (Quản trị, PIN) có hiệu
// lực ngay; báo cáo, Gmail, Trạng thái hệ thống; máy chủ vừa dán Code.gs (Settings chưa có dòng) chạy được; app mới + máy chủ cũ như trước.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';
import * as P from '../../js/periods.js';

const plain = (x) => JSON.parse(JSON.stringify(x));
const DEFAULTS = { off_weekdays: '7', off_dates_json: plain(freshServer({ now: '2027-01-04T08:00:00+07:00' }).g.OFF_DATES_DEFAULT_) };
const item0 = { item_id: 'i', status: 'ISSUED', where: 'MANUAL', issued_source: 'IMPORT', issued_at: '2026-06-01', records_from: '' };
const START = '2027-01-01';

function setItem(env, code, patch) {
  const g = env.g;
  g.dbReset_();
  const it = g.readRows_('Items').find((x) => x.code === code);
  const row = { ...it, ...patch, record_version: (it.record_version || 0) + 1 };
  delete row.__row;
  g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]);
  g.dbReset_();
  return it.item_id;
}
function seeded(now) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  return { env, owner };
}
const setSetting = (env, k, v) => { env.g.dbReset_(); env.g.withWriteLock_(() => env.g.writeSetting_(k, v, 'TEST')); env.g.dbReset_(); };
const statusOf = (c, id) => { const r = c.call('record.status', { item_id: id }); assert.equal(r.ok, true, JSON.stringify(r)); return r.data.items[0]; };
const cellMap = (s) => Object.fromEntries(s.cells.map((x) => [x.key, x.st]));

/** Tình trạng tính ở app và ở máy chủ, phải giống nhau; trả {ngày: ô} và kết quả */
const env0 = freshServer({ now: '2027-01-04T08:00:00+07:00' });
function both(type, today, { recs = [], evs = [], start = START, settings = DEFAULTS, grace = 3 } = {}) {
  const it = { ...item0, period_type: type };
  const c = P.itemRecordStatus(it, recs, { today, grace, startSetting: start, evidence: evs, cal: P.offCal(settings) });
  env0.g.DB_.settings = { ...env0.g.settings_(), ...settings };
  const s = env0.g.itemRecordStatus_(it, recs, today, grace, start, 12, evs, {}, env0.g.offCal_());
  const pick = (o) => ({ cells: o.cells.map((x) => x.key + ':' + x.st), due_key: o.due_key, due_st: o.due_st, overdue: o.overdue, late_n: o.late_n });
  assert.deepEqual(plain(pick(s)), pick(c), type + ' ' + today);
  return { m: cellMap(c), s: c };
}
const rec = (from, to = from) => ({ period_from: from, period_to: to, record_date: to, status: 'SUBMITTED' });

test('tháng 1/2027: 01/01 lễ và Chủ nhật 03/01 không báo quá hạn; 02/01 thứ Bảy vẫn phải có; ngày nghỉ có hồ sơ vẫn ✓', () => {
  const { m, s } = both('DAY', '2027-01-11');
  assert.equal(m['2026-12-31'], 'NA', 'trước ngày bắt đầu tính');
  assert.equal(m['2027-01-01'], 'OFF');
  assert.equal(m['2027-01-02'], 'LATE');
  assert.equal(m['2027-01-03'], 'OFF');
  for (const d of ['04', '05', '06']) assert.equal(m['2027-01-' + d], 'LATE', d);
  // Thứ Năm 07/01 + 3 = Chủ nhật 10/01 → hạn chót dời sang thứ Hai 11/01: sáng 11/01 vẫn chưa quá hạn
  assert.equal(P.recordDeadline('2027-01-07', 3, P.offCal(DEFAULTS)), '2027-01-11');
  assert.equal(m['2027-01-07'], 'DUE');
  assert.equal(both('DAY', '2027-01-12').m['2027-01-07'], 'LATE');
  assert.equal(s.late_n, 4);
  const b = both('DAY', '2027-01-11', { recs: [rec('2027-01-01'), rec('2027-01-02')] });
  assert.equal(b.m['2027-01-01'], 'OK', 'ngày lễ có hồ sơ vẫn ✓');
});

test('hồ sơ đủ ngày làm việc → cả tháng 1 không có dấu ! nào, kể cả các Chủ nhật', () => {
  const cal = P.offCal(DEFAULTS);
  const recs = [];
  for (let d = '2027-01-01'; d <= '2027-01-31'; d = P.addDays(d, 1)) if (!P.offDayKind(d, cal)) recs.push(rec(d));
  assert.equal(recs.length, 25, '31 ngày − 5 Chủ nhật − 01/01');
  for (let t = '2027-01-01'; t <= '2027-02-20'; t = P.addDays(t, 1)) {
    const { s } = both('DAY', t, { recs });
    const late = s.cells.filter((c) => c.st === 'LATE').map((c) => c.key);
    // Sau Tết đi làm lại 15/02: ngày làm việc 15, 16… chưa nộp mới bắt đầu báo
    if (t < '2027-02-19') { assert.deepEqual(late, [], t); assert.equal(s.overdue, false, t); } else assert.deepEqual(late.slice(0, 1), ['2027-02-15'], t);
  }
});

test('Tết 01–14/02/2027: ngày, hai tuần nghỉ trọn, hồ sơ tháng 1 không quá hạn trong Tết; sau Tết vẫn báo ngày làm việc cuối còn thiếu', () => {
  const day = both('DAY', '2027-02-14');
  assert.ok(day.s.cells.every((c) => c.st === 'OFF'));
  const wk = both('WEEK', '2027-02-25');
  assert.equal(wk.m['2027-W05'], 'OFF', '01–07/02');
  assert.equal(wk.m['2027-W06'], 'OFF', '08–14/02');
  assert.equal(wk.m['2027-W07'], 'LATE', '15–21/02: có ngày làm việc; hạn chót thứ Tư 24/02');
  assert.equal(wk.m['2027-W01'], 'LATE', 'tuần có một Chủ nhật vẫn phải nộp');
  // Tháng 1 kết thúc 31/01, hạn chót 03/02 trong Tết → dời sang thứ Hai 15/02
  assert.equal(P.recordDeadline('2027-01-31', 3, P.offCal(DEFAULTS)), '2027-02-15');
  for (const t of ['2027-02-04', '2027-02-08', '2027-02-14', '2027-02-15']) { const x = both('MONTH', t); assert.equal(x.m['2027-01'], 'DUE', t); assert.equal(x.s.overdue, false, t); }
  assert.equal(both('MONTH', '2027-02-16').m['2027-01'], 'LATE');
  // Thứ Bảy 30/01 chưa nộp: 16/02 báo quá hạn đúng kỳ 30/01 dù 12 ô gần nhất không còn ngày đó
  const a = both('DAY', '2027-02-16').s;
  assert.equal(a.overdue, true);
  assert.equal(a.due_key, '2027-01-30');
  assert.equal(a.late_n, 0);
  assert.equal(both('DAY', '2027-02-14', { recs: [rec('2027-01-02', '2027-01-29')] }).s.overdue, false, 'trong Tết chưa tới hạn chót của ngày 30/01');
  // Có ngày hồ sơ 30/01 (từ Checksheet hoặc nộp tay) thì không còn quá hạn
  assert.equal(both('DAY', '2027-02-16', { recs: [rec('2027-01-28', '2027-01-30')] }).s.overdue, false);
});

test('tháng, quý, nửa năm, năm không bị miễn; mới bắt đầu tính mà chỉ có ngày nghỉ thì chưa có kỳ đến hạn', () => {
  for (const [type, t, key] of [['MONTH', '2027-03-10', '2027-02'], ['QUARTER', '2027-04-10', '2027-Q1'], ['HALF', '2027-07-10', '2027-H1'], ['YEAR', '2028-01-10', '2027']]) {
    assert.equal(both(type, t).m[key], 'LATE', type);
  }
  const x = both('DAY', '2027-01-05', { start: '2027-01-03' }).s;
  assert.equal(x.due_key, '');
  assert.equal(x.overdue, false);
});

test('app mới với máy chủ cũ (không có cài đặt lịch nghỉ): tính như trước, Chủ nhật vẫn phải nộp', () => {
  const it = { ...item0, period_type: 'DAY' };
  const c = P.itemRecordStatus(it, [], { today: '2027-01-11', grace: 3, startSetting: START, cal: P.offCal({}) });
  assert.equal(cellMap(c)['2027-01-03'], 'LATE');
  assert.equal(c.cells.some((x) => x.st === 'OFF'), false);
  assert.deepEqual(P.itemRecordStatus(it, [], { today: '2027-01-11', grace: 3, startSetting: START }).cells.map((x) => x.st), c.cells.map((x) => x.st));
});

test('lịch tuần trang chủ: Chủ nhật, lễ là ô nghỉ; tuần Tết không nhắc kỳ tuần; hồ sơ tháng 1 nhắc ở hạn chót 15/02', () => {
  const cal = P.offCal(DEFAULTS);
  const day = { ...item0, item_id: 'd', period_type: 'DAY' }, week = { ...item0, item_id: 'w', period_type: 'WEEK' }, month = { ...item0, item_id: 'm', period_type: 'MONTH' };
  const entries = [day, week, month].map((it) => ({ it, recs: [] }));
  const at = (mon, today) => P.weekAgenda(entries, { mon, today, grace: 3, startSetting: START, cal });
  const w1 = at('2026-12-28', '2027-01-02');
  assert.deepEqual(w1.daily[0].cells.map((c) => c.st), ['NA', 'NA', 'NA', 'NA', 'OFF', 'DUE', 'OFF']);
  const tet = at('2027-02-08', '2027-02-10');
  assert.ok(tet.daily[0].cells.every((c) => c.st === 'OFF'));
  assert.deepEqual(tet.agenda, []);
  const back = at('2027-02-15', '2027-02-15');
  const mon = back.agenda.find((d) => d.date === '2027-02-15');
  assert.deepEqual(mon.list.map((x) => [x.it.item_id, x.cell.key, x.carry, x.deadline]).sort(), [['m', '2027-01', true, '2027-02-15'], ['w', '2027-W04', true, '2027-02-15']]);
});

test('sửa lịch: chỉ Quản trị, hỏi PIN; giá trị sai bị từ chối; lưu xong tình trạng đổi ngay và gửi xuống app', () => {
  const { env, owner } = seeded('2027-01-11T08:00:00+07:00');
  const id = setItem(env, 'BM-SX-02-01', { period_type: 'DAY', period_days: 1, records_from: START });
  assert.equal(cellMap(statusOf(owner, id))['2027-01-03'], 'OFF');
  assert.equal(cellMap(statusOf(owner, id))['2027-01-09'], 'DUE');
  const boot = owner.call('sync.bootstrap', {}).data;
  assert.equal(boot.settings.off_weekdays, '7');
  assert.equal(boot.settings.off_dates_json.length, 21);
  const tbp = userClient(env, 'CL3', 3, '583921', { depts: 'CL' });
  assert.equal(tbp.write('settings.edit', { changes: { off_weekdays: '6,7' } }).code, 'FORBIDDEN');
  assert.equal(owner.write('settings.edit', { changes: { off_weekdays: '6,7' } }).code, 'REAUTH_REQUIRED');
  owner.pin(OWNER_PIN);
  const bad = [{ off_weekdays: '8' }, { off_weekdays: '1,2,3,4,5,6,7' }, { off_weekdays: 'CN' }, { off_dates_json: [{ d: '2027-02-30', t: 'TET' }] }, { off_dates_json: [{ d: '2027-01-01', t: 'X' }] },
    { off_dates_json: [{ d: '2027-01-01', t: 'TET' }, { d: '2027-01-01', t: 'HOLIDAY' }] }, { off_dates_json: 'abc' }, { off_dates_json: { d: 1 } }];
  for (const b of bad) assert.equal(owner.write('settings.edit', { changes: b }).code, 'VALIDATION_ERROR', JSON.stringify(b));
  const r = owner.write('settings.edit', { changes: { off_weekdays: '7,6,7', off_dates_json: [{ d: '2027-01-05', t: 'HOLIDAY' }, { d: '2027-01-01', t: 'HOLIDAY' }] }, reason: 'thử' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const m = cellMap(statusOf(owner, id));
  assert.equal(m['2027-01-09'], 'OFF', 'thứ Bảy');
  assert.equal(m['2027-01-05'], 'OFF');
  assert.equal(m['2027-01-04'], 'LATE');
  const st = owner.call('sync.bootstrap', {}).data.settings;
  assert.equal(st.off_weekdays, '6,7');
  assert.deepEqual(plain(st.off_dates_json), [{ d: '2027-01-01', t: 'HOLIDAY' }, { d: '2027-01-05', t: 'HOLIDAY' }]);
  // Bỏ hết: không ngày nào nghỉ
  assert.equal(owner.write('settings.edit', { changes: { off_weekdays: '', off_dates_json: [] } }).ok, true);
  assert.equal(cellMap(statusOf(owner, id))['2027-01-03'], 'LATE');
});

test('máy chủ THẬT vừa dán Code.gs mới (sheet Settings chưa có hai dòng lịch nghỉ, không chạy migrateSchema): có lịch mặc định, sửa được', () => {
  const { env, owner } = seeded('2027-01-11T08:00:00+07:00');
  const g = env.g;
  g.withWriteLock_(() => g.resetRewrite_('Settings', g.readRows_('Settings').filter((r) => !/^off_/.test(r.setting_key))));
  g.cache_().removeAll(['sys:state', 'cfg:settings']);
  g.dbReset_();
  assert.equal(env.rows('Settings').some((r) => /^off_/.test(r.setting_key)), false);
  const id = setItem(env, 'BM-SX-02-01', { period_type: 'DAY', period_days: 1, records_from: START });
  assert.equal(cellMap(statusOf(owner, id))['2027-01-03'], 'OFF');
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.off_weekdays, '7');
  owner.pin(OWNER_PIN);
  const r = owner.write('settings.edit', { changes: { off_weekdays: '', off_dates_json: DEFAULTS.off_dates_json }, reason: '' });
  assert.equal(r.ok, true, JSON.stringify(r));
  g.dbReset_();
  assert.deepEqual(env.rows('Settings').filter((x) => /^off_/.test(x.setting_key)).map((x) => x.setting_key).sort(), ['off_dates_json', 'off_weekdays']);
  assert.equal(cellMap(statusOf(owner, id))['2027-01-03'], 'LATE');
  assert.equal(cellMap(statusOf(owner, id))['2027-01-01'], 'OFF');
});

test('báo cáo Tình trạng hồ sơ: ngày nghỉ có hồ sơ vẫn đếm ✓, tháng 2 không tính Tết và Chủ nhật; có dòng ghi chú ngày nghỉ', () => {
  const { env, owner } = seeded('2027-03-05T08:00:00+07:00');
  const id = setItem(env, 'BM-SX-02-01', { period_type: 'DAY', period_days: 1, records_from: START });
  const r0 = owner.write('record.submit', { record_id: uuid(), item_id: id, period_from: '2027-01-02', period_to: '2027-01-30', pages: 1 });
  assert.equal(r0.ok, true, JSON.stringify(r0));
  const r = owner.write('report.run', { kind: 'RECORDS', filters: { grain: 'MONTH', end: '2027-02', n: 3 } });
  assert.equal(r.ok, true, JSON.stringify(r));
  const rep = r.data.report;
  const row = rep.data.depts.flatMap((d) => d.rows).find((x) => x.code === 'BM-SX-02-01');
  // Hồ sơ phủ cả các Chủ nhật 10, 17, 24 (và 03): những ngày đó có hồ sơ nên được đếm ✓ → 29/29 (02–30/01)
  assert.equal(row.cells[1].t, '29/29');
  assert.equal(row.cells[1].s, 'OK');
  assert.equal(row.cells[2].t, '! 0/12', '15–28/02: 14 ngày − 2 Chủ nhật');
  const lay = env.g.layoutRecords_(rep);
  assert.ok(lay.notes.some((x) => /^Ngày nghỉ/.test(x)), JSON.stringify(plain(lay.notes)));
});

test('Gmail tóm tắt thứ Hai: ngày nghỉ không vào thư; hạn chót ghi đúng ngày đã dời', () => {
  const { env } = seeded('2027-02-22T08:00:00+07:00'); // thứ Hai sau Tết
  const day = setItem(env, 'BM-SX-02-01', { period_type: 'DAY', period_days: 1, records_from: START });
  const month = setItem(env, 'BM-CL-01-01', { period_type: 'MONTH', period_days: 31, records_from: START });
  const want = () => { env.g.dbReset_(); return plain(env.g.mailDesired_(env.g.mailCtx_(env.g.todayVN_()))).filter((x) => x.kind === 'REC_OVERDUE'); };
  const by = (id) => want().find((x) => x.entity_id === id);
  assert.equal(by(month).detail.due_key, '2027-01');
  assert.equal(by(month).detail.deadline, '2027-02-15');
  // 22/02: thứ Năm 18/02 có hạn chót Chủ nhật 21/02 → dời sang 22/02, chưa quá; thứ Tư 17/02 (hạn chót thứ Bảy 20/02) đã quá
  assert.equal(by(day).detail.due_key, '2027-02-17');
  assert.equal(by(day).detail.deadline, '2027-02-20');
});

test('Trạng thái hệ thống: dòng Lịch ngày nghỉ; từ tháng 12 mà năm sau chưa nhập thì báo vàng (như app)', () => {
  for (const [now, ok, note] of [['2026-12-25', 'OK', ''], ['2027-06-01', 'OK', ''], ['2027-12-02', 'WARN', '2028'], ['2028-01-05', 'WARN', '2028']]) {
    const env = freshServer({ now: now + 'T08:00:00+07:00' });
    const h = env.g.healthRows_().find((x) => x.key === 'offdays');
    assert.ok(h, now);
    assert.equal(h.status, ok, now);
    if (note) assert.match(h.note, new RegExp('năm ' + note)); else assert.equal(h.note || '', '');
    assert.match(h.value, /Nghỉ hằng tuần: Chủ nhật/);
    assert.equal(P.offYearMissing(P.offCal(DEFAULTS), now), note ? Number(note) : 0);
  }
  assert.ok(env0.g.LABELS['health.offdays']);
});
