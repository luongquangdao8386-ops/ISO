// Rà soát ISO – phiên 1 (d4.9): lưu dữ liệu và đồng bộ — mỗi lỗi một nhóm test dựng lại.
// S1 thao tác đứt giữa chừng · S2 tệp mất khi gửi lại · S3 tải ban đầu / lấy thay đổi sót bản ghi · S4 ghi của hệ thống đứt giữa chừng ·
// S5 tra bảng bằng chữ người gửi, phiên bản app tối thiểu
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, makeClient, uuid, fakeJpegB64, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-11-12T08:00:00+07:00'; // Thứ Năm
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const op = (action, payload, extra = {}) => ({ action, operation_id: uuid(), expected_version: 0, payload, ...extra });
const push = (c, o) => c.call('sync.push', { op: o });
const send = (c, o) => c.call(o.action, o.payload, { operation_id: o.operation_id, expected_version: o.expected_version });
const cursorOf = (c) => {
  let cur = 0;
  for (;;) { const d = ok(c.call('sync.changes', { cursor: cur })).data; cur = Number(d.next_cursor); if (!d.has_more) return cur; }
};
const got = (c, cursor, type, id) => ok(c.call('sync.changes', { cursor })).data.changes.find((x) => x.entity_type === type && x.entity_id === id);

/** Hàm toàn cục fn ném lỗi đúng một lần (máy chủ Google đứt giữa lượt ghi) */
function breakOnce(env, fn, when = () => true) {
  const real = env.g[fn];
  let done = false;
  env.g[fn] = (...a) => { if (!done && when(...a)) { done = true; env.g[fn] = real; throw new Error('Service Spreadsheets failed'); } return real(...a); };
}
const touches = (sheet) => (st, su) => !!su['table_rev.' + sheet];

function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const pin = () => { assert.equal(owner.pin(OWNER_PIN).ok, true); return owner; };
  const nv = userClient(env, 'CD2', 2, '583920', { depts: '' });
  const nv2 = userClient(env, 'CD3', 3, '583921', { depts: '' });
  const tk = userClient(env, 'TK2', 2, '583926', { depts: 'ISO', secretary: true });
  const row = (sheet, key, id) => { env.g.dbReset_(); return env.rows(sheet).find((x) => x[key] === id); };
  const formOf = () => env.rows('Items').find((x) => x.status === 'ISSUED' && x.where === 'MANUAL');
  const recPayload = (id, extra = {}) => ({ record_id: id, item_id: formOf().item_id, period_from: '2026-11-10', period_to: '2026-11-10', pages: 1, ...extra });
  const capaPayload = (id, extra = {}) => ({ capa_id: id, source: 'EQUIPMENT', dept_code: 'CĐ', found_date: '2026-11-12', due_date: '2026-12-12', problem_vi: 'Máy nén khí số 2 dừng', ...extra });
  return { env, owner, pin, nv, nv2, tk, row, formOf, recPayload, capaPayload };
}

/** Đợt đánh giá nháp (chương trình 2026) để thêm checklist dài */
function withAudit(s) {
  const pid = uuid(), aid = uuid();
  ok(s.tk.write('iaudit.program.save', { program_id: pid, year: 2026, stds: ['ISO9001', 'BRC'] }));
  ok(s.tk.write('iaudit.save', { audit_id: aid, program_id: pid, dept_code: 'CĐ', plan_month: '2026-11', title_vi: 'Bảo trì', clauses: ['ISO9001|7.1.3'] }));
  return { pid, aid };
}
const linesOf = (n, len) => Array.from({ length: n }, (_, i) => ({ check_id: uuid(), clause_id: '', question_vi: ('Câu hỏi ' + i + ' ').padEnd(len, 'x'), question_zh: ('问题' + i).padEnd(len, '检') }));

/* ---------------- S1: thao tác đứt giữa chừng ---------------- */

test('S1a checklist dài (kết quả vượt 50 000 ký tự một ô): lưu được, không báo lỗi máy chủ sau khi đã ghi', () => {
  const s = setup(), { aid } = withAudit(s);
  const o = op('iaudit.check.add', { audit_id: aid, lines: linesOf(60, 400) });
  const r = send(s.tk, o);
  assert.equal(r.code, 'OK', JSON.stringify(r).slice(0, 300));
  assert.equal(r.data.records.length, 60);
  assert.equal(send(s.tk, o).code, 'DUPLICATE_OPERATION');
  assert.equal(s.env.rows('AuditChecks').length, 60);
});

