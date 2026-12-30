// Đơn giản hóa (d4.18, 27/12/2026 — người dùng: app chỉ là nơi lưu giữ giấy tờ để đối ứng với ISO):
// - Ẩn / hiện chức năng (Settings modules_off): mặc định của sản phẩm ẩn 8 mục; chuẩn hóa, ẩn theo mục cần nhau; Gmail không nhắc việc của
//   mục ẩn; dữ liệu và thao tác của mục ẩn không mất; máy chủ vừa dán Code.gs (chưa có dòng Settings) chạy được ngay.
// - item.issue: ban hành thẳng biểu đã có mẫu, hàng loạt; ban hành lần mới; bỏ ban hành; ● nhập từ Excel dùng mẫu trong Kho; quyền, PIN,
//   phiên bản dòng, gửi lại; nhập lại Excel cũ không kéo biểu về ◐; tính hồ sơ từ records_from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN, setSetting } from '../helpers.mjs';
import { hasForm, canIssue, canRenew, needsRenew } from '../../js/readyx.js';

const NOW = '2026-12-28T09:00:00+07:00';
const TODAY = '2026-12-28';
const START = '2027-01-01';
const ALL = 'versions,requests,dist,labels,capa,ncr,audits,mreview';
const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ZIP = () => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(300, 1)]).toString('base64');
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const code = (r) => (r.errors ? r.errors[0].code : r.code);

function world(opts = {}) {
  const env = freshServer({ now: NOW, scope: 'CĐ', ...opts });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const item = (c) => env.rows('Items').find((x) => x.code === c);
  const patch = (c, p) => {
    env.g.dbReset_();
    const row = { ...item(c), ...p };
    delete row.__row;
    env.g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]);
    env.g.dbReset_();
  };
  const pin = (c = owner, p = OWNER_PIN) => { ok(c.pin(p)); return c; };
  const tpl = (codes, name = 'BM-CĐ-99.xlsx') => ok(owner.write('tpl.upload', { tpl_id: uuid(), document_id: uuid(), file_name: name, mime_type: XL, content_b64: ZIP(), sheets: codes.map((n) => ({ n, p: 'A4', o: 'P' })) }));
  const issue = (codes, p = {}, o = {}) => owner.write('item.issue', { item_ids: codes.map((c) => item(c).item_id), ...p }, { expected_version: codes.length === 1 ? item(codes[0]).record_version : 0, ...o });
  return { env, owner, item, patch, pin, tpl, issue };
}
/** Biểu cơ điện làm tay, ◐, chưa có phiên bản */
function pickManual(w, n) {
  const open = new Set(w.env.rows('Versions').map((v) => v.item_id));
  const list = w.env.rows('Items').filter((x) => x.dept_code === 'CĐ' && !x.current_version_id && !open.has(x.item_id) && x.status !== 'NA');
  assert.ok(list.length >= n, 'dữ liệu mẫu có ' + list.length + ' biểu cơ điện');
  list.slice(0, n).forEach((x) => w.patch(x.code, { where: 'MANUAL', status: 'DRAFTING', current_rev: '', issued_at: '', review_due: '', issued_source: '', records_from: '', file_missing: false }));
  return list.slice(0, n).map((x) => x.code);
}

/* ---------------- Ẩn / hiện chức năng ---------------- */

test('mặc định ẩn 8 mục, cả khi bảng Settings chưa có dòng (vừa dán Code.gs); gửi xuống app', () => {
  const { env, owner } = world({ modulesOff: null });
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.modules_off, ALL);
  const g = env.g;
  g.dbReset_();
  g.withWriteLock_(() => g.resetRewrite_('Settings', g.readRows_('Settings').filter((r) => r.setting_key !== 'modules_off')));
  g.dbReset_();
  g.cache_().removeAll(['sys:state', 'cfg:settings']);
  assert.equal(env.rows('Settings').some((r) => r.setting_key === 'modules_off'), false);
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.modules_off, ALL);
  owner.pin(OWNER_PIN);
  ok(owner.write('settings.edit', { changes: { modules_off: 'capa' }, reason: 'thử' }));
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.modules_off, 'capa,ncr,audits');
  assert.equal(env.rows('Settings').filter((r) => r.setting_key === 'modules_off').length, 1);
  assert.equal(env.g.moduleOn_('capa'), false);
  assert.equal(env.g.moduleOn_('records'), true, 'mục không ẩn được thì luôn hiện');
});

