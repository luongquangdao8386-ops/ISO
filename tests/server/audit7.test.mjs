// d4.15 (Rà soát – phiên 7) phần máy chủ: sao lưu, thử khôi phục, xóa sạch (chỉ trên máy chủ giả lập), phiên bản app tối thiểu, tốc độ khi nhiều dữ liệu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, makeClient, uuid, APP_VERSION, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';
import { world } from '../world.mjs';
import { bigWorld, sheetCost } from '../big.mjs';
import { loadScript } from '../gas-mock.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const errCode = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
const setNow = (env, iso) => { env.clock.offset = Date.parse(iso) - Date.now(); env.g.dbReset_(); };
const triggers = (env) => env.g.ScriptApp.getProjectTriggers();
const oneShots = (env) => triggers(env).filter((t) => t.spec.fn === 'backupData' && t.spec.after);
const file = (env, id) => env.drive._files.get(id);
const NOW = '2026-12-22T08:00:00+07:00';

function admin(now = NOW) {
  const env = freshServer({ now });
  const owner = ownerClient(env);
  ok(owner.pin(OWNER_PIN));
  return { env, owner };
}

/* ---------------- Sao lưu ---------------- */

test('S1 bấm Sao lưu ngay rồi đổi thứ / giờ sao lưu, hay chạy lại installTriggers: bản đang chờ vẫn chạy, không kẹt "đang chờ" tới tuần sau', () => {
  const { env, owner } = admin();
  assert.equal(ok(owner.write('backup.run')).data.already, false);
  assert.equal(oneShots(env).length, 1);
  ok(owner.write('settings.edit', { changes: { backup_weekday: 'MONDAY', backup_hour: 3 } }));
  assert.equal(oneShots(env).length, 1, 'lần Sao lưu ngay vẫn còn');
  env.g.installTriggers();
  assert.deepEqual(triggers(env).map((t) => t.spec.fn).sort(), ['backupData', 'backupData', 'runBackgroundJobs', 'sendDueMail', 'syncEvidenceHourly']);
  env.g.backupData();
  const v = ok(owner.call('backup.view')).data;
  assert.equal(v.queued, false);
  assert.equal(v.last_backup_status, 'VERIFIED');
  assert.equal(triggers(env).filter((t) => t.spec.weekDay === 'MONDAY').length, 1, 'trigger hằng tuần theo ngày mới');
});

test('S2 trigger chạy một lần bị mất (xóa tay trong trình soạn): không báo đang chờ, bấm Sao lưu ngay lập lịch lại được', () => {
  const { env, owner } = admin();
  ok(owner.write('backup.run'));
  oneShots(env).forEach((t) => env.g.ScriptApp.deleteTrigger(t));
  assert.equal(ok(owner.call('backup.view')).data.queued, false, 'không còn gì chờ');
  assert.equal(ok(owner.write('backup.run')).data.already, false);
  assert.equal(oneShots(env).length, 1);
  assert.equal(ok(owner.write('backup.run')).data.already, true, 'bấm lần nữa khi đang chờ: không lập thêm');
  assert.equal(oneShots(env).length, 1);
});

test('S3 có người ghi trong lúc chép: báo Không nhất quán, tự chạy lại sau 15 phút và đạt; bản không kiểm chứng không tính là sao lưu', () => {
  const w = world();
  const { env, c } = w;
  let n = 0;
  env.drive._afterCopy = () => { if (n++ === 0) { const it = w.item('BM-SX-02-01'); ok(c[OWNER_CODE].write('item.edit', { item_id: it.item_id, note: 'ghi lúc đang chép' }, { expected_version: it.record_version })); } };
  const m1 = env.g.backupData();
  assert.equal(m1.status, 'INCONSISTENT', JSON.stringify(m1));
  env.drive._afterCopy = null;
  assert.equal(oneShots(env).length, 1, 'hẹn chạy lại');
  assert.equal(oneShots(env)[0].spec.after, 15 * 60000);
  const health = () => { env.g.dbReset_(); return env.g.healthRows_().find((x) => x.key === 'last_backup').status; };
  assert.equal(health(), 'WARN');
  env.clock.offset += 16 * 60000;
  const m2 = env.g.backupData();
  assert.equal(m2.status, 'VERIFIED');
  assert.equal(m2.retry, true);
  assert.equal(oneShots(env).length, 0);
  assert.equal(health(), 'OK');
});