test('S1b checklist dài đứt ở từng bước: gửi lại cùng mã thao tác luôn xong, không trùng dòng, máy khác nhận đủ (không kẹt mãi)', () => {
  for (const len of [150, 700]) for (const where of ['applyWrites_', 'stateWrite_', 'writeAudit_']) {
    const s = setup(), { aid } = withAudit(s);
    const o = op('iaudit.check.add', { audit_id: aid, lines: linesOf(60, len) });
    breakOnce(s.env, where, where === 'stateWrite_' ? touches('AuditChecks') : undefined);
    assert.equal(send(s.tk, o).code, 'INTERNAL_ERROR', where);
    const cur = cursorOf(s.owner);
    const r = ok(send(s.tk, o));
    assert.equal(r.state, 'COMMITTED', where);
    assert.equal(s.env.rows('AuditChecks').length, 60, where + ' ' + len);
    const ops = s.env.rows('Operations').filter((x) => x.operation_id === o.operation_id);
    assert.equal(ops.length, 1);
    assert.equal(ops[0].state, 'COMMITTED');
    assert.ok(got(s.owner, cur, 'AUD_CHK', o.payload.lines[59].check_id), where + ': máy khác không nhận được câu hỏi');
    assert.equal(send(s.tk, o).code, 'DUPLICATE_OPERATION');
  }
});

test('S1c nộp hồ sơ đứt sau khi ghi dòng, máy khác đã đồng bộ qua mốc: gửi lại xong máy khác vẫn nhận được hồ sơ', () => {
  const s = setup();
  const rid = uuid();
  const o = op('record.submit', s.recPayload(rid));
  breakOnce(s.env, 'stateWrite_', touches('Records'));
  assert.equal(push(s.nv, o).code, 'INTERNAL_ERROR');
  ok(s.nv2.write('capa.save', s.capaPayload(uuid()))); // thao tác khác đẩy mốc chung lên
  const cur = cursorOf(s.nv2);
  ok(push(s.nv, o));
  const ch = got(s.nv2, cur, 'RECORD', rid);
  assert.ok(ch && ch.op === 'UPSERT', 'máy khác không nhận được hồ sơ');
  assert.equal(s.env.rows('Records').filter((r) => r.record_id === rid).length, 1);
});

test('S1d sửa phiếu đứt trước khi ghi, người khác đã sửa: gửi lại báo xung đột, không báo "đã lưu" mà mất bản sửa', () => {
  const s = setup();
  const id = uuid();
  ok(s.nv.write('capa.save', s.capaPayload(id)));
  const o = op('capa.save', { capa_id: id, due_date: '2026-12-20' }, { expected_version: 1 });
  breakOnce(s.env, 'applyWrites_');
  assert.equal(send(s.nv, o).code, 'INTERNAL_ERROR');
  ok(s.nv2.write('capa.save', { capa_id: id, due_date: '2026-12-25', ref_text: 'SC-1' }, { expected_version: 1 }));
  const r = send(s.nv, o);
  assert.equal(r.code, 'VERSION_CONFLICT', JSON.stringify(r).slice(0, 300));
  assert.equal(s.row('Capas', 'capa_id', id).due_date, '2026-12-25');
});

test('S1e hai người nộp cùng lúc: thao tác đứt trước khi ghi được cấp mã lại, không trùng mã hồ sơ', () => {
  const s = setup();
  const a = uuid(), b = uuid();
  const o = op('record.submit', s.recPayload(a));
  breakOnce(s.env, 'applyWrites_');
  assert.equal(push(s.nv, o).code, 'INTERNAL_ERROR');
  ok(s.nv2.write('record.submit', s.recPayload(b, { period_from: '2026-11-11', period_to: '2026-11-11' })));
  ok(push(s.nv, o));
  const codes = s.env.rows('Records').filter((r) => r.record_id === a || r.record_id === b).map((r) => r.code);
  assert.equal(codes.length, 2);
  assert.notEqual(codes[0], codes[1], 'hai hồ sơ trùng mã ' + codes.join(' '));
});

