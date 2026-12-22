// d4.14 (Rà soát – phiên 6) phần máy chủ: đăng nhập, quyền, phạm vi bộ phận, bảo mật. Gọi thẳng máy chủ mọi thao tác trong bảng quyền bằng từng
// cấp, bằng phiên PIN tạm và bằng người bộ phận khác (không ghi được, không thấy dữ liệu bộ phận kia); khóa / hạ cấp / đổi bộ phận / cấp PIN mới có
// hiệu lực ngay; nhật ký thao tác theo bộ phận. Dữ liệu: tests/world.mjs (mọi hồ sơ ở bộ phận Sản xuất).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from '../world.mjs';
import { freshServer, ownerClient, userClient, makeClient, uuid, fakeJpegB64, fakePngB64, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };
const PUBLIC = ['auth.login', 'system.health', 'system.getPublicState'];
const actionsOf = (env) => Object.values(env.g.ACTION_REGISTRY).map((d) => ({ code: d.code, level: d.level, net: d.net }));
const BIZ = ['Items', 'Groups', 'Clauses', 'Depts', 'Versions', 'Records', 'Documents', 'DocRequests', 'Distributions', 'Capas', 'CapaActions', 'Ncrs', 'AuditPrograms', 'Audits',
  'AuditChecks', 'AuditFindings', 'MgmtReviews', 'TplFiles', 'ReportRuns', 'ImportBatches', 'Settings', 'Evidence', 'Users'];
const snap = (env) => { env.g.dbReset_(); return BIZ.map((n) => [n, JSON.stringify(env.rows(n).map((r) => { const { last_login_at, failed_attempts, failed_window_started_at, ...x } = r; return x; }))]); };
const changed = (env, before) => { const now = snap(env); return before.filter(([, j], i) => now[i][1] !== j).map(([n]) => n); };
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(500, 32)]).toString('base64');