test('S4 sao lưu hỏng ở bước dọn bản cũ, ghi manifest hay ghi trạng thái: vẫn ra kết quả đúng, không mất lượt chạy lại, xóa sạch vẫn biết là đã sao lưu', () => {
  const { env, owner } = admin();
  const once = (fn, body) => { const real = env.g[fn]; env.g[fn] = () => { throw new Error('Service error: Drive'); }; try { return body(); } finally { env.g[fn] = real; } };
  let m = once('pruneBackups_', () => env.g.backupData());
  assert.equal(m.status, 'VERIFIED', 'bản sao đã xong thì dọn lỗi không làm hỏng');
  assert.equal(ok(owner.call('backup.view')).data.last_backup_status, 'VERIFIED');
  // Không nhất quán + dọn lỗi: vẫn hẹn chạy lại
  setNow(env, '2026-12-23T08:00:00+07:00');
  let n = 0;
  env.drive._afterCopy = () => { if (n++ === 0) env.g.withWriteLock_(() => { const st = env.g.readState_(); env.g.stateWrite_(st, { sync_revision: ['INT', Number(st.map.sync_revision || 0) + 1] }, 'x'); }); };
  m = once('pruneBackups_', () => env.g.backupData());
  env.drive._afterCopy = null;
  assert.equal(m.status, 'INCONSISTENT');
  assert.equal(oneShots(env).length, 1);
  env.g.backupData();
  // Ghi manifest.json lỗi: không coi là bản đã kiểm chứng (không khôi phục được từ bản không có manifest), màn Sao lưu và trạng thái nói cùng một điều
  setNow(env, '2026-12-24T08:00:00+07:00');
  const folder = env.g.DriveApp.getFolderById(env.props.getProperty('DRIVE_BACKUP_FOLDER_ID'));
  const realRoot = env.g.backupRoot_;
  env.g.backupRoot_ = () => new Proxy(folder, { get: (t, k) => (k === 'createFolder' ? (name) => new Proxy(t.createFolder(name), { get: (f, kk) => (kk === 'createFile' ? () => { throw new Error('Service error: Drive'); } : f[kk]) }) : t[k]) });
  try { m = env.g.backupData(); } finally { env.g.backupRoot_ = realRoot; }
  assert.equal(m.status, 'FAILED');
  const v = ok(owner.call('backup.view')).data;
  assert.equal(v.last_backup_status, 'FAILED');
  assert.equal(v.last_backup_ref, '2026-12-24_0800');
});

test('S5 dọn bản sao lưu cũ không đụng tệp máy chủ đang dùng làm dữ liệu (khôi phục tay: trỏ thẳng ID vào tệp trong thư mục sao lưu)', () => {
  const { env, owner } = admin();
  ok(owner.write('settings.edit', { changes: { backup_keep_count: 2 } }));
  const first = env.g.backupData();
  env.props.setProperty('BUSINESS_SPREADSHEET_ID', first.files.business);
  env.props.setProperty('SECURITY_SPREADSHEET_ID', first.files.security);
  for (let d = 23; d < 28; d++) { setNow(env, `2026-12-${d}T02:00:00+07:00`); assert.equal(env.g.backupData().status, 'VERIFIED'); }
  assert.equal(!!file(env, first.files.business).trashed, false, 'tệp dữ liệu đang chạy không vào thùng rác');
  assert.equal(!!file(env, first.files.security).trashed, false);
  assert.equal(env.g.listBackups_().length, 3, 'bản đang dùng + 2 bản mới nhất');
});

/* ---------------- Cài đặt, nhật ký ---------------- */