test('S1f lần trước ghi được một nửa (dòng sửa rồi, dòng thêm chưa): gửi lại ghi nốt', () => {
  const s = setup();
  const rid = uuid(), did = uuid();
  ok(push(s.nv, op('record.submit', s.recPayload(rid))));
  const o = op('doc.upload', { document_id: did, entity_type: 'RECORD', entity_id: rid, kind: 'PHOTO', mime_type: 'image/jpeg', content_b64: fakeJpegB64(), page_no: 1 });
  const real = s.env.g.insertRows_;
  s.env.g.insertRows_ = (name, rows) => { if (name === 'Documents') { s.env.g.insertRows_ = real; throw new Error('Service Spreadsheets failed'); } return real(name, rows); };
  assert.equal(push(s.nv, o).code, 'INTERNAL_ERROR');
  ok(push(s.nv, o));
  assert.equal(s.env.rows('Documents').filter((d) => d.document_id === did).length, 1);
  assert.equal(s.row('Records', 'record_id', rid).files_json.length, 1);
  assert.equal(s.env.drive._files.get(s.row('Documents', 'document_id', did).drive_file_id).trashed, false, 'ảnh nằm trong thùng rác');
});

test('S1g hỏi trạng thái thao tác đang dở: không trả ruột ý định đã lưu', () => {
  const s = setup(), { aid } = withAudit(s);
  const o = op('iaudit.check.add', { audit_id: aid, lines: linesOf(60, 200) });
  breakOnce(s.env, 'stateWrite_', touches('AuditChecks'));
  assert.equal(send(s.tk, o).code, 'INTERNAL_ERROR');
  const r = ok(s.tk.call('sync.getOperationStatus', { operation_id: o.operation_id })).data;
  assert.equal(r.state, 'PREPARED');
  assert.equal(r.result, null);
  assert.equal(r.record_version, null);
});

test('S1h điện thoại không gửi lại: trigger ghi nốt thao tác dở quá 1 giờ, máy khác nhận được; thao tác chưa ghi gì thì bỏ', () => {
  const s = setup();
  const r1 = uuid(), r2 = uuid();
  breakOnce(s.env, 'stateWrite_', touches('Records'));
  assert.equal(push(s.nv, op('record.submit', s.recPayload(r1))).code, 'INTERNAL_ERROR');
  breakOnce(s.env, 'applyWrites_');
  assert.equal(push(s.nv, op('record.submit', s.recPayload(r2))).code, 'INTERNAL_ERROR');
  const cur = cursorOf(s.nv2);
  s.env.g.runBackgroundJobs();
  assert.equal(s.env.rows('Operations').filter((o) => o.state === 'PREPARED').length, 2, 'chưa quá 1 giờ: để điện thoại tự gửi lại');
  s.env.clock.advance(2 * 3600000);
  s.env.g.cache_()._map.clear();
  s.env.g.runBackgroundJobs();
  assert.equal(s.env.rows('Operations').filter((o) => o.state === 'PREPARED').length, 0);
  assert.ok(got(s.nv2, cur, 'RECORD', r1), 'máy khác không nhận được hồ sơ');
  assert.equal(s.env.rows('Records').filter((r) => r.record_id === r2).length, 0);
});

test('S1i tài khoản mới đứt giữa chừng (không lưu mã PIN băm vào Operations): gửi lại không kẹt RECOVERY_REQUIRED', () => {
  for (const where of ['applyWrites_', 'stateWrite_', 'writeAudit_']) {
    const s = setup();
    const o = op('user.create', { user_id: uuid(), employee_code: 'NV-900', display_name: 'Người mới', role_level: 2, dept_codes: ['CĐ'], temp_pin: '739152' });
    s.pin();
    breakOnce(s.env, where, where === 'stateWrite_' ? touches('Users') : undefined);
    assert.equal(send(s.owner, o).code, 'INTERNAL_ERROR', where);
    s.pin();
    const r = send(s.owner, o);
    assert.notEqual(r.code, 'RECOVERY_REQUIRED', where);
    assert.equal(r.ok, true, where + ' ' + JSON.stringify(r).slice(0, 300));
    assert.equal(s.env.rows('Users').filter((u) => u.employee_code === 'NV-900').length, 1);
    const op1 = s.env.rows('Operations').find((x) => x.operation_id === o.operation_id);
    assert.ok(!/pin_hash|salt/.test(JSON.stringify(op1)), 'mã PIN băm nằm trong Operations');
  }
});