/** Yêu cầu hợp lệ của mọi thao tác cần phiên, nhắm vào hồ sơ bộ phận Sản xuất: {thao tác: [payload, extra?]} */
function requests(w) {
  const { id, rv, item, env } = w;
  const ev = (sheet, k, v) => ({ expected_version: rv(sheet, k, v) });
  const V = (v) => ev('Versions', 'version_id', v), Q = (v) => ev('DocRequests', 'request_id', v), K = (v) => ev('Capas', 'capa_id', v), T = (v) => ev('CapaActions', 'action_id', v);
  const N = (v) => ev('Ncrs', 'ncr_id', v), A = (v) => ev('Audits', 'audit_id', v), P = (v) => ev('AuditPrograms', 'program_id', v), M = (v) => ev('MgmtReviews', 'review_id', v);
  const it = item('BM-SX-02-01'), sub = { record_id: uuid(), item_id: it.item_id, period_from: '2026-11-08', period_to: '2026-11-08', pages: 1, note: 'x' };
  env.g.dbReset_();
  const photo = env.rows('Documents').find((d) => d.entity_type === 'RECORD' && d.entity_id === id.rec).document_id;
  const target = w.uid('KD1');
  const user = [{ user_id: target, role_level: 2, dept_codes: ['KD'], display_name: 'KD1', reason: 'thử' }, ev('Users', 'user_id', target)];
  return {
    'account.view': [{}], 'session.listOwn': [{}], 'session.revokeOwn': [{ session_id: uuid() }], 'auth.logoutAll': [{}], 'auth.reauth': [{ pin: '111222' }],
    'pin.change': [{ current_pin: '111222', new_pin: '837465' }], 'auth.logout': [{}],
    'sync.bootstrap': [{}], 'sync.changes': [{ cursor: 0 }], 'sync.getOperationStatus': [{ operation_id: uuid() }],
    'sync.push': [{ op: { action: 'record.submit', payload: { ...sub, record_id: uuid() }, operation_id: uuid(), expected_version: 0 } }],
    'item.edit': [{ item_id: it.item_id, note: 'sửa' }, ev('Items', 'item_id', it.item_id)],
    'dept.edit': [{ dept_code: 'SX', name_vi: 'Sản xuất 2', name_zh: '生产', active: true }, ev('Depts', 'dept_code', 'SX')],
    'import.preview': [{ import_batch_id: uuid(), file_name: 'a.xlsx', source_sha256: 'y', meta: null, part: { index: 0, count: 1 }, rows: [] }],
    'import.list': [{}], 'import.rows': [{ import_batch_id: id.batch }], 'import.commit': [{ import_batch_id: id.batch }], 'import.cancel': [{ import_batch_id: id.batch }],
    'i18n.suggest': [{ text: 'máy', from: 'vi' }],
    'tpl.upload': [{ tpl_id: uuid(), document_id: uuid(), file_name: 'a.pdf', mime_type: 'application/pdf', content_b64: PDF }],
    'tpl.edit': [{ tpl_id: id.tpl, note: 'sửa' }, ev('TplFiles', 'tpl_id', id.tpl)], 'tpl.delete': [{ tpl_id: id.tpl, reason: 'x' }, ev('TplFiles', 'tpl_id', id.tpl)],
    'version.save': [{ version_id: id.verReturned, change_summary_vi: 'Đổi' }, V(id.verReturned)], 'version.submit': [{ version_id: id.verReturned }, V(id.verReturned)],
    'version.approve': [{ version_id: id.verReview }, V(id.verReview)], 'version.return': [{ version_id: id.verReview, reason: 'x' }, V(id.verReview)],
    'version.issue': [{ version_id: id.verApproved }, V(id.verApproved)], 'version.cancel': [{ version_id: id.verReturned, reason: 'x' }, V(id.verReturned)],
    'item.setNa': [{ item_id: it.item_id, na: true, reason: 'x' }, ev('Items', 'item_id', it.item_id)], 'item.review': [{ item_id: it.item_id }, ev('Items', 'item_id', it.item_id)],
    'doc.upload': [{ document_id: uuid(), entity_type: 'RECORD', entity_id: id.rec, kind: 'PHOTO', page_no: 2, mime_type: 'image/jpeg', file_name: 'a.jpg', content_b64: fakeJpegB64() }],
    'doc.get': [{ document_id: photo }],
    'record.submit': [sub], 'record.return': [{ record_id: id.rec, reason: 'x' }, ev('Records', 'record_id', id.rec)], 'record.status': [{}],
    'docreq.save': [{ request_id: id.reqWait, reason_vi: 'Đổi' }, Q(id.reqWait)], 'docreq.approve': [{ request_id: id.reqWait, note: '' }, Q(id.reqWait)],
    'docreq.reject': [{ request_id: id.reqWait, note: 'x', reason: 'x' }, Q(id.reqWait)], 'docreq.cancel': [{ request_id: id.reqWait }, Q(id.reqWait)],
    'docreq.done': [{ request_id: id.reqNew, note: 'x' }, Q(id.reqNew)],
    'dist.issue': [{ item_id: it.item_id, rows: [{ dist_id: uuid(), dept_code: 'SX', holder: 'Tổ in 3', copies: 1 }] }], 'dist.recall': [{ dist_ids: [id.dist[0]] }],
    'dist.edit': [{ dist_id: id.dist[0], holder: 'Tổ 9' }, ev('Distributions', 'dist_id', id.dist[0])],
    'report.run': [{ kind: 'CATALOG', filters: { dept: '', scope: 'ALL' } }], 'report.save': [{ report_run_id: uuid(), kind: 'CATALOG', filters: { dept: '', scope: 'ALL' }, format: 'XLSX' }], 'report.list': [{}],
    'link.info': [{}], 'link.test': [{ source: 'ME', exec_url: 'https://script.google.com/macros/s/x/exec', key: 'k'.repeat(30) }],
    'link.set': [{ source: 'ME', exec_url: 'https://script.google.com/macros/s/x/exec', key: 'k'.repeat(30) }], 'evidence.sync': [{}],
    'mail.view': [{}], 'mail.settings.set': [{ email_hour: 8 }], 'mail.recipient.set': [{ user_id: target, email: 'a@example.com' }], 'mail.test': [{ user_id: target }], 'mail.run': [{}], 'mail.resend': [{ notification_id: uuid() }],
    'capa.save': [{ capa_id: id.capa, title_vi: 'Đổi' }, K(id.capa)], 'capa.action.save': [{ action_id: uuid(), capa_id: id.capa, content_vi: 'Thêm', due_date: '2026-11-20' }],
    'capa.action.done': [{ action_id: id.act, done_date: '2026-11-12', result_vi: 'Xong' }, T(id.act)], 'capa.action.cancel': [{ action_id: id.act, reason: 'x' }, T(id.act)],
    'capa.complete': [{ capa_id: id.capa, verify_due: '2026-11-20' }, K(id.capa)], 'capa.verify': [{ capa_id: id.capaVerify, result: 'EFFECTIVE', note_vi: 'Đạt' }, K(id.capaVerify)],
    'capa.cancel': [{ capa_id: id.capa, reason: 'x' }, K(id.capa)], 'capa.reply': [{ capa_id: id.complaint, reply_date: '2026-11-12', reply_vi: 'Đã trả lời' }, K(id.complaint)],
    'ncr.save': [{ ncr_id: id.ncrOpen, problem_vi: 'Đổi' }, N(id.ncrOpen)], 'ncr.cancel': [{ ncr_id: id.ncrOpen, reason: 'x' }, N(id.ncrOpen)],
    'ncr.decide': [{ ncr_id: id.ncrOpen, lines: [{ d: 'REWORK', qty: '1' }], need_capa: 'NO', decision_date: '2026-11-12' }, N(id.ncrOpen)],
    'ncr.close': [{ ncr_id: id.ncrDecided, done_date: '2026-11-12', result_vi: 'x', recheck: 'PASS' }, N(id.ncrDecided)],
    'iaudit.program.save': [{ program_id: id.prog27, title_vi: 'Đổi' }, P(id.prog27)], 'iaudit.program.submit': [{ program_id: id.prog27 }, P(id.prog27)],
    'iaudit.program.approve': [{ program_id: id.prog27 }, P(id.prog27)], 'iaudit.program.return': [{ program_id: id.prog27, reason: 'x' }, P(id.prog27)],
    'iaudit.program.reopen': [{ program_id: id.prog, reason: 'x' }, P(id.prog)], 'iaudit.program.cancel': [{ program_id: id.prog27, reason: 'x' }, P(id.prog27)],
    'iaudit.save': [{ audit_id: id.audit, note_vi: 'Đổi' }, A(id.audit)], 'iaudit.cancel': [{ audit_id: id.audit, reason: 'x' }, A(id.audit)],
    'iaudit.ready': [{ audit_id: id.audit }, A(id.audit)], 'iaudit.start': [{ audit_id: id.audit }, A(id.audit)],
    'iaudit.check.save': [{ check_id: id.checks[2], question_vi: 'Đổi' }, ev('AuditChecks', 'check_id', id.checks[2])],
    'iaudit.check.add': [{ audit_id: id.audit, lines: [{ check_id: uuid(), clause_id: '', question_vi: 'Thêm' }] }],
    'iaudit.check.record': [{ check_id: id.checks[2], result: 'C' }, ev('AuditChecks', 'check_id', id.checks[2])],
    'iaudit.finding.save': [{ finding_id: id.finding, content_vi: 'Đổi' }, ev('AuditFindings', 'finding_id', id.finding)],
    'iaudit.report': [{ audit_id: id.audit, summary_vi: 'x' }, A(id.audit)], 'iaudit.close': [{ audit_id: id.auditDone }, A(id.auditDone)],
    'mreview.save': [{ review_id: id.mrDraft, place_text: 'P2' }, M(id.mrDraft)], 'mreview.hold': [{ review_id: id.mrDraft }, M(id.mrDraft)],
    'mreview.cancel': [{ review_id: id.mrDraft, reason: 'x' }, M(id.mrDraft)], 'mreview.decision': [{ review_id: id.mrHeld, decision_id: id.decision, state: 'DONE' }, M(id.mrHeld)], 'mreview.stats': [{ review_id: id.mrHeld }],
    'system.reset.info': [{}], 'system.reset': [{ mode: 'KEEP_CATALOG', confirm: 'XÓA TOÀN BỘ' }],
    'report.logo.get': [{}], 'report.logo.set': [{ content_b64: fakePngB64(), mime_type: 'image/png' }], 'bg.get': [{ slot: 'login' }], 'bg.set': [{ slot: 'login', remove: true }],
    'user.pickList': [{}], 'user.view': [{}], 'user.setRole': user, 'user.lock': user, 'user.unlock': user, 'user.resetPin': user, 'user.revokeSessions': user,
    'user.create': [{ user_id: uuid(), employee_code: 'MOI-9', display_name: 'Mới', role_level: 2, dept_codes: [] }],
    'audit.own': [{}], 'audit.view': [{ limit: 500 }], 'backup.view': [{}], 'backup.run': [{}], 'backup.mirror.set': [{ email: '' }],
    'settings.edit': [{ changes: { record_grace_days: 4 } }], 'system.status': [{}], 'sample.seed': [{}]
  };
}