test('sửa cài đặt: chuẩn hóa thứ tự, trùng; tắt mục gốc thì mục cần nó tắt theo; mã lạ báo lỗi; chỉ Quản trị, cần PIN; app nhận ngay', () => {
  const w = world({ modulesOff: null });
  const { env, owner } = w;
  const set = (c, v) => c.write('settings.edit', { changes: { modules_off: v }, reason: 'thử' });
  const tk = userClient(env, 'TK1', 3, '583931', { secretary: true });
  assert.equal(set(tk, '').code, 'FORBIDDEN');
  w.pin();
  ok(set(owner, 'capa, capa mreview'));
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.modules_off, 'capa,ncr,audits,mreview', 'NC và đánh giá nội bộ cần Khắc phục');
  ok(set(owner, 'versions'));
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.modules_off, 'versions,requests');
  const r = set(owner, 'versions,records');
  assert.equal(r.ok, false);
  assert.equal(code(r), 'INVALID_VALUE');
  ok(set(owner, ''));
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.modules_off, '', 'hiện hết');
});

test('mục ẩn: Gmail không nhắc việc của mục đó, dữ liệu vẫn đồng bộ, thao tác vẫn nhận; hồ sơ quá hạn vẫn nhắc', () => {
  const { env } = world();
  const kinds = ['VERSION_WAIT', 'CAPA_DUE', 'CAPA_VERIFY', 'CAPA_REPLY', 'NCR_DECIDE', 'NCR_DUE', 'AUDIT_SOON'];
  env.g.dbReset_();
  kinds.concat(['REC_OVERDUE', 'REVIEW_DUE']).forEach((k) => assert.equal(env.g.mailKindOn_(k), true, k));
  setSetting(env, 'modules_off', ALL);
  kinds.forEach((k) => assert.equal(env.g.mailKindOn_(k), false, k));
  ['REC_OVERDUE', 'REVIEW_DUE'].forEach((k) => assert.equal(env.g.mailKindOn_(k), true, k));
  // Mọi loại thư máy chủ có thể gửi đều đã xếp mục: thêm loại mới mà quên thì test này báo
  const all = [...env.g.MAIL_KINDS_ || []];
  all.forEach((k) => assert.ok(kinds.includes(k) || ['REC_OVERDUE', 'REVIEW_DUE'].includes(k), 'loại thư chưa xếp mục: ' + k));
});

/* ---------------- item.issue ---------------- */

test('ban hành hàng loạt: biểu có mẫu → ● lần 01, ngày ban hành, hạn rà soát +12 tháng, tính hồ sơ từ 01/01/2027; biểu không có mẫu bị bỏ qua kèm lý do', () => {
  const w = world();
  const [a, b, c] = pickManual(w, 3);
  w.tpl([a, b + '-TH']);
  w.pin();
  const r = ok(w.issue([a, b, c], { issued_at: TODAY, records_from: START }));
  assert.deepEqual([r.data.issued, r.data.codes.slice().sort()], [2, [a, b].sort()]);
  assert.deepEqual(r.data.skipped.map((x) => [x.code, x.reason]), [[c, 'TPL_NONE']]);
  [a, b].forEach((x) => {
    const it = w.item(x);
    assert.deepEqual([it.status, it.current_rev, it.issued_at, it.review_due, it.records_from, it.issued_source, it.file_missing],
      ['ISSUED', '01', TODAY, '2027-12-28', START, 'TPL', false], x);
  });
  assert.equal(w.item(c).status, 'DRAFTING');
  const log = w.env.rows('AuditLogs').filter((x) => x.action === 'item.issue');
  assert.equal(log.length, 1, 'một dòng nhật ký cho cả lượt');
});

test('hồ sơ: trước ngày bắt đầu tính không báo gì; sau kỳ đầu mà không nộp thì quá hạn', () => {
  const w = world();
  const [a] = pickManual(w, 1);
  w.patch(a, { period_type: 'MONTH' });
  w.tpl([a]);
  w.pin();
  ok(w.issue([a], { issued_at: TODAY, records_from: START }));
  const at = (now) => {
    w.env.clock.advance(new Date(now).getTime() - w.env.clock.Date.now());
    if (!w.owner.call('record.status', {}).ok) ok(w.owner.login('NV-001', OWNER_PIN));
    return ok(w.owner.call('record.status', { item_id: w.item(a).item_id })).data.items[0];
  };
  assert.equal(at('2027-01-20T09:00:00+07:00').overdue, false);
  assert.equal(at('2027-02-22T09:00:00+07:00').overdue, true, 'tháng 1/2027 không có hồ sơ (hạn dời qua Tết)');
});