test('S1j đã lưu nhưng mất phản hồi: gửi lại báo đã lưu, không báo "trạng thái không hợp lệ" do chính lần ghi đó', () => {
  const s = setup();
  const twice = (c, o, what) => { ok(send(c, o)); const r = send(c, o); assert.equal(r.code, 'DUPLICATE_OPERATION', what + ' ' + JSON.stringify(r).slice(0, 300)); };
  const pid = uuid();
  twice(s.tk, op('iaudit.program.save', { program_id: pid, year: 2026, stds: ['ISO9001'] }), 'lập chương trình');
  const cid = uuid(), act = uuid();
  ok(s.nv.write('capa.save', s.capaPayload(cid, { cause_vi: 'Két bẩn' })));
  ok(s.nv.write('capa.action.save', { action_id: act, capa_id: cid, content_vi: 'Vệ sinh két', due_date: '2026-11-20' }));
  twice(s.nv, op('capa.action.done', { action_id: act, done_date: '2026-11-12', result_vi: 'Xong' }, { expected_version: 1 }), 'báo xong hành động');
  twice(s.nv, op('capa.complete', { capa_id: cid }, { expected_version: s.row('Capas', 'capa_id', cid).record_version }), 'gửi kiểm tra hiệu lực');
  // Có hỏi PIN + kiểm trạng thái trước PIN
  s.pin();
  twice(s.owner, op('capa.verify', { capa_id: cid, result: 'EFFECTIVE', verify_date: '2026-11-12', note_vi: 'Đạt' }, { expected_version: s.row('Capas', 'capa_id', cid).record_version }), 'kiểm tra hiệu lực');
  assert.equal(s.row('Capas', 'capa_id', cid).state, 'CLOSED');
  // Thao tác khác hẳn vẫn bị chặn như cũ
  assert.equal(send(s.owner, op('capa.verify', { capa_id: cid, result: 'EFFECTIVE', verify_date: '2026-11-12', note_vi: 'Đạt' }, { expected_version: 9 })).code, 'VALIDATION_ERROR');
});

test('S1k duyệt / kiểm tra (PIN) đứt sau khi ghi dòng: gửi lại ghi nốt, máy khác nhận được — không báo "trạng thái không hợp lệ"', () => {
  const s = setup();
  const cid = uuid(), act = uuid();
  ok(s.nv.write('capa.save', s.capaPayload(cid, { cause_vi: 'Két bẩn' })));
  ok(s.nv.write('capa.action.save', { action_id: act, capa_id: cid, content_vi: 'Vệ sinh két', due_date: '2026-11-20' }));
  ok(s.nv.write('capa.action.done', { action_id: act, done_date: '2026-11-12', result_vi: 'Xong' }, { expected_version: 1 }));
  ok(s.nv.write('capa.complete', { capa_id: cid }, { expected_version: s.row('Capas', 'capa_id', cid).record_version }));
  s.pin();
  const o = op('capa.verify', { capa_id: cid, result: 'EFFECTIVE', verify_date: '2026-11-12', note_vi: 'Đạt' }, { expected_version: s.row('Capas', 'capa_id', cid).record_version });
  breakOnce(s.env, 'stateWrite_', touches('Capas'));
  assert.equal(send(s.owner, o).code, 'INTERNAL_ERROR');
  const cur = cursorOf(s.nv2);
  s.pin();
  const r = send(s.owner, o);
  assert.equal(r.code, 'DUPLICATE_OPERATION', JSON.stringify(r).slice(0, 300));
  assert.ok(got(s.nv2, cur, 'CAPA', cid), 'máy khác vẫn thấy phiếu chờ kiểm tra');
});

/* ---------------- S2: tệp trên Drive ---------------- */

test('S2 ảnh hồ sơ: đứt giữa lúc lưu rồi gửi lại — ảnh còn nguyên trên Drive, đúng một ảnh', () => {
  for (const where of ['applyWrites_', 'stateWrite_', 'writeAudit_']) {
    const s = setup();
    const rid = uuid(), did = uuid();
    ok(push(s.nv, op('record.submit', s.recPayload(rid))));
    const o = op('doc.upload', { document_id: did, entity_type: 'RECORD', entity_id: rid, kind: 'PHOTO', mime_type: 'image/jpeg', content_b64: fakeJpegB64(), page_no: 1 });
    breakOnce(s.env, where, where === 'stateWrite_' ? touches('Documents') : undefined);
    assert.equal(push(s.nv, o).code, 'INTERNAL_ERROR');
    ok(push(s.nv, o));
    const docs = s.env.rows('Documents').filter((d) => d.entity_id === rid);
    assert.equal(docs.length, 1);
    assert.equal(s.env.drive._files.get(docs[0].drive_file_id).trashed, false, where + ': ảnh nằm trong thùng rác');
    assert.equal([...s.env.drive._files.values()].filter((f) => f.name.includes(did.slice(0, 8)) && !f.trashed).length, 1, where + ': còn tệp thừa');
    assert.equal(s.row('Records', 'record_id', rid).files_json.length, 1);
  }
});