test('S6 phiên bản app tối thiểu: nhận đủ số bản (1.0.0-d4.10), chặn đúng máy chạy bản cũ hơn; cao hơn bản máy chủ thì không lưu (mọi máy, kể cả Quản trị, sẽ không vào được để sửa lại)', () => {
  const { env, owner } = admin();
  const as = (v) => ({ app_version: v });
  const cur = env.g.SERVER_VERSION;
  ok(owner.write('settings.edit', { changes: { min_client_version: '1.0.0-d4.10' } }, as(cur)));
  assert.equal(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d4.9')).code, 'CLIENT_UPDATE_REQUIRED');
  assert.equal(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d3.12')).code, 'CLIENT_UPDATE_REQUIRED');
  ok(owner.call('sync.changes', { cursor: 0 }, as('1.0.0-d4.10')));
  for (const v of ['2.0.0', '1.0.1', '1.0.0-d99.1', 'abc', '1.0', '1.0.0-', '1.0.0-d4', '']) {
    assert.equal(errCode(owner.write('settings.edit', { changes: { min_client_version: v } }, as(cur))), 'INVALID_VALUE', v);
  }
  ok(owner.write('settings.edit', { changes: { min_client_version: cur } }, as(cur)));
  ok(owner.call('sync.changes', { cursor: 0 }, as(cur)));
  ok(owner.write('settings.edit', { changes: { min_client_version: '1.0.0' } }, as(cur)));
  ok(owner.call('sync.changes', { cursor: 0 }, as(APP_VERSION)));
});

test('S7 cấp lại PIN owner: nhật ký ghi đúng số giờ PIN tạm còn hạn theo Cài đặt', () => {
  const { env, owner } = admin();
  ok(owner.write('settings.edit', { changes: { temp_pin_hours: 24 } }));
  env.props.setProperty('OWNER_RESET_TEMP_PIN', '905172');
  env.g.dbReset_();
  env.logs.length = 0;
  env.g.adminResetOwnerPin();
  assert.ok(env.logs.some((l) => /24 giờ/.test(l)), env.logs.join('\n'));
  assert.ok(!env.logs.some((l) => /72 giờ/.test(l)));
});

/* ---------------- Thử khôi phục ---------------- */

const rowsOf = (env, id, name) => env.ssApp.openById(id).getSheetByName(name).getLastRow() - 1;
const prop = (env, k) => env.props.getProperty(k);

/** Có dữ liệu → sao lưu → làm tiếp vài việc (biểu sửa, hồ sơ mới, người mới, đổi PIN) */
function drill() {
  const w = world();
  const { env, c, id, item } = w;
  const it = item('BM-SX-02-01');
  const n0 = env.rows('Records').length;
  const m = env.g.backupData();
  assert.equal(m.status, 'VERIFIED');
  env.clock.offset += 3600000; env.g.dbReset_(); w.pinAll();
  const rec = { record_id: uuid(), item_id: it.item_id, period_from: '2026-11-08', period_to: '2026-11-08', pages: 0, note: 'sổ giấy' };
  const r = ok(c.SX2.write('record.submit', rec));
  ok(c[OWNER_CODE].write('item.edit', { item_id: it.item_id, note: 'sửa sau khi sao lưu' }, { expected_version: item('BM-SX-02-01').record_version }));
  const late = userClient(env, 'KT9', 2, '583929', { depts: 'SX' });
  const ch = ok(c.SX2.call('pin.change', { current_pin: '583920', new_pin: '472915' }));
  c.SX2.token = ch.data.token;
  ok(c.SX2.call('sync.changes', { cursor: 0 }));
  const old = { biz: prop(env, 'BUSINESS_SPREADSHEET_ID'), sec: prop(env, 'SECURITY_SPREADSHEET_ID'), epoch: prop(env, 'DATASET_EPOCH') };
  return { w, env, c, id, it, n0, m, late, old, code: r.data.record.code };
}

test('K1 khôi phục: dữ liệu về đúng lúc sao lưu, mọi phiên cũ phải đăng nhập lại (không kẹt), ghi tiếp được, mã mới không trùng mã đã cấp; tệp cũ và bản sao lưu còn nguyên', () => {
  const { w, env, c, it, n0, m, late, old, code } = drill();
  // Chưa chọn bản: chỉ in danh sách, không đổi gì
  env.logs.length = 0;
  assert.equal(env.g.adminRestoreBackup(), null);
  assert.ok(env.logs.some((l) => l.includes(m.folder)), 'in tên bản để chọn');
  assert.equal(prop(env, 'BUSINESS_SPREADSHEET_ID'), old.biz);
  const toks = [[c.SX2.token, 'SX2'], [c[OWNER_CODE].token, 'owner'], [late.token, 'KT9']];
  env.props.setProperty('RESTORE_REF', m.folder);
  env.g.adminRestoreBackup();
  env.g.dbReset_();
  assert.equal(env.rows('Records').length, n0);
  assert.notEqual(w.item('BM-SX-02-01').note, 'sửa sau khi sao lưu');
  assert.equal(env.rows('Users').some((u) => u.employee_code === 'KT9'), false);
  assert.equal(prop(env, 'MAINTENANCE_MODE'), 'false');
  assert.equal(prop(env, 'RESTORE_REF'), null, 'chỉ dùng một lần');
  assert.notEqual(prop(env, 'DATASET_EPOCH'), old.epoch);
  const st = env.g.readState_().map;
  assert.equal(st.restored_from_ref, m.folder);
  assert.equal(st.dataset_epoch, prop(env, 'DATASET_EPOCH'));
  assert.ok(st.last_restore_at && st.restored_backup_at);
  // Mọi máy đang đăng nhập (kể cả người tạo sau lần sao lưu): báo dữ liệu đặt lại, không phải lỗi lạ
  for (const [tok, who] of toks) assert.equal(c.SX2.call('sync.changes', { cursor: 0 }, { token: tok, dataset_epoch: old.epoch }).code, 'DATASET_RESET', who);
  // Đăng nhập lại ngay bằng PIN lúc sao lưu
  const k2 = makeClient(env);
  assert.equal(k2.login('SX2', '472915').ok, false, 'PIN đổi sau lần sao lưu không còn dùng');
  ok(k2.login('SX2', '583920'));
  assert.equal(ok(k2.call('sync.bootstrap', {})).data.server_version, env.g.SERVER_VERSION);
  const r = ok(k2.write('record.submit', { record_id: uuid(), item_id: it.item_id, period_from: '2026-11-09', period_to: '2026-11-09', pages: 0, note: 'sau khôi phục' }));
  assert.equal(env.rows('Records').length, n0 + 1);
  assert.notEqual(r.data.record.code, code, 'mã đã cấp trước khi khôi phục (có thể đã ghi trên giấy) không cấp lại');
  // Tệp trước khi khôi phục + bản sao lưu: không đổi, không vào thùng rác
  assert.equal(rowsOf(env, old.biz, 'Records'), n0 + 1);
  assert.match(file(env, old.biz).name, /^ISO_NghiepVu.*\(thay 2026-11-12_\d{4}\)$/);
  assert.equal(rowsOf(env, m.files.business, 'Records'), n0);
  for (const x of [old.biz, old.sec, m.files.business, m.files.security]) assert.equal(!!file(env, x).trashed, false);
  assert.equal(triggers(env).length, 4);
  assert.ok(env.rows('AuditLogs').some((a) => a.action === 'system.restore'));
  // Sao lưu bản vừa khôi phục: đạt
  env.clock.offset += 3600000;
  assert.equal(env.g.backupData().status, 'VERIFIED');
});

test('K2 khôi phục khi bảng tính đang dùng đã mất; tên sai, bản chép thiếu dòng: dừng, app chạy tiếp với dữ liệu cũ', () => {
  const { env, c, m, n0, old } = drill();
  const go = (ref) => { env.props.setProperty('RESTORE_REF', ref); env.g.adminRestoreBackup(); };
  assert.throws(() => go('2026-01-01_0000'), /Không có bản sao lưu/);
  let n = 0;
  env.drive._afterCopy = (src, x) => { if (n++ === 0) env.ssApp.openById(x).getSheetByName('Records').deleteRow(2); };
  assert.throws(() => go(m.folder), /lệch số dòng.*Records/);
  env.drive._afterCopy = null;
  assert.equal(prop(env, 'BUSINESS_SPREADSHEET_ID'), old.biz);
  assert.equal(prop(env, 'DATASET_EPOCH'), old.epoch);
  assert.equal(prop(env, 'MAINTENANCE_MODE'), 'false');
  ok(c[OWNER_CODE].call('sync.changes', { cursor: 0 }));
  // Bảng tính nghiệp vụ bị xóa hẳn khỏi Drive
  env.ssApp._books.delete(old.biz); env.drive._files.delete(old.biz);
  go(m.folder);
  assert.equal(env.rows('Records').length, n0);
  const o = makeClient(env);
  ok(o.login(OWNER_CODE, OWNER_PIN));
  ok(o.call('sync.changes', { cursor: 0 }));
});

test('K3 trong lúc khôi phục không ai ghi được vào bảng cũ; đang bật bảo trì sẵn thì khôi phục xong vẫn bảo trì', () => {
  const { env, c, it, m } = drill();
  const codes = [];
  const submit = (cl, d) => cl.write('record.submit', { record_id: uuid(), item_id: it.item_id, period_from: d, period_to: d, pages: 0, note: 'x' });
  env.drive._afterCopy = () => { codes.push(submit(c.SX2, '2026-11-10').code); };
  env.g.adminMaintenanceOn();
  env.props.setProperty('RESTORE_REF', m.folder);
  env.g.adminRestoreBackup();
  assert.deepEqual(codes, ['SYSTEM_MAINTENANCE', 'SYSTEM_MAINTENANCE']);
  assert.equal(prop(env, 'MAINTENANCE_MODE'), 'true');
  env.g.adminMaintenanceOff();
  const k = makeClient(env);
  ok(k.login('SX2', '583920'));
  ok(submit(k, '2026-11-10'));
});

test('K4 xóa sạch nhầm rồi khôi phục từ bản tự sao lưu trước khi xóa: dữ liệu và tệp (ảnh hồ sơ, PDF) mở lại được, việc nền không bỏ tệp vào thùng rác lần nữa', () => {
  const w = world();
  const { env, c } = w;
  const count = () => Object.fromEntries(['Items', 'Versions', 'Records', 'Capas', 'Documents', 'TplFiles', 'Clauses'].map((n) => [n, env.rows(n).length]));
  const before = count();
  const ids = env.rows('Documents').flatMap((d) => [d.drive_file_id, d.thumb_drive_file_id]).filter(Boolean);
  // Hết thời gian giữa chừng khi bỏ tệp: còn danh sách tệp chờ việc nền làm tiếp
  env.g.RESET_BUDGET_MS_ = -1;
  const r = ok(c[OWNER_CODE].write('system.reset', { mode: 'ALL', confirm: 'XÓA TOÀN BỘ' }));
  env.g.RESET_BUDGET_MS_ = 270000;
  assert.ok(r.data.files_left > 0);
  assert.equal(env.rows('Records').length, 0);
  ids.slice(0, 5).forEach((x) => { file(env, x).trashed = true; });
  env.clock.offset += 3600000; env.g.dbReset_();
  env.props.setProperty('RESTORE_REF', r.data.backup);
  env.g.adminRestoreBackup();
  env.g.dbReset_();
  assert.deepEqual(count(), before);
  env.g.runBackgroundJobs();
  assert.deepEqual(ids.filter((x) => file(env, x).trashed), [], 'tệp ra khỏi thùng rác và ở lại');
  const st = env.g.readState_().map;
  assert.equal(st.maintenance_mode, false, 'bản sao chụp lúc đang bảo trì');
  assert.equal(prop(env, 'RESET_TRASH_FILE'), null);
  const o = makeClient(env);
  ok(o.login(OWNER_CODE, OWNER_PIN));
  const doc = env.rows('Documents').find((d) => d.entity_type === 'RECORD');
  ok(o.call('doc.get', { document_id: doc.document_id }));
  // Xóa sạch lại được bình thường
  ok(o.pin(OWNER_PIN));
  ok(o.write('system.reset', { mode: 'KEEP_CATALOG', confirm: 'XÓA TOÀN BỘ' }));
});

test('K5 khôi phục không làm gửi lại thư nhắc hạn đã gửi sau lần sao lưu', () => {
  const { env, m } = drill();
  const log = (o) => ({ notification_id: uuid(), dedupe_key: 'k:' + o.stage, run_date: '2026-11-12', recipient_id: 'x', entity_type: 'ITEM', entity_id: 'y', ...o });
  env.g.withWriteLock_(() => env.g.insertRows_('NotificationLogs', [log({ stage: 'A', status: 'SENT' }), log({ stage: 'B', status: 'QUEUED' })]));
  env.props.setProperty('RESTORE_REF', m.folder);
  env.g.adminRestoreBackup();
  env.g.dbReset_();
  assert.deepEqual(env.rows('NotificationLogs').map((x) => [x.dedupe_key, x.status]).sort(), [['k:A', 'SENT'], ['k:B', 'SKIPPED']]);
});

/* ---------------- Xóa sạch (chỉ trên máy chủ giả lập) ---------------- */

test('R1 xóa sạch đứt giữa chừng ở bất kỳ bước ghi nào: hết bảo trì, owner vào lại và chạy lại được, kết quả như xóa một lần, không tệp nào bị bỏ quên trên Drive', () => {
  const clear = 'resetClearRows_';
  const left = (env) => Object.fromEntries(['Items', 'Versions', 'Records', 'Capas', 'Ncrs', 'Audits', 'MgmtReviews', 'Documents', 'TplFiles', 'ReportRuns', 'Operations'].map((n) => [n, env.rows(n).length]));
  for (const [fn, at] of [[clear, 1], [clear, 2], [clear, 9], ['writeRowsBulk_', 1], ['stateWrite_', 3], ['stateWrite_', 4], ['writeAudit_', 1]]) {
    const w = world();
    const { env, c } = w;
    const ids = env.rows('Documents').filter((d) => d.entity_type !== 'TPL').flatMap((d) => [d.drive_file_id, d.thumb_drive_file_id]).filter(Boolean);
    const real = env.g[fn];
    let n = 0, hit = false;
    env.g[fn] = (...a) => { if (!hit && env.props.getProperty('RESET_RUNNING') && ++n === at) { hit = true; throw new Error('Service Spreadsheets failed'); } return real(...a); };
    const tag = fn + '#' + at;
    const r = c[OWNER_CODE].write('system.reset', { mode: 'KEEP_CATALOG', confirm: 'XÓA TOÀN BỘ' });
    env.g[fn] = real;
    assert.equal(hit, true, tag);
    env.g.dbReset_();
    assert.equal(prop(env, 'MAINTENANCE_MODE'), 'false', tag);
    assert.equal(prop(env, 'RESET_RUNNING'), null, tag);
    if (!r.ok) {
      env.clock.offset += 60000;
      const o = makeClient(env);
      ok(o.login(OWNER_CODE, OWNER_PIN));
      ok(o.call('sync.bootstrap', {}));
      assert.equal(o.call('system.status', {}).data.checks.find((x) => x.key === 'reset').status, 'WARN', tag);
      ok(o.pin(OWNER_PIN));
      ok(o.write('system.reset', { mode: 'KEEP_CATALOG', confirm: 'XÓA TOÀN BỘ' }));
    }
    env.g.dbReset_();
    env.g.runBackgroundJobs();
    const l = left(env);
    assert.deepEqual(Object.entries(l).filter(([k, v]) => v && !['Items', 'TplFiles', 'Documents'].includes(k)), [], tag);
    assert.equal(l.Documents, env.rows('Documents').filter((d) => d.entity_type === 'TPL').length, tag);
    assert.deepEqual(ids.filter((x) => !file(env, x).trashed), [], tag + ': tệp của dữ liệu đã xóa còn nằm lại trên Drive');
  }
});

/* ---------------- Bản sao ở tài khoản Google thứ hai (SaoLuuPhu.gs) ---------------- */

const MIRROR = 'ban-sao@example.test';
/** Thư mục chia sẻ giả của một app + script ở tài khoản thứ hai; fail(tên tệp) = true → tệp đó chép lỗi */
function mirror(env, fail = () => false) {
  const blob = (name, text = name) => env.g.Utilities.newBlob(text, 'application/json', name);
  env.drive._afterCopy = (srcId, newId) => { if (fail(file(env, srcId))) { env.drive._files.delete(newId); throw new Error('Service error: Drive'); } };
  const back = env.drive.createFolder('CS_Backups'), data = env.drive.createFolder('CS_Data');
  [back, data].forEach((f) => f.addViewer(MIRROR));
  const m = loadScript(env, 'apps-script/SaoLuuPhu.gs', { user: MIRROR });
  const dest = (name) => {
    const all = [...env.drive._folders.values()].filter((f) => !f.trashed), root = all.find((f) => f.name === 'SaoLuu_Phu');
    const top = all.find((f) => f.parent === root.id && f.name === name);
    return { folders: all.filter((f) => f.parent === top.id).map((f) => f.name).sort(), files: [...env.drive._files.values()].filter((f) => f.parent === top.id && !f.trashed && f.name !== 'file_map.json').map((f) => f.name).sort() };
  };
  return { m, dest, addData: (n) => data.createFile(blob(n)),
    addBackup: (stamp) => { const f = back.createFolder(stamp); f.createFile(blob('manifest.json', JSON.stringify({ status: 'VERIFIED', app_id: 'CS' }))); f.createFile(blob('CS_NghiepVu_' + stamp)); },
    run: () => Object.fromEntries(m.run('chepNgay').sources.map((x) => [x.name, x])) };
}

test('S8 bản sao tài khoản thứ hai: một tệp không chép được (Drive từ chối) thì các tệp sau vẫn được chép, hôm sau không chép trùng, kiểm tra báo có tệp lỗi', () => {
  const { env } = admin();
  let broken = true;
  const x = mirror(env, (f) => broken && f.name === 'anh-03.jpg');
  for (let i = 1; i <= 8; i++) x.addData(`anh-0${i}.jpg`);
  const want = [1, 2, 4, 5, 6, 7, 8].map((i) => `anh-0${i}.jpg`);
  let r = x.run().CS_Data;
  assert.deepEqual(x.dest('CS_Data').files, want);
  assert.equal(r.copied, 7);
  assert.equal(r.failed, 1);
  r = x.run().CS_Data;
  assert.equal(r.copied, 0);
  assert.deepEqual(x.dest('CS_Data').files, want, 'không chép trùng');
  assert.match(x.m.logs.join('\n'), /LỖI +CS_Data.*1 tệp/);
  x.m.logs.length = 0;
  x.m.run('kiemTra');
  assert.match(x.m.logs.join('\n'), /CẢNH BÁO CS_Data/);
  broken = false;
  assert.equal(x.run().CS_Data.copied, 1);
  assert.equal(x.dest('CS_Data').files.length, 8);
});

test('S9 bản sao tài khoản thứ hai: app giữ nhiều hơn 12 bản thì chỉ chép 12 bản mới nhất, mới trước; không chép rồi xóa lại bản cũ mỗi ngày', () => {
  const { env } = admin();
  const x = mirror(env);
  const stamps = Array.from({ length: 20 }, (_, i) => `2026-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-${i % 2 ? '20' : '06'}_0100`);
  stamps.forEach((s) => x.addBackup(s));
  let r = x.run().CS_Backups;
  assert.equal(r.copied, 12);
  assert.equal(r.pruned, 0);
  assert.equal(r.latest, stamps[19]);
  assert.deepEqual(x.dest('CS_Backups').folders, stamps.slice(8));
  r = x.run().CS_Backups;
  assert.equal(r.copied, 0);
  assert.equal(r.pruned, 0);
  x.addBackup('2026-11-06_0100');
  r = x.run().CS_Backups;
  assert.equal(r.copied, 1);
  assert.equal(r.pruned, 1);
  assert.deepEqual(x.dest('CS_Backups').folders, [...stamps.slice(9), '2026-11-06_0100']);
});

test('S10 bản sao tài khoản thứ hai: một bản sao lưu cũ chép lỗi không chặn các bản mới hơn', () => {
  const { env } = admin();
  const x = mirror(env, (f) => f.name === 'CS_NghiepVu_2026-11-01_0100');
  ['2026-11-01_0100', '2026-11-08_0100', '2026-11-15_0100'].forEach((s) => x.addBackup(s));
  const r = x.run().CS_Backups;
  assert.deepEqual(x.dest('CS_Backups').folders.filter((n) => !/_dang_chep$/.test(n)), ['2026-11-08_0100', '2026-11-15_0100']);
  assert.equal(r.failed, 1);
  assert.equal(r.latest, '2026-11-15_0100');
});

/* ---------------- Tốc độ khi nhiều dữ liệu, dọn nhật ký kỹ thuật ---------------- */

const BIG = { Items: 60, Records: 4000, Evidence: 1200, Documents: 4000, AuditLogs: 9000, Operations: 6000, Sessions: 400, AuthAttempts: 900 };

test('P1 nhật ký thao tác, nhật ký của tôi: đọc từ cuối bảng lên, không đọc cả bảng; kết quả y như đọc hết', () => {
  const w = bigWorld(1, BIG), { env, c } = w, own = c[OWNER_CODE];
  env.g.dbReset_();
  const all = env.rows('AuditLogs');
  const newest = (list) => list.slice().sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)));
  let x = sheetCost(env, () => own.call('audit.view', { limit: 200 }));
  assert.equal(ok(x.r).data.items.length, 200);
  assert.ok(x.cells < 60000, `xem 200 dòng mới nhất đọc ${x.cells} ô`);
  const at = newest(all)[199].occurred_at;
  assert.ok(x.r.data.items.every((i) => i.occurred_at >= at), 'đúng 200 dòng mới nhất');
  // Lọc theo ngày, thao tác, người: đủ dòng như lọc trên cả bảng
  const from = all[all.length - 1500].occurred_at.slice(0, 10), to = all[all.length - 300].occurred_at.slice(0, 10);
  const want = all.filter((a) => a.action.startsWith('capa.') && a.occurred_at.slice(0, 10) >= from && a.occurred_at.slice(0, 10) <= to).length;
  x = sheetCost(env, () => own.call('audit.view', { limit: 500, action: 'capa.', from, to }));
  assert.ok(want > 5 && want < 500);
  assert.equal(ok(x.r).data.items.length, want);
  assert.ok(x.cells < 90000, `lọc theo ngày đọc ${x.cells} ô`);
  // Nhật ký của tôi
  const uid = w.uid(OWNER_CODE);
  const mine = newest(env.rows('AuditLogs').filter((a) => a.user_id === uid));
  assert.ok(mine.length > 400, 'người này có ' + mine.length + ' dòng');
  x = sheetCost(env, () => own.call('audit.own', {}));
  assert.deepEqual(ok(x.r).data.items.map((i) => i.occurred_at), mine.slice(0, 200).map((i) => i.occurred_at));
  assert.equal(x.r.data.operations.length, 100);
  assert.ok(x.cells < 45000, `nhật ký của tôi đọc ${x.cells} ô`);
});