test('U1 mọi thao tác × cấp: dưới cấp → FORBIDDEN, thao tác PIN mà chưa nhập lại PIN không chạy, không phiên → AUTH_REQUIRED; không dòng nào đổi', () => {
  const w = world();
  const R = requests(w);
  const acts = actionsOf(w.env);
  assert.deepEqual(acts.filter((d) => !R[d.code] && !PUBLIC.includes(d.code)).map((d) => d.code), [], 'thao tác mới phải thêm vào requests()');
  const byLevel = [1, 2, 3, 4].map((l) => [l, userClient(w.env, 'CAP' + l, l, '58391' + l)]);
  const nobody = makeClient(w.env);
  const before = snap(w.env);
  const wrong = [];
  for (const d of acts.filter((x) => !PUBLIC.includes(x.code))) {
    const [p, extra = {}] = R[d.code];
    const r0 = nobody.write(d.code, p, extra);
    if (r0.code !== 'AUTH_REQUIRED') wrong.push(`${d.code} không phiên: ${r0.code}`);
    const min = d.level === 'O' ? 5 : d.level === 'X' ? 4 : d.level === 'S' ? 1 : Number(d.level);
    for (const [l, c] of byLevel) {
      const low = l < min;
      if (!low && d.net !== 'pin') continue;
      const r = c.write(d.code, p, extra);
      if (low ? r.code !== 'FORBIDDEN' : r.ok || r.code === 'INTERNAL_ERROR') wrong.push(`${d.code} cấp ${l}: ${r.code}`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(changed(w.env, before), []);
});

test('U2 phiên PIN tạm (chưa đổi PIN) chỉ đổi PIN và đăng xuất được; mọi thao tác khác → MUST_CHANGE_PIN', () => {
  const w = world();
  const made = ok(w.c[OWNER_CODE].write('user.create', { user_id: uuid(), employee_code: 'MOI-1', display_name: 'Mới', role_level: 4, dept_codes: [] })).data;
  const c = makeClient(w.env);
  assert.equal(c.login('MOI-1', made.temp_pin).code, 'MUST_CHANGE_PIN');
  const R = requests(w), before = snap(w.env), wrong = [];
  for (const d of actionsOf(w.env)) {
    if (PUBLIC.includes(d.code) || ['pin.change', 'auth.logout'].includes(d.code)) continue;
    const r = c.write(d.code, R[d.code][0], R[d.code][1] || {});
    if (r.code !== 'MUST_CHANGE_PIN') wrong.push(d.code + ': ' + r.code);
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(changed(w.env, before), []);
});

/** Chữ chỉ có trong hồ sơ bộ phận Sản xuất / khiếu nại của họ */
const MARKS = ['BM-SX-', 'Sổ giao ca', 'Lệch màu', 'Khách A', 'Trục mòn', 'Thay trục', 'Thiếu cột phế', 'Tổ in 1', 'Thiếu ghi ca', 'Không có thẻ kho', 'Ảnh mờ'];
const textOf = (r) => JSON.stringify(r) + (r.data && r.data.content_b64 ? Buffer.from(r.data.content_b64, 'base64').toString('utf8') : '');
/** Kho tệp mẫu (2e): mọi cấp xem mọi tệp đang dùng → tên tệp không tính là lộ */
const noTpl = (r) => {
  if (!r.data) return r;
  const d = { ...r.data };
  if (d.records && d.records.TPL) d.records = { ...d.records, TPL: [] };
  for (const k of ['changes', 'items']) if (Array.isArray(d[k])) d[k] = d[k].filter((x) => (x.entity_type || x.type) !== 'TPL');
  return { ...r, data: d };
};
const seen = (r) => { const t = textOf(noTpl(r)); return MARKS.filter((m) => t.includes(m)); };
const REPORTS = (id, it) => [['CATALOG', { dept: '', scope: 'ALL' }], ['CATALOG', { dept: 'SX', scope: 'ALL' }], ['RECORDS', { dept: 'SX', grain: 'MONTH', end: '2026-11', n: 3 }], ['RECORDS', { dept: '', grain: 'MONTH', end: '2026-11', n: 3 }],
  ['COVERAGE', { dept: '', std: 'BOTH', codes: true }], ['COVERAGE', { dept: 'SX', std: 'BOTH', codes: true }], ['VERSIONS', { item_id: it }], ['DIST', { dept: '', state: 'ALL' }], ['DIST', { dept: 'SX', state: 'ALL' }],
  ['DOCREQ', { request_id: id.reqWait }], ['DOCREQ', { dept: '', year: 2026, state: 'ALL' }], ['CAPA', { capa_id: id.capa, form: 'CAR' }], ['CAPA', { capa_id: id.complaint, form: 'D8' }],
  ['CAPA', { dept: '', year: 2026, state: 'ALL', source: 'ALL' }], ['NCR', { ncr_id: id.ncrOpen, form: 'NCR' }], ['NCR', { dept: '', year: 2026, state: 'ALL' }], ['AUDIT', { audit_id: id.audit, form: 'CHECKLIST' }],
  ['AUDIT', { audit_id: id.auditDone, form: 'REPORT' }], ['AUDIT', { audit_id: id.audit, form: 'PLAN' }], ['MREVIEW', { review_id: id.mrHeld }]];

test('U3 mọi thao tác × người bộ phận Kho vận nhắm vào hồ sơ bộ phận Sản xuất: không dòng nào đổi, phản hồi và bản in không có dữ liệu bộ phận kia', () => {
  const w = world();
  const all4 = userClient(w.env, 'QT4', 4, '583930'); ok(all4.pin('583930'));
  const mine = [[1, '583941'], [2, '583942'], [3, '583943']].map(([l, pin]) => { const c = userClient(w.env, 'KVAN' + l, l, pin, { depts: 'KV' }); ok(c.pin(pin)); return [l, c]; });
  const it = w.item('BM-SX-02-01').item_id;
  const ofSX = () => { const s = Object.fromEntries(snap(w.env)); return JSON.stringify(['Items', 'Versions', 'Records', 'Documents', 'DocRequests', 'Distributions', 'Capas', 'CapaActions', 'Ncrs', 'AuditPrograms', 'Audits', 'AuditChecks', 'AuditFindings', 'MgmtReviews', 'TplFiles', 'Settings', 'Depts'].map((k) => s[k])); };
  // Đối chứng: người mọi bộ phận thấy dữ liệu Sản xuất ở các cửa đọc này → cách dò là đúng
  const R0 = requests(w);
  const blind = ['sync.bootstrap', 'sync.changes', 'record.status', 'audit.view', 'report.run'].filter((a) => !seen(all4.call(a, R0[a][0])).length);
  assert.deepEqual(blind, []);
  const before = ofSX(), wrong = [];
  const skip = [...PUBLIC, 'auth.logout', 'auth.logoutAll', 'pin.change', 'report.save'];
  for (const d of actionsOf(w.env)) {
    if (skip.includes(d.code)) continue;
    for (const [l, c] of mine) {
      const [p, extra = {}] = requests(w)[d.code];
      const r = c.write(d.code, p, extra);
      if (r.code === 'INTERNAL_ERROR') wrong.push(`${d.code} cấp ${l}: lỗi nội bộ`);
      const leak = seen(r);
      if (leak.length) wrong.push(`${d.code} cấp ${l} thấy ${leak.join(', ')}`);
      if (ofSX() !== before) { wrong.push(`${d.code} cấp ${l} sửa được hồ sơ bộ phận Sản xuất`); break; }
    }
  }
  for (const [kind, filters] of REPORTS(w.id, it)) {
    assert.notEqual(all4.call('report.run', { kind, filters }).code, 'VALIDATION_ERROR', kind + ' ' + JSON.stringify(filters));
    for (const [l, c] of mine) {
      const r = c.call('report.run', { kind, filters });
      const leak = seen(r);
      if (leak.length) wrong.push(`báo cáo ${kind} ${JSON.stringify(filters)} cấp ${l} thấy ${leak.join(', ')}`);
    }
  }
  // Báo cáo người khác đã lưu
  for (const [l, c] of mine) { const r = c.write('report.save', { report_run_id: w.id.report, format: 'XLSX' }); if (r.ok) wrong.push(`report.save báo cáo của người khác cấp ${l}`); }
  // Trạng thái hồ sơ: không có mã định danh của biểu bộ phận kia
  for (const [l, c] of mine) if (textOf(c.call('record.status', {})).includes(it)) wrong.push(`record.status cấp ${l}`);
  assert.deepEqual(wrong, []);
});

test('U4 nhật ký thao tác: Trưởng bộ phận thấy việc của bộ phận mình, việc mình làm và hồ sơ chung; không thấy bộ phận khác, không thấy việc quản trị (kể cả link kết nối)', () => {
  const w = world();
  w.env.g.dbReset_();
  w.env.g.withWriteLock_(() => w.env.g.writeAudit_({ user_id: w.uid(OWNER_CODE), action: 'link.set', entity_type: 'SYSTEM', entity_id: 'LINK_ME', before_json: null, after_json: { exec_url_tail: 'DUOI_LINK/exec' } }));
  const kv = userClient(w.env, 'KVAN3', 3, '583943', { depts: 'KV' }), all3 = userClient(w.env, 'TOAN3', 3, '583944');
  ok(kv.pin('583943'));
  ok(kv.write('ncr.save', { ncr_id: uuid(), stage: 'PROCESS', dept_code: 'KV', found_date: '2026-11-10', product_text: 'Thùng kho', problem_vi: 'Rách thùng', contain_vi: 'Để riêng' }));
  const items = (c, p = {}) => ok(c.call('audit.view', { limit: 500, ...p })).data.items;
  const mine = items(kv), sx = items(w.c.SX3), full = items(all3), adm = items(w.c[OWNER_CODE]);
  const has = (list, a, id) => list.some((i) => i.action === a && (!id || i.entity_id === id));
  // Trưởng bộ phận Sản xuất vẫn thấy đủ việc của bộ phận mình
  [['record.return', w.id.recBack], ['ncr.decide', w.id.ncrDecided], ['capa.save', w.id.complaint], ['capa.action.save', w.id.act], ['version.approve', w.id.verApproved], ['docreq.approve', w.id.reqOk], ['dist.issue', w.id.item],
    ['dist.recall', w.id.dist[1]], ['iaudit.finding.save', w.id.finding], ['doc.upload', ''], ['mreview.hold', w.id.mrHeld], ['tpl.upload', w.id.tpl]].forEach(([a, id]) => {
    assert.ok(has(full, a, id), 'người mọi bộ phận: ' + a); assert.ok(has(sx, a, id), 'Sản xuất phải còn thấy: ' + a);
  });
  assert.equal(sx.some((i) => i.entity_id === w.id.scar), false, 'SCAR của bộ phận Mua hàng');
  // Kho vận: việc mình làm + hồ sơ chung, không có việc của Sản xuất
  assert.ok(mine.some((i) => i.action === 'ncr.save'));
  [w.id.recBack, w.id.ncrDecided, w.id.complaint, w.id.act, w.id.verApproved, w.id.reqOk, w.id.item, w.id.dist[1], w.id.finding, w.id.batch].forEach((id) => assert.equal(mine.some((i) => i.entity_id === id), false, id));
  assert.equal(items(kv, { entity_id: w.id.complaint }).length, 0);
  assert.ok(has(adm, 'link.set'));
  assert.equal(has(full, 'link.set') || has(sx, 'link.set'), false);
});

test('U5 khóa, hạ cấp, đổi bộ phận, cấp PIN mới, thu hồi phiên: có hiệu lực ngay ở lượt gọi kế tiếp, kể cả hàng chờ offline và mã nhập lại PIN đã có', () => {
  const w = world(), owner = w.c[OWNER_CODE], it = w.item('BM-SX-02-01');
  ok(owner.pin(OWNER_PIN));
  const uOf = (code) => w.env.rows('Users').find((x) => x.employee_code === code);
  const act = (code, action, p = {}) => { const u = uOf(code); return ok(owner.write(action, { user_id: u.user_id, reason: 'thử', ...p }, { expected_version: u.record_version })); };
  const fresh = (code, l, depts = 'SX') => { const c = userClient(w.env, code, l, '583977', { depts }); ok(c.pin('583977')); ok(c.call('sync.changes', { cursor: 0 })); return c; };
  const gone = (c, what) => {
    const n = w.env.rows('Records').length;
    const rec = () => ({ record_id: uuid(), item_id: it.item_id, period_from: '2026-11-07', period_to: '2026-11-07', pages: 1, note: 'x' });
    assert.equal(c.call('sync.changes', { cursor: 0 }).code, 'AUTH_REQUIRED', what);
    assert.equal(c.write('record.submit', rec()).code, 'AUTH_REQUIRED', what);
    assert.notEqual(c.call('sync.push', { op: { action: 'record.submit', payload: rec(), operation_id: uuid(), expected_version: 0 } }).ok, true, what);
    assert.equal(c.write('record.return', { record_id: w.id.rec, reason: 'x' }, { expected_version: w.rv('Records', 'record_id', w.id.rec) }).code, 'AUTH_REQUIRED', what);
    assert.equal(w.env.rows('Records').length, n, what);
  };
  const lock = fresh('K1', 3); act('K1', 'user.lock'); gone(lock, 'khóa');
  assert.equal(makeClient(w.env).login('K1', '583977').ok, false);
  const edit = (code, l, depts) => act(code, 'user.setRole', { display_name: code, role_level: l, dept_codes: depts, iso_secretary: false, auditor: false });
  const down = fresh('K2', 3); edit('K2', 1, ['SX']); gone(down, 'hạ cấp');
  const c1 = makeClient(w.env); ok(c1.login('K2', '583977'));
  assert.equal(c1.write('record.submit', { record_id: uuid(), item_id: it.item_id, period_from: '2026-11-07', period_to: '2026-11-07', pages: 1 }).code, 'FORBIDDEN');
  const dept = fresh('K3', 3); edit('K3', 3, ['KV']); gone(dept, 'đổi bộ phận');
  const c3 = makeClient(w.env); ok(c3.login('K3', '583977'));
  assert.equal(seen(ok(c3.call('sync.bootstrap'))).length, 0);
  const pin = fresh('K4', 2); act('K4', 'user.resetPin'); gone(pin, 'cấp PIN mới');
  assert.equal(makeClient(w.env).login('K4', '583977').ok, false, 'PIN cũ hết dùng');
  const rev = fresh('K5', 2); act('K5', 'user.revokeSessions'); gone(rev, 'thu hồi phiên');
});

test('U6 PIN và phiên: sai 5 lần khóa 15 phút, nhập lại PIN tính chung bộ đếm, mã nhập lại PIN chỉ cho đúng phiên và hết hạn, token sửa hỏng, PIN tạm hết hạn, thử dồn dập nhiều mã', () => {
  const env = freshServer({ now: '2026-11-12T08:00:00+07:00' }), owner = ownerClient(env);
  ok(owner.pin(OWNER_PIN));
  const pass = (min) => { env.clock.offset += min * 60000; };
  const c = userClient(env, 'KT-1', 4, '583920');
  const bad = () => c.login('KT-1', '111333').code;
  for (let i = 0; i < 4; i++) assert.equal(bad(), 'AUTH_FAILED');
  ok(c.login('KT-1', '583920'));
  for (let i = 0; i < 4; i++) assert.equal(bad(), 'AUTH_FAILED');
  assert.equal(bad(), 'PIN_LOCKED');
  assert.equal(c.login('KT-1', '583920').code, 'PIN_LOCKED');
  pass(14); assert.equal(c.login('KT-1', '583920').code, 'PIN_LOCKED');
  pass(2); ok(c.login('KT-1', '583920'));
  for (let i = 0; i < 4; i++) assert.equal(c.pin('111333').code, 'AUTH_FAILED');
  assert.equal(c.pin('111333').code, 'PIN_LOCKED');
  assert.equal(c.pin('583920').code, 'PIN_LOCKED');
  pass(16);
  ok(c.pin('583920'));
  const c2 = makeClient(env); ok(c2.login('KT-1', '583920'));
  const set = (x) => x.write('settings.edit', { changes: { temp_pin_hours: 48 }, reason: 'x' }).code;
  c2.reauth = c.reauth;
  assert.equal(set(c2), 'REAUTH_REQUIRED');
  pass(6);
  assert.equal(set(c), 'REAUTH_REQUIRED');
  ok(c.pin('583920'));
  assert.equal(set(c), 'OK');
  const good = c.token, parts = good.split('.');
  [[parts[0], parts[1], String(Number(parts[2]) + 999999), parts[3]], [parts[0], parts[1], parts[2], parts[3].slice(0, -2) + 'AA'], [parts[0], owner.token.split('.')[1], parts[2], parts[3]]]
    .forEach((p) => { c.token = p.join('.'); assert.equal(c.call('account.view').code, 'AUTH_REQUIRED'); });
  c.token = good; ok(c.call('account.view'));
  ok(owner.pin(OWNER_PIN));
  const made = ok(owner.write('user.create', { user_id: uuid(), employee_code: 'MOI-2', display_name: 'Mới', role_level: 2, dept_codes: [] })).data;
  pass(49 * 60);
  assert.equal(makeClient(env).login('MOI-2', made.temp_pin).code, 'TEMP_PIN_EXPIRED');
  const x = makeClient(env);
  for (let i = 0; i < 30; i++) assert.equal(x.login('LA-' + i, '111333').code, 'AUTH_FAILED', String(i));
  assert.equal(x.login('KT-1', '583920').code, 'LOGIN_PAUSED');
  ok(owner.call('account.view'));
  pass(11); ok(x.login('KT-1', '583920'));
});

test('U7 tên thao tác, mã bộ phận, ô ảnh nền, loại tệp trùng thuộc tính có sẵn của JavaScript → báo sai, không lỗi máy chủ, không ghi; kể cả khi bảo trì và trong hàng chờ', () => {
  const env = freshServer(), c = makeClient(env), o = ownerClient(env);
  ok(o.pin(OWNER_PIN));
  const NAMES = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf', '__defineGetter__'];
  const err = (r) => (r.errors && r.errors[0] ? r.errors[0].code : r.code);
  NAMES.forEach((a) => {
    assert.equal(c.call(a).code, 'FORBIDDEN', a);
    assert.equal(o.write(a).code, 'FORBIDDEN', a);
    const r = o.call('sync.push', { op: { action: a, payload: {}, operation_id: uuid(), expected_version: 0 } });
    assert.ok(!r.ok && r.code !== 'INTERNAL_ERROR', a);
    const u = o.write('user.create', { user_id: uuid(), employee_code: 'NV-7', display_name: 'A', role_level: 2, dept_codes: [a] });
    assert.ok(!u.ok && u.code !== 'INTERNAL_ERROR', a);
    assert.equal(err(o.call('bg.get', { slot: a })), 'INVALID_VALUE', a);
    assert.equal(err(o.write('bg.set', { slot: a, remove: true })), 'INVALID_VALUE', a);
    const d = o.write('doc.upload', { document_id: uuid(), entity_type: a, entity_id: uuid(), kind: a, mime_type: a, content_b64: fakeJpegB64() });
    assert.equal(d.code, 'VALIDATION_ERROR', a);
    const t = o.write('tpl.upload', { tpl_id: uuid(), document_id: uuid(), file_name: 'a.pdf', mime_type: a, content_b64: PDF });
    assert.equal(t.code, 'VALIDATION_ERROR', a);
    const dep = env.rows('Depts')[0];
    assert.equal(err(o.write('dept.edit', { dept_code: dep.dept_code, name_vi: dep.name_vi, name_zh: dep.name_zh, active: true, head_user_id: a }, { expected_version: dep.record_version })), 'ID_INVALID', a);
    assert.equal(o.call('report.run', { kind: 'RECORDS', filters: { dept: '', grain: a } }).code, 'VALIDATION_ERROR', a);
    assert.equal(o.call('link.test', { source: a, exec_url: 'https://script.google.com/macros/s/x/exec', key: 'k'.repeat(30) }).code, 'VALIDATION_ERROR', a);
  });
  assert.equal(env.rows('Users').length, 1);
  env.props.setProperty('MAINTENANCE_MODE', 'true');
  env.g.cache_().remove('sys:state');
  NAMES.forEach((a) => assert.equal(c.call(a).ok, false, a));
});

const mailWorld = (now) => {
  const env = freshServer({ now }), owner = ownerClient(env), g = env.g;
  g.dbReset_(); g.seedSample_('SYSTEM'); g.dbReset_();
  const uid = (code) => env.rows('Users').find((u) => u.employee_code === code).user_id;
  g.withWriteLock_(() => g.writeCells_('Users', g.findRowNums_('Users', 'employee_code', 'MAU-TK')[0], { email: 'tk@example.com', email_confirmed_at: g.isoVN_(g.now_()), email_confirmed_by: 'TEST' }));
  g.dbReset_();
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('mail.settings.set', { gmail_enabled: true }));
  return { env, owner, uid, run: () => { g.dbReset_(); g.sendDueMail(); g.dbReset_(); }, sent: env.mail.sent };
};
const WEEKLY = /tóm tắt tuần/;

test('U8 Gửi thử / Gửi lại mà mất phản hồi, app gửi lại cùng mã thao tác: chỉ một thư, trả lại đúng kết quả lần đầu', () => {
  const w = mailWorld('2026-11-18T08:00:00+07:00');
  const op = uuid(), first = ok(w.owner.write('mail.test', { user_id: w.uid('MAU-TK') }, { operation_id: op }));
  assert.equal(w.sent.length, 1);
  const again = ok(w.owner.write('mail.test', { user_id: w.uid('MAU-TK') }, { operation_id: op }));
  assert.equal(w.sent.length, 1, 'gửi lại cùng mã không ra thư thứ hai');
  assert.deepEqual(again.data, first.data);
  ok(w.owner.write('mail.test', { user_id: w.uid('MAU-TK') }));
  assert.equal(w.sent.length, 2, 'bấm Gửi thử lần nữa thì có thư mới');
  const g = w.env.g, id = uuid();
  g.withWriteLock_(() => g.insertRows_('NotificationLogs', [{ notification_id: id, dedupe_key: 'x', run_date: '2026-11-17', recipient_id: w.uid('MAU-TK'), entity_type: 'ITEM', entity_id: uuid(), stage: 'x', status: 'UNKNOWN', kind: 'REVIEW_DUE', detail_json: { code: 'BM', name: 'X' } }]));
  g.dbReset_();
  const op2 = uuid(), n = w.sent.length, a = ok(w.owner.write('mail.resend', { notification_id: id }, { operation_id: op2 })), b = ok(w.owner.write('mail.resend', { notification_id: id }, { operation_id: op2 }));
  assert.equal(w.sent.length, n + 1);
  assert.deepEqual(b.data, a.data);
  assert.equal(b.data.status, 'SENT');
  // Gửi ngay: chạy lại không ra thư trùng, báo đúng số lần đầu
  const op3 = uuid(), r1 = ok(w.owner.write('mail.run', {}, { operation_id: op3 })), k = w.sent.length, r2 = ok(w.owner.write('mail.run', {}, { operation_id: op3 }));
  assert.equal(w.sent.length, k);
  assert.deepEqual(r2.data, r1.data);
  // Cùng mã mà người khác / nội dung khác: không trả kết quả của người trước
  const other = userClient(w.env, 'QT2', 4, '583955'); ok(other.pin('583955'));
  const r3 = other.write('mail.test', { user_id: w.uid('MAU-TK') }, { operation_id: op });
  assert.notDeepEqual(r3.data && r3.data.quota, first.data.quota);
});

test('U9 thứ Hai máy chủ không chạy được (bảo trì, bận): tóm tắt hồ sơ quá hạn của tuần gửi bù hôm sau, một lần; bật Gmail giữa tuần thì vẫn chờ thứ Hai', () => {
  const w = mailWorld('2026-11-18T08:00:00+07:00'); // thứ Tư, Gmail vừa bật
  const day = () => { w.env.clock.offset += 86400000; };
  const weekly = () => w.sent.filter((m) => WEEKLY.test(m.body)).length;
  const state = () => ok(w.owner.call('mail.view')).data.preview.filter((p) => p.kind === 'REC_OVERDUE').map((p) => p.state);
  for (let i = 0; i < 5; i++) { w.run(); assert.equal(weekly(), 0, 'chưa tới thứ Hai'); day(); } // 18 → 22/11
  assert.equal(w.env.g.todayVN_(), '2026-11-23');
  w.env.props.setProperty('MAINTENANCE_MODE', 'true');
  w.run();
  w.env.props.deleteProperty('MAINTENANCE_MODE');
  assert.equal(weekly(), 0);
  day();
  w.owner.login(OWNER_CODE, OWNER_PIN);
  assert.ok(state().length && state().every((s) => s === 'NEW'), 'xem trước: lần gửi tới sẽ có');
  w.run();
  assert.equal(weekly(), 1, 'thứ Ba gửi bù');
  day(); w.run();
  assert.equal(weekly(), 1, 'thứ Tư không gửi nữa');
  for (let i = 0; i < 5; i++) { day(); w.run(); }
  assert.equal(weekly(), 2, 'thứ Hai tuần sau như thường');
  day();
  assert.ok(state().every((s) => s === 'SENT'));
});