test('S2b ảnh đã lưu, mất phản hồi, hồ sơ bị trả lại hoặc phiếu đóng trước khi điện thoại gửi lại: báo đã lưu', () => {
  const s = setup();
  const cid = uuid();
  ok(s.nv.write('capa.save', s.capaPayload(cid)));
  const o = op('doc.upload', { document_id: uuid(), entity_type: 'CAPA', entity_id: cid, kind: 'PHOTO', mime_type: 'image/jpeg', content_b64: fakeJpegB64() });
  ok(push(s.nv, o));
  s.pin();
  ok(s.owner.write('capa.cancel', { capa_id: cid, reason: 'lập nhầm' }, { expected_version: s.row('Capas', 'capa_id', cid).record_version }));
  assert.equal(push(s.nv, o).code, 'DUPLICATE_OPERATION');
  assert.equal(s.env.rows('Documents').filter((d) => d.entity_id === cid).length, 1);
  assert.equal(push(s.nv, op('doc.upload', { ...o.payload, document_id: uuid() })).code, 'VALIDATION_ERROR');
});

test('S2c báo cáo, tệp mẫu đứt sau khi ghi dòng: tệp còn nguyên, gửi lại xong mở được', () => {
  const s = setup();
  const id = uuid();
  const o = op('report.save', { report_run_id: id, kind: 'CATALOG', filters: {}, format: 'XLSX' });
  breakOnce(s.env, 'stateWrite_', touches('ReportRuns'));
  assert.equal(send(s.owner, o).code, 'INTERNAL_ERROR');
  const r = ok(send(s.owner, o));
  assert.equal(r.data.run.code, 'BC-2611-001');
  const tid = uuid(), did = uuid();
  const t = op('tpl.upload', { tpl_id: tid, document_id: did, mime_type: 'application/pdf', file_name: 'BM-CD-04.pdf', content_b64: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(500, 32)]).toString('base64') });
  breakOnce(s.env, 'stateWrite_', touches('TplFiles'));
  assert.equal(send(s.tk, t).code, 'INTERNAL_ERROR');
  ok(send(s.tk, t));
  ok(s.tk.call('doc.get', { document_id: did }));
});

test('S2d thay logo / ảnh nền đứt giữa hai lượt ghi cài đặt: logo đang dùng không mất', () => {
  const s = setup();
  const png = (x) => { const b = Buffer.alloc(1200, x); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); return b.toString('base64'); };
  s.pin();
  ok(s.owner.write('report.logo.set', { mime_type: 'image/png', content_b64: png(1) }));
  const old = s.owner.call('report.logo.get', {}).data.content_b64;
  s.pin();
  breakOnce(s.env, 'writeSetting_', (k) => k === 'report_logo_rev');
  assert.equal(s.owner.write('report.logo.set', { mime_type: 'image/png', content_b64: png(2) }).code, 'INTERNAL_ERROR');
  const now = ok(s.owner.call('report.logo.get', {})).data;
  assert.ok(now.content_b64 === old || now.content_b64 === png(2), 'logo mất sau lần thay hỏng');
});

/* ---------------- S3: đồng bộ ---------------- */

test('S3a máy chủ đọc bảng lâu hơn hạn mỗi trang: tải ban đầu vẫn tiến, không trả mãi trang rỗng', () => {
  const s = setup();
  const n0 = s.env.rows('Items').length;
  const real = s.env.g.tableCache_;
  s.env.g.tableCache_ = (...a) => { const c = real(...a), rows = c.rows; return { ...c, big: c.big, rows: (n) => { const x = rows(n); if (n === 'Items') s.env.clock.advance(20000); return x; } }; };
  let tok = null, cur = null, n = 0;
  for (let i = 0; i < 30; i++) {
    const d = ok(s.owner.call('sync.bootstrap', tok ? { page_token: tok, sync_cursor: cur } : {})).data;
    cur = d.sync_cursor; n += (d.records.ITEM || []).length; tok = d.next_page_token;
    if (!tok) break;
  }
  assert.equal(tok, null, 'trang rỗng lặp mãi');
  assert.equal(n, n0);
});