test('biểu in từ app M&E / Checksheet không cần tệp mẫu; ngày sai bị chặn; ✕, đang có bản soạn, ban hành bằng Phiên bản thì không ban hành thẳng', () => {
  const w = world();
  const [a, b, c] = pickManual(w, 3);
  w.patch(a, { where: 'ME' });
  w.tpl([b, c]);
  w.pin();
  assert.equal(code(w.issue([a], { issued_at: '2026-12-29' })), 'ISSUE_DATE', 'sau hôm nay');
  assert.equal(code(w.issue([a], { issued_at: '2026-02-30' })), 'ISSUE_DATE');
  assert.equal(code(w.issue([a], { issued_at: TODAY, records_from: '2026-12-01' })), 'RECORDS_FROM');
  assert.equal(code(w.issue([a], { issued_at: TODAY, records_from: '2029-01-01' })), 'RECORDS_FROM');
  assert.equal(code(w.owner.write('item.issue', { item_ids: [] })), 'ID_INVALID');
  assert.equal(code(w.owner.write('item.issue', { item_ids: Array.from({ length: 101 }, uuid) })), 'ID_INVALID');
  assert.equal(code(w.owner.write('item.issue', { item_ids: [uuid()] }, { expected_version: 1 })), 'ID_INVALID');
  ok(w.issue([a]));
  assert.equal(code(w.issue([a])), 'ITEM_ISSUED');
  w.patch(b, { status: 'NA' });
  assert.equal(code(w.issue([b])), 'ITEM_NA');
  w.patch(b, { status: 'ISSUED', current_version_id: uuid(), issued_source: 'APP' });
  assert.equal(code(w.issue([b])), 'VERSION_OWNED');
  ok(w.owner.write('version.save', { version_id: uuid(), item_id: w.item(c).item_id, change_summary_vi: 'Bản đầu' }));
  assert.equal(code(w.issue([c])), 'VERSION_OPEN');
});

test('quyền và PIN: nhân viên, trưởng bộ phận → FORBIDDEN trước PIN; Thư ký ISO làm được sau khi nhập PIN; dòng cũ → xung đột; gửi lại không ban hành hai lần', () => {
  const w = world();
  const [a, b] = pickManual(w, 2);
  w.tpl([a, b]);
  const p = { item_ids: [w.item(a).item_id] };
  const ev = { expected_version: w.item(a).record_version };
  assert.equal(userClient(w.env, 'NV2', 2, '583932', { depts: 'CĐ' }).write('item.issue', p, ev).code, 'FORBIDDEN');
  assert.equal(userClient(w.env, 'TB3', 3, '583933', { depts: 'CĐ' }).write('item.issue', p, ev).code, 'FORBIDDEN');
  const tk = userClient(w.env, 'TK2', 2, '583934', { secretary: true });
  assert.equal(tk.write('item.issue', p, ev).code, 'REAUTH_REQUIRED');
  w.pin(tk, '583934');
  assert.equal(tk.write('item.issue', p, { expected_version: ev.expected_version + 7 }).code, 'VERSION_CONFLICT');
  const op = uuid();
  const r1 = ok(tk.write('item.issue', p, { ...ev, operation_id: op }));
  const r2 = ok(tk.write('item.issue', p, { ...ev, operation_id: op }));
  assert.equal(r2.data.record_version, r1.data.record_version);
  assert.equal(w.item(a).record_version, ev.expected_version + 1);
});

test('● nhập từ Excel chưa có tệp mà Kho đã có mẫu: chỉ bỏ cờ thiếu tệp, giữ lần, ngày ban hành và ngày bắt đầu tính', () => {
  const w = world();
  const [a] = pickManual(w, 1);
  setSetting(w.env, 'records_start_date', '2026-11-06');
  w.patch(a, { status: 'ISSUED', current_rev: '03', issued_at: '2026-05-10', review_due: '2027-05-10', issued_source: 'IMPORT', file_missing: true });
  w.tpl([a]);
  w.pin();
  ok(w.issue([a]));
  const it = w.item(a);
  assert.deepEqual([it.status, it.current_rev, it.issued_at, it.review_due, it.file_missing, it.records_from], ['ISSUED', '03', '2026-05-10', '2027-05-10', false, '2026-11-06']);
});

test('sửa mẫu → ban hành lần mới (01 → 02, cần nội dung thay đổi, ngày bắt đầu tính giữ nguyên); bấm nhầm → bỏ ban hành về ◐, hồ sơ giữ nguyên', () => {
  const w = world();
  const [a, b] = pickManual(w, 2);
  w.tpl([a, b]);
  w.pin();
  assert.equal(code(w.issue([a], { next: true, note: 'x' })), 'ITEM_NOT_ISSUED');
  assert.equal(code(w.issue([a], { undo: true, note: 'x' })), 'ISSUE_UNDO');
  ok(w.issue([a, b], { issued_at: '2026-12-01', records_from: START }));
  assert.equal(w.issue([a], { next: true }).code, 'VALIDATION_ERROR', 'thiếu nội dung thay đổi');
  assert.equal(w.issue([a, b], { next: true, note: 'x' }).code, 'VALIDATION_ERROR', 'lần mới: từng biểu');
  ok(w.issue([a], { next: true, issued_at: TODAY, note: 'Thêm cột ca' }));
  let it = w.item(a);
  assert.deepEqual([it.current_rev, it.issued_at, it.review_due, it.records_from], ['02', TODAY, '2027-12-28', START]);
  assert.equal(w.issue([a], { undo: true }).code, 'VALIDATION_ERROR', 'thiếu lý do');
  const recs = w.env.rows('Records').length;
  ok(w.issue([a], { undo: true, note: 'Bấm nhầm' }));
  it = w.item(a);
  assert.deepEqual([it.status, it.issued_at, it.records_from, it.issued_source], ['DRAFTING', '', '', '']);
  assert.equal(w.env.rows('Records').length, recs);
  ok(w.issue([a], { records_from: START }));
  assert.equal(w.item(a).status, 'ISSUED', 'ban hành lại được');
});