test('P2 bảng hồ sơ lớn: sau một hồ sơ mới, mỗi máy đồng bộ không phải đọc lại cả bảng; người bộ phận vẫn nhận đủ khi biểu đổi quyền xem', () => {
  const w = bigWorld(1, BIG), { env, c, id } = w;
  const cur = (cl) => ok(cl.call('sync.changes', { cursor: 1e9 })).data && Number(env.g.readState_().map.sync_revision);
  let from = cur(c.SX3);
  const it = w.item('BM-SX-02-01');
  const rid = uuid();
  ok(c.SX2.write('record.submit', { record_id: rid, item_id: it.item_id, period_from: '2026-11-08', period_to: '2026-11-08', pages: 0, note: 'giấy' }));
  for (const who of [OWNER_CODE, 'SX3', 'KD1']) {
    const x = sheetCost(env, () => c[who].call('sync.changes', { cursor: from }));
    const got = ok(x.r).data.changes.filter((h) => h.entity_type === 'RECORD');
    assert.deepEqual(got.map((h) => [h.entity_id, h.op]), [[rid, who === 'KD1' ? 'TOMBSTONE' : 'UPSERT']], who);
    assert.ok(x.cells < 25000, `${who}: đọc ${x.cells} ô`);
  }
  // Biểu chuyển sang bộ phận khác: người bộ phận cũ nhận lệnh bỏ mọi hồ sơ của biểu, người bộ phận mới nhận đủ
  from = Number(env.g.readState_().map.sync_revision);
  const all = env.rows('Records').filter((r) => r.item_id === it.item_id && !r.archived_at).map((r) => r.record_id).sort();
  const big = env.rows('Items').filter((i) => i.dept_code === 'SX' && i.item_id !== it.item_id).find((i) => env.rows('Records').filter((r) => r.item_id === i.item_id).length > 20);
  const ofBig = env.rows('Records').filter((r) => r.item_id === big.item_id && !r.archived_at).map((r) => r.record_id).sort();
  assert.ok(all.length && ofBig.length > 20);
  env.g.withWriteLock_(() => env.g.systemWrite_([{ sheet: 'Items', mode: 'update', partial: true, row: { item_id: big.item_id, dept_code: 'KD' } }], { action: 'admin.test', entity_type: 'ITEM' }));
  env.g.dbReset_();
  const ops = (who) => {
    const out = [];
    let cu = from, more = true;
    while (more) { const r = ok(c[who].call('sync.changes', { cursor: cu })).data; out.push(...r.changes); cu = r.next_cursor; more = r.has_more; }
    return out.filter((h) => h.entity_type === 'RECORD');
  };
  const sx = ops('SX3');
  assert.deepEqual(sx.map((h) => h.entity_id).sort(), ofBig);
  assert.ok(sx.every((h) => h.op === 'TOMBSTONE'));
  void id;
});