test('S3b lấy thay đổi đúng lúc thao tác khác đang ghi mốc: mốc chung nâng sau cùng, không sót dòng', () => {
  const s = setup();
  const g = s.env.g, seen = [];
  const headOf = () => { const st = g.readState_(); return { head: Number(st.map.sync_revision || 0), rec: Number(st.map['table_rev.Records'] || 0) }; };
  const realC = g.writeCells_, realI = g.insertRows_;
  g.writeCells_ = (name, ...a) => { const x = realC(name, ...a); if (name === 'SystemState') seen.push(headOf()); return x; };
  g.insertRows_ = (name, ...a) => { const x = realI(name, ...a); if (name === 'SystemState') seen.push(headOf()); return x; };
  ok(s.nv.write('record.submit', s.recPayload(uuid())));
  g.writeCells_ = realC; g.insertRows_ = realI;
  assert.ok(seen.length > 1);
  const end = seen[seen.length - 1].head;
  assert.deepEqual(seen.filter((x) => x.head === end && x.rec !== end), [], 'mốc chung đã nâng mà mốc bảng Hồ sơ chưa: máy hỏi đúng lúc này bỏ sót hồ sơ');
});

test('S3c dòng mang mốc lớn hơn mốc chung (đang ghi dở): chưa gửi, không để con trỏ lùi', () => {
  const s = setup();
  ok(s.nv.write('record.submit', s.recPayload(uuid())));
  const cur = cursorOf(s.nv2);
  breakOnce(s.env, 'stateWrite_', touches('Records'));
  assert.equal(s.nv.write('record.submit', s.recPayload(uuid(), { period_from: '2026-11-11', period_to: '2026-11-11' })).code, 'INTERNAL_ERROR');
  s.env.g.cache_()._map.clear(); // không lấy bảng từ đệm
  const d = ok(s.nv2.call('sync.changes', { cursor: cur - 1 })).data;
  assert.ok(d.changes.every((x) => Number(x.sync_revision) <= Number(d.next_cursor)), 'gửi dòng của lượt ghi chưa xong');
});

test('S3d tải ban đầu nhiều trang, giữa hai trang có dòng bị xóa: không sót dòng', () => {
  const s = setup();
  s.env.g.withWriteLock_(() => s.env.g.writeSetting_('sync_page_size', 100, 'TEST'));
  s.env.g.dbReset_();
  // 260 điều khoản → nhiều trang
  s.env.g.withWriteLock_(() => s.env.g.insertRows_('Clauses', Array.from({ length: 260 }, (_, i) => s.env.g.cNewSystem_({ clause_id: 'BRC|T' + i, std: 'BRC', key: 'T' + i, name_vi: 'T' + i, name_zh: 'T' + i, active: true, sort_order: 1000 + i }))));
  s.env.g.dbReset_(); s.env.g.cache_()._map.clear();
  const seen = new Set();
  let tok = null, cur = null, cut = false;
  for (let i = 0; i < 40; i++) {
    const d = ok(s.owner.call('sync.bootstrap', tok ? { page_token: tok, sync_cursor: cur } : {})).data;
    cur = d.sync_cursor; for (const c of d.records.CLAUSE || []) seen.add(c.clause_id);
    tok = d.next_page_token;
    if (!tok) break;
    if (!cut && seen.has('BRC|T20')) {
      cut = true;
      // 5 dòng đầu bảng bị xóa hẳn (dọn dữ liệu) giữa hai trang
      s.env.g.dbReset_();
      s.env.g.sh_('Clauses').deleteRows(2, 5);
      s.env.g.dbReset_(); s.env.g.cache_()._map.clear();
    }
  }
  assert.ok(cut);
  for (let i = 0; i < 260; i++) assert.ok(seen.has('BRC|T' + i), 'sót điều khoản T' + i);
});

/* ---------------- S4: ghi của hệ thống ---------------- */