test('nhập lại tệp Excel cũ (còn ghi ◐): biểu ban hành trong app vẫn ●; ngừng dùng ✕ rồi dùng lại về ●', () => {
  const w = world();
  const [a] = pickManual(w, 1);
  w.tpl([a]);
  w.pin();
  ok(w.issue([a], { records_from: START }));
  assert.ok(w.env.g.versionOwned_(w.item(a)), 'tình trạng do app quyết định, không theo Excel');
  ok(w.owner.write('item.setNa', { item_id: w.item(a).item_id, na: true, reason: 'Thử' }, { expected_version: w.item(a).record_version }));
  ok(w.owner.write('item.setNa', { item_id: w.item(a).item_id, na: false }, { expected_version: w.item(a).record_version }));
  assert.equal(w.item(a).status, 'ISSUED');
});

test('app và máy chủ cùng một luật: biểu nào ban hành thẳng được', () => {
  const w = world();
  const items = w.env.rows('Items');
  w.tpl(items.filter((x) => x.dept_code === 'CĐ').slice(0, 4).map((x) => x.code));
  w.env.g.dbReset_();
  const rows = w.env.g.readRows_('Items');
  const ids = w.env.g.tplItemIds_(rows);
  const byItem = new Map(Object.keys(ids).map((k) => [k, [{}]]));
  let n = 0;
  rows.filter((x) => x.dept_code === 'CĐ' && !x.archived_at).forEach((x) => {
    [['NONE', false], ['DRAFTING', false], ['ISSUED', false], ['ISSUED', true], ['NA', false]].forEach(([status, file_missing]) => ['', 'v1'].forEach((cv) => [false, true].forEach((open) => {
      const it = { ...x, status, file_missing, current_version_id: cv };
      const server = w.env.g.itemIssueBlock_(it, 'issue', ids, open ? { [it.item_id]: true } : {}) === '';
      assert.equal(canIssue(it, hasForm(it, byItem), open), server, [x.code, status, file_missing, cv, open].join(' '));
      n++;
    })));
  });
  assert.ok(n > 50);
});

/* ---------------- Ban hành lần mới hàng loạt (d4.20) ---------------- */

test('cần ban hành lần mới: chỉ biểu ● ban hành thẳng, có tệp trong Kho, mẫu đã bị thay sau lần ban hành; cùng ngày thì so với lần đổi cuối', () => {
  const it = { status: 'ISSUED', issued_at: '2026-12-28', updated_at: '2026-12-28T10:00:00+07:00', current_version_id: '', file_missing: false };
  assert.equal(canRenew(it, true, false), true);
  assert.equal(canRenew(it, false, false), false, 'không có tệp trong Kho (in từ app M&E / Checksheet)');
  assert.equal(canRenew(it, true, true), false, 'đang có phiên bản soạn');
  [{ status: 'DRAFTING' }, { status: 'NA' }, { file_missing: true }, { current_version_id: 'v' }].forEach((p) => assert.equal(canRenew({ ...it, ...p }, true, false), false, JSON.stringify(p)));
  assert.equal(needsRenew(it, '2026-12-31T08:00:00+07:00', true), true);
  assert.equal(needsRenew(it, '2026-12-31T08:00:00+07:00', false), false, 'chưa từng thay tệp: lần đầu có mẫu');
  assert.equal(needsRenew(it, '2026-12-27T08:00:00+07:00', true), false, 'mẫu có trước lần ban hành');
  assert.equal(needsRenew(it, '2026-12-28T15:00:00+07:00', true), true, 'thay mẫu cùng ngày, sau khi ban hành');
  assert.equal(needsRenew({ ...it, updated_at: '2026-12-28T15:05:00+07:00' }, '2026-12-28T15:00:00+07:00', true), false, 'đã ban hành lần mới sau khi thay');
  assert.equal(needsRenew(it, '', true), false);
});