test('P3 trạng thái hệ thống, màn Xóa sạch: chỉ đọc cột cần, số liệu đúng', () => {
  const w = bigWorld(1, BIG), { env, c } = w, own = c[OWNER_CODE];
  env.cache._map.clear();
  let x = sheetCost(env, () => own.call('system.status', {}));
  const rec = ok(x.r).data.checks.find((k) => k.key === 'records').value;
  const live = env.rows('Records').filter((r) => !r.archived_at);
  const lack = live.filter((r) => r.status === 'SUBMITTED' && (r.files_json || []).length < Number(r.pages || 0)).length;
  assert.match(rec, new RegExp(`^Đã nộp ${live.filter((r) => r.status === 'SUBMITTED').length} · Bị trả lại ${live.filter((r) => r.status === 'RETURNED').length} · .*Chưa đủ tệp ${lack}$`));
  assert.ok((x.by.Records || 0) < 80000, 'Records ' + x.by.Records);
  x = sheetCost(env, () => own.call('system.reset.info', {}));
  const p = ok(x.r).data.plans;
  assert.equal(p.KEEP_CATALOG.counts.Records, live.length);
  const docs = env.rows('Documents');
  assert.equal(p.ALL.counts.Documents, docs.length);
  assert.equal(p.KEEP_CATALOG.counts.Documents, docs.filter((d) => d.entity_type !== 'TPL').length);
  assert.ok(x.cells < 90000, 'đọc ' + x.cells + ' ô');
});