test('S4 ghi của hệ thống (dịch bù, lấy hồ sơ M&E…) đứt sau khi ghi dòng: dòng vẫn tới máy khác', () => {
  const s = setup();
  const it = s.formOf();
  const cur = cursorOf(s.nv2);
  const w = () => { const r = { ...s.row('Items', 'item_id', it.item_id) }; delete r.__row; r.note = 'hệ thống sửa'; r.record_version++; return [{ sheet: 'Items', mode: 'update', row: r }]; };
  breakOnce(s.env, 'stateWrite_', touches('Items'));
  assert.throws(() => s.env.g.systemWrite_(w()));
  assert.equal(s.row('Items', 'item_id', it.item_id).note, 'hệ thống sửa');
  ok(s.nv.write('capa.save', s.capaPayload(uuid())));
  assert.ok(got(s.nv2, cur, 'ITEM', it.item_id), 'dòng đã ghi mà không máy nào nhận');
});

/* ---------------- S5: tra bảng, phiên bản tối thiểu ---------------- */

test('S5 mã thao tác trùng tên thuộc tính sẵn có của JavaScript ("constructor"…): FORBIDDEN, không lỗi máy chủ', () => {
  const s = setup();
  for (const a of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    assert.equal(s.owner.call(a, {}).code, 'FORBIDDEN', a);
    assert.equal(push(s.owner, op(a, {})).code, 'FORBIDDEN', 'push ' + a);
  }
});

test('S5b phiên bản app tối thiểu so cả phần -dX.Y', () => {
  const s = setup();
  s.env.g.withWriteLock_(() => s.env.g.writeSetting_('min_client_version', '1.0.0-d4.5', 'TEST'));
  s.env.g.dbReset_();
  const c = makeClient(s.env);
  const at = (v) => { s.env.g.dbReset_(); return s.env.post({ ...c.req('sync.changes', { cursor: 0 }), app_version: v }).code; };
  assert.equal(at('1.0.0-d4.4'), 'CLIENT_UPDATE_REQUIRED');
  assert.equal(at('1.0.0-d3.9'), 'CLIENT_UPDATE_REQUIRED');
  assert.notEqual(at('1.0.0-d4.5'), 'CLIENT_UPDATE_REQUIRED');
  assert.notEqual(at('1.0.0-d4.10'), 'CLIENT_UPDATE_REQUIRED');
});

/* ---------------- S6: đổi quyền xem kéo theo bản ghi con ---------------- */

/** Máy giả: tải đầu rồi áp sync.changes như app */
function device(c) {
  const m = new Map(); let cur = null, tok = null;
  const boot = () => {
    m.clear(); cur = null; tok = null;
    do {
      const d = ok(c.call('sync.bootstrap', tok ? { page_token: tok, sync_cursor: cur } : {})).data;
      cur = d.sync_cursor; tok = d.next_page_token;
      for (const [t, l] of Object.entries(d.records)) l.forEach((x) => m.set(t + ':' + x[KEY[t]], x));
    } while (tok);
  };
  const pull = () => {
    for (;;) {
      const d = ok(c.call('sync.changes', { cursor: cur })).data;
      d.changes.forEach((x) => (x.op === 'UPSERT' ? m.set(x.entity_type + ':' + x.entity_id, x.data) : m.delete(x.entity_type + ':' + x.entity_id)));
      cur = d.next_cursor; if (!d.has_more) return;
    }
  };
  boot();
  return { has: (t, id) => { pull(); return m.has(t + ':' + id); }, keys: () => { pull(); return [...m.keys()].sort(); }, boot };
}
const KEY = { DEPT: 'dept_code', GROUP: 'group_key', ITEM: 'item_id', CLAUSE: 'clause_id', VERSION: 'version_id', RECORD: 'record_id', EVIDENCE: 'evidence_id', DOCREQ: 'request_id', DIST: 'dist_id',
  TPL: 'tpl_id', CAPA: 'capa_id', CAPA_ACT: 'action_id', NCR: 'ncr_id', AUD_PROG: 'program_id', AUDIT: 'audit_id', AUD_CHK: 'check_id', AUD_FND: 'finding_id', MREVIEW: 'review_id' };

test('S6a biểu chuyển bộ phận: máy của bộ phận mới nhận cả hồ sơ cũ, máy bộ phận cũ bỏ hẳn hồ sơ', () => {
  const s = setup();
  const it = s.env.rows('Items').find((x) => x.status === 'ISSUED' && x.where === 'MANUAL' && x.kind === 'FORM' && x.dept_code !== 'ISO');
  const other = it.dept_code === 'SX' ? 'CL' : 'SX';
  const cu = userClient(s.env, 'CU2', 2, '583941', { depts: it.dept_code });
  const moi = userClient(s.env, 'MOI2', 2, '583942', { depts: other });
  const rid = uuid();
  ok(s.nv.write('record.submit', s.recPayload(rid, { item_id: it.item_id })));
  const a = device(cu), b = device(moi);
  assert.equal(a.has('RECORD', rid), true); assert.equal(b.has('RECORD', rid), false);
  const edit = (dept) => { const cur = s.row('Items', 'item_id', it.item_id); return s.pin().write('item.edit', { item_id: it.item_id, dept_code: dept, group_key: '', reason: 'Chuyển bộ phận' }, { expected_version: cur.record_version }); };
  ok(edit(other));
  assert.equal(b.has('ITEM', it.item_id), true);
  assert.equal(b.has('RECORD', rid), true, 'bộ phận mới không thấy hồ sơ cũ');
  assert.equal(a.has('ITEM', it.item_id), false);
  assert.equal(a.has('RECORD', rid), false, 'bộ phận cũ còn giữ hồ sơ trên máy');
});

test('S6b giao hành động cho người bộ phận khác, đợt đánh giá đổi bộ phận: nhận đủ hành động, câu hỏi có từ trước', () => {
  const s = setup();
  const sx = userClient(s.env, 'SX2', 2, '583943', { depts: 'SX' });
  const d = device(sx), uid = s.env.rows('Users').find((u) => u.employee_code === 'SX2').user_id;
  const cid = uuid(), a1 = uuid(), a2 = uuid();
  ok(s.nv.write('capa.save', s.capaPayload(cid)));
  ok(s.nv.write('capa.action.save', { action_id: a1, capa_id: cid, content_vi: 'Thay lọc gió', due_date: '2026-11-20' }));
  assert.equal(d.has('CAPA', cid), false);
  ok(s.nv.write('capa.action.save', { action_id: a2, capa_id: cid, content_vi: 'Vệ sinh két', due_date: '2026-11-20', owner_user_id: uid }));
  assert.equal(d.has('CAPA', cid), true); assert.equal(d.has('CAPA_ACT', a2), true);
  assert.equal(d.has('CAPA_ACT', a1), true, 'thiếu hành động có từ trước');
  const { aid } = withAudit(s), q = uuid();
  ok(s.tk.write('iaudit.check.add', { audit_id: aid, lines: [{ check_id: q, clause_id: '', question_vi: 'Câu 1' }] }));
  assert.equal(d.has('AUD_CHK', q), false);
  const dept = (x) => ok(s.tk.write('iaudit.save', { audit_id: aid, dept_code: x }, { expected_version: s.row('Audits', 'audit_id', aid).record_version }));
  dept('SX');
  assert.equal(d.has('AUDIT', aid), true);
  assert.equal(d.has('AUD_CHK', q), true, 'đợt chuyển sang bộ phận mình mà không thấy câu hỏi');
  dept('CĐ');
  assert.equal(d.has('AUDIT', aid), false);
  assert.equal(d.has('AUD_CHK', q), false, 'đợt chuyển đi vẫn giữ câu hỏi');
});

test('S7 chữ quá dài (ô Sheets chứa tối đa 50 000 ký tự): báo đúng ô nhập, không phải lỗi máy chủ; ghi từ hàng chờ cũng vậy', () => {
  const s = setup();
  const long = 'dài '.repeat(15000);
  const bad = (r, field) => {
    assert.equal(r.ok, false);
    assert.equal(r.code, 'VALIDATION_ERROR', JSON.stringify(r).slice(0, 300));
    assert.ok(r.errors.some((e) => e.field === field && e.code === 'TEXT_TOO_LONG' && e.message_vi && e.message_zh), JSON.stringify(r.errors));
  };
  const it = s.formOf();
  bad(s.pin().write('item.edit', { item_id: it.item_id, note: long }, { expected_version: it.record_version }), 'note');
  bad(s.pin().write('item.edit', { item_id: it.item_id, name_zh: long }, { expected_version: it.record_version }), 'name_zh');
  const d = s.env.rows('Depts')[0];
  bad(s.pin().write('dept.edit', { dept_code: d.dept_code, name_vi: long }, { expected_version: d.record_version }), 'name_vi');
  bad(s.nv.write('version.save', { version_id: uuid(), item_id: it.item_id, change_summary_vi: long }), 'change_summary_vi');
  bad(push(s.nv, op('record.submit', s.recPayload(uuid(), { note: long }))), 'note');
  assert.equal(s.row('Items', 'item_id', it.item_id).record_version, it.record_version);
});