test('P4 nhật ký kỹ thuật được dọn như cài đặt "Số ngày giữ nhật ký đăng nhập" đã hứa: đăng nhập, phiên, thao tác đã xong quá hạn; nhật ký thao tác, thao tác dở, phiên đang dùng không đụng; bảng kín tới dòng cuối vẫn dọn được', () => {
  const w = bigWorld(1, BIG), { env, c } = w;
  const day = 86400000, nowMs = env.clock.Date.now();
  const older = (v, d) => v && Date.parse(v) < nowMs - d * day;
  env.g.withWriteLock_(() => { const o = env.rows('Operations')[0]; delete o.__row; env.g.insertRows_('Operations', [{ ...o, operation_id: uuid(), state: 'FAILED' }]); });
  const logs = env.rows('AuditLogs').map((a) => a.audit_id);
  assert.ok(env.rows('AuthAttempts').some((a) => older(a.occurred_at, 90)));
  ['AuthAttempts', 'Sessions', 'Operations'].forEach((n) => { env.g.dbReset_(); const s = env.g.sh_(n); s._maxRows = s.getLastRow(); });
  env.g.dbReset_();
  env.g.runBackgroundJobs();
  env.g.dbReset_();
  assert.equal(env.rows('AuthAttempts').filter((a) => older(a.occurred_at, 90)).length, 0);
  assert.ok(env.rows('AuthAttempts').length > 0, 'còn 90 ngày gần nhất');
  assert.equal(env.rows('Sessions').filter((s) => older(s.revoked_at, 30) || older(s.expires_at, 30)).length, 0);
  assert.equal(env.rows('Operations').filter((o) => o.state === 'COMMITTED' && older(o.received_at, 90)).length, 0);
  assert.equal(env.rows('Operations').filter((o) => o.state === 'FAILED').length, 1);
  const now = new Set(env.rows('AuditLogs').map((a) => a.audit_id));
  assert.ok(logs.every((x) => now.has(x)), 'nhật ký thao tác là hồ sơ, không dọn');
  for (const who of [OWNER_CODE, 'SX2', 'KD1']) ok(c[who].call('sync.changes', { cursor: 0, limit: 1 }));
  const it = w.item('BM-SX-02-01');
  ok(c.SX2.write('record.submit', { record_id: uuid(), item_id: it.item_id, period_from: '2026-11-08', period_to: '2026-11-08', pages: 0, note: 'giấy' }));
  // Một lần mỗi ngày
  const real = env.g.deleteWhere_; let n = 0;
  env.g.deleteWhere_ = (...a) => { n++; return real(...a); };
  env.clock.offset += 3 * 3600000; env.g.runBackgroundJobs();
  assert.equal(n, 0);
  env.g.deleteWhere_ = real;
});
