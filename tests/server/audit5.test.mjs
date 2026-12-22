// d4.13 (Rà soát – phiên 5) phần máy chủ: đánh giá nội bộ, xem xét lãnh đạo, báo cáo, bản in — mỗi test dựng lại một lỗi đã gặp
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-11-12T08:00:00+07:00';
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 500)); return r; };
const fields = (r) => (r.errors || []).map((e) => e.field + ':' + e.code).sort();
const rowOf = (env, sheet, key, id) => { env.g.dbReset_(); return JSON.parse(JSON.stringify(env.rows(sheet).find((x) => x[key] === id))); };
const uidOf = (env, code) => { env.g.dbReset_(); return env.rows('Users').find((u) => u.employee_code === code).user_id; };
const clauseIds = (env, std) => { env.g.dbReset_(); return env.rows('Clauses').filter((c) => c.std === std).map((c) => c.clause_id); };
const ISO = (k) => 'ISO9001|' + k;

function seeded(opt = {}) {
  const env = freshServer({ now: NOW, scope: 'CĐ', ...opt });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const tk = userClient(env, 'TK2', 2, '583926', { depts: 'ISO', secretary: true });
  return { env, owner, tk };
}
/** Sửa thẳng một dòng của sheet như máy chủ ghi (khóa tài khoản, ngừng điều khoản) */
function patch(env, sheet, key, id, over) {
  env.g.dbReset_();
  const r = env.rows(sheet).find((x) => x[key] === id);
  env.g.systemWrite_([{ sheet, mode: 'update', partial: true, row: { [key]: id, ...over, record_version: (Number(r.record_version) || 1) + 1 } }]);
  env.g.cache_().remove('users:dir');
  env.g.dbReset_();
}
/** Việc của người khác chen vào giữa lúc máy chủ kiểm xong và lúc giữ khóa ghi */
function between(env, fn, act) {
  const keep = env.g.executeWrite_;
  env.g.executeWrite_ = (ctx, o) => { env.g.executeWrite_ = keep; act(); env.g.dbReset_(); return keep(ctx, o); };
  try { return fn(); } finally { env.g.executeWrite_ = keep; }
}
/** Chương trình 2026 đang soạn + một đợt tháng 11 phủ mọi điều khoản, đoàn AUDCL (trưởng) + AUDKV */
function program(x, { approve = true } = {}) {
  const { env, owner, tk } = x;
  const audCL = userClient(env, 'AUDCL', 2, '583931', { depts: 'CL', auditor: true });
  const audKV = userClient(env, 'AUDKV', 2, '583933', { depts: 'KV', auditor: true });
  const pid = uuid(), aid = uuid();
  ok(tk.write('iaudit.program.save', { program_id: pid, year: 2026, stds: ['ISO9001', 'BRC'] }));
  const team = [{ u: uidOf(env, 'AUDCL'), r: 'L' }, { u: uidOf(env, 'AUDKV'), r: 'M' }];
  ok(tk.write('iaudit.save', { audit_id: aid, program_id: pid, dept_code: 'CĐ', plan_month: '2026-11', title_vi: 'Bảo trì thiết bị',
    clauses: approve ? clauseIds(env, 'ISO9001').concat(clauseIds(env, 'BRC')) : [ISO('7.1.3')], audit_date: '2026-11-12', team }));
  if (approve) {
    ok(tk.write('iaudit.program.submit', { program_id: pid }, { expected_version: rowOf(env, 'AuditPrograms', 'program_id', pid).record_version }));
    ok(owner.pin(OWNER_PIN));
    ok(owner.write('iaudit.program.approve', { program_id: pid }, { expected_version: rowOf(env, 'AuditPrograms', 'program_id', pid).record_version }));
  }
  return { pid, aid, audCL, audKV, team };
}
const av = (env, aid) => ({ expected_version: rowOf(env, 'Audits', 'audit_id', aid).record_version });

/* ---------------- Đánh giá nội bộ ---------------- */

test('I1 đoàn đánh giá có người vừa bị khóa hoặc bỏ cờ Đánh giá viên: vẫn sửa được ngày, địa điểm của đợt; thêm mới người đã khóa thì không', () => {
  const x = seeded();
  const { env, tk } = x;
  const { aid, team } = program(x);
  patch(env, 'Users', 'user_id', team[1].u, { active: false });
  ok(tk.write('iaudit.save', { audit_id: aid, place_text: 'Xưởng in', team }, av(env, aid)));
  const a = rowOf(env, 'Audits', 'audit_id', aid);
  assert.equal(a.place_text, 'Xưởng in');
  assert.equal(a.team_json.length, 2);
  patch(env, 'Users', 'user_id', team[0].u, { auditor: false });
  ok(tk.write('iaudit.save', { audit_id: aid, place_text: 'Xưởng in 2', team }, av(env, aid)));
  // Đổi bộ phận được đánh giá, hoặc đưa người đã khóa vào lại sau khi bỏ ra: kiểm như cũ
  ok(tk.write('iaudit.save', { audit_id: aid, team: [team[0]] }, av(env, aid)));
  assert.deepEqual(fields(tk.write('iaudit.save', { audit_id: aid, team }, av(env, aid))), ['team.1:NOT_FOUND']);
});

test('I2 điều khoản đã ngừng (nhập Excel) còn nằm trong danh sách Không áp dụng: vẫn đánh dấu được điều khoản khác', () => {
  const x = seeded();
  const { env, tk } = x;
  const { pid } = program(x, { approve: false });
  const pv = () => ({ expected_version: rowOf(env, 'AuditPrograms', 'program_id', pid).record_version });
  const ids = clauseIds(env, 'ISO9001').filter((c) => c !== ISO('7.1.3'));
  ok(tk.write('iaudit.program.save', { program_id: pid, na: [{ c: ids[0], r: 'Không có' }] }, pv()));
  patch(env, 'Clauses', 'clause_id', ids[0], { active: false });
  ok(tk.write('iaudit.program.save', { program_id: pid, na: [{ c: ids[0], r: 'Không có' }, { c: ids[1], r: 'Không làm' }] }, pv()));
  assert.deepEqual(rowOf(env, 'AuditPrograms', 'program_id', pid).na_json.map((n) => n.c), [ids[1]]);
  assert.deepEqual(fields(tk.write('iaudit.program.save', { program_id: pid, na: [{ c: 'ISO9001|99', r: 'x' }] }, pv())), ['na.0.c:INVALID_VALUE']);
});

test('I3 trưởng đoàn gửi báo cáo đúng lúc người khác thêm, sửa, xóa câu hỏi: không lọt thêm câu chưa đánh giá vào đợt đã báo cáo', () => {
  const x = seeded();
  const { env } = x;
  const { aid, audCL, audKV } = program(x);
  const q = uuid();
  ok(audCL.write('iaudit.check.save', { check_id: q, audit_id: aid, question_vi: 'Có hồ sơ?', question_zh: '有记录吗？' }));
  ok(audCL.write('iaudit.ready', { audit_id: aid }, av(env, aid)));
  ok(audCL.write('iaudit.start', { audit_id: aid }, av(env, aid)));
  ok(audCL.write('iaudit.check.record', { check_id: q, result: 'C' }, { expected_version: rowOf(env, 'AuditChecks', 'check_id', q).record_version }));
  const send = () => ok(audCL.write('iaudit.report', { audit_id: aid, report_date: '2026-11-12', summary_vi: 'Đạt' }, av(env, aid)));
  const undo = () => ok(audCL.write('iaudit.report', { audit_id: aid, undo: true }, av(env, aid)));
  let r = between(env, () => audKV.write('iaudit.check.save', { check_id: uuid(), audit_id: aid, question_vi: 'Câu mới', question_zh: '新' }), send);
  assert.deepEqual(fields(r), ['state:STATUS_INVALID']);
  undo();
  r = between(env, () => audKV.write('iaudit.check.add', { audit_id: aid, lines: [{ check_id: uuid(), clause_id: '', question_vi: 'Câu mới', question_zh: '新' }] }), send);
  assert.deepEqual(fields(r), ['state:STATUS_INVALID']);
  undo();
  r = between(env, () => audKV.write('iaudit.check.save', { check_id: q, question_vi: 'Đổi câu hỏi' }, { expected_version: rowOf(env, 'AuditChecks', 'check_id', q).record_version }), send);
  assert.deepEqual(fields(r), ['state:STATUS_INVALID']);
  env.g.dbReset_();
  assert.equal(env.rows('AuditChecks').filter((c) => c.audit_id === aid && !c.archived_at).length, 1);
});

/* ---------------- Xem xét lãnh đạo ---------------- */

test('I4 một quyết định cũ có người phụ trách đã bị khóa: vẫn thêm được quyết định khác; giao mới cho người đã khóa thì không', () => {
  const x = seeded();
  const { env, tk } = x;
  userClient(env, 'CD9', 2, '583949', { depts: 'CĐ' });
  const who = uidOf(env, 'CD9');
  const id = uuid();
  const d1 = { id: uuid(), kind: 'IMPROVE', text_vi: 'Đào tạo lại', owner_user_id: who, due: '2026-12-31' };
  ok(tk.write('mreview.save', { review_id: id, period_from: '2026-01-01', period_to: '2026-11-11', decisions: [d1] }));
  patch(env, 'Users', 'user_id', who, { active: false });
  const v = () => ({ expected_version: rowOf(env, 'MgmtReviews', 'review_id', id).record_version });
  ok(tk.write('mreview.save', { review_id: id, decisions: [d1, { id: uuid(), kind: 'RESOURCE', text_vi: 'Mua dụng cụ đo' }] }, v()));
  const list = rowOf(env, 'MgmtReviews', 'review_id', id).decisions_json;
  assert.deepEqual([list.length, list[0].owner_user_id], [2, who]);
  assert.deepEqual(fields(tk.write('mreview.save', { review_id: id, decisions: list.concat([{ id: uuid(), kind: 'CHANGE', text_vi: 'x', owner_user_id: who }]) }, v())), ['decisions.2.owner_user_id:NOT_FOUND']);
});

test('I5 kỳ xem xét hai năm bắt đầu giữa quý: số liệu hồ sơ gồm đủ các quý, không bỏ quý đầu', () => {
  const x = seeded();
  const { env, tk } = x;
  const id = uuid();
  ok(tk.write('mreview.save', { review_id: id, period_from: '2024-11-15', period_to: '2026-11-11' }));
  const st = ok(tk.call('mreview.stats', { review_id: id })).data.stats.data.records;
  assert.equal(st.grain, 'QUARTER');
  assert.equal(st.cols[0], '2024-Q4');
  assert.equal(st.cols[st.cols.length - 1], '2026-Q4');
});

/* ---------------- Bản in ---------------- */

const parasOf = (el) => (el.kind === 'p' ? [el] : el.kind === 'table' ? el.rows.flatMap((r) => Array.from(r.cells).flatMap(parasOf)) : Array.from(el.children || []).flatMap(parasOf));
const lastDoc = (env) => [...env.drive._docs.values()].pop();

test('I6 PDF: chữ nghiêng của dòng chú thích, chữ đậm của tiêu đề không lan sang bảng, ô tóm tắt, khối ký phía sau', () => {
  const x = seeded();
  const { env, owner, tk } = x;
  const { aid } = program(x);
  const mid = uuid();
  ok(tk.write('mreview.save', { review_id: mid, period_from: '2026-01-01', period_to: '2026-11-11', decisions: [{ id: uuid(), kind: 'IMPROVE', text_vi: 'Đào tạo lại' }] }));
  const hint = env.g.lab_('rpt.sign_hint'), none = env.g.lab_('rpt.none');
  for (const [kind, filters] of [['CATALOG', {}], ['RECORDS', {}], ['COVERAGE', {}], ['AUDIT', { audit_id: aid, form: 'PLAN' }], ['MREVIEW', { review_id: mid }]]) {
    ok(owner.write('report.save', { report_run_id: uuid(), kind, filters, format: 'PDF' }));
    const lay = ok(owner.call('report.run', { kind, filters })).data.layout;
    const allow = [hint, none].concat(lay.notes, lay.sections.map((s) => s.note)).filter(Boolean);
    const d = lastDoc(env);
    const it = parasOf(d.body).filter((p) => p.st.ITALIC === true && p.text.trim() && !allow.includes(p.text)).map((p) => p.text);
    assert.deepEqual(Array.from(it), [], kind + ': chữ nghiêng lan');
    const nums = Array.from(d.body.children).filter((t) => t.kind === 'table' && t.rows[0].cells[0].children[0].text === '#')
      .flatMap((t) => Array.from(t.rows).slice(1).flatMap((r) => parasOf(r.cells[0]))).filter((p) => p.st.BOLD === true && p.text).map((p) => p.text);
    assert.deepEqual(Array.from(nums), [], kind + ': cột # đậm theo tiêu đề');
  }
});

test('I7 PDF hỏng giữa chừng (Google báo lỗi): tệp Docs tạm không nằm lại trên Drive; bấm tải lại thì được, cùng số', () => {
  const x = seeded();
  const { env, owner } = x;
  const keep = env.g.pdfSign_;
  env.g.pdfSign_ = () => { throw new Error('Service Documents failed'); };
  const id = uuid();
  const r = owner.write('report.save', { report_run_id: id, kind: 'CATALOG', filters: {}, format: 'PDF' });
  env.g.pdfSign_ = keep;
  assert.equal(r.ok, false);
  const left = [...env.drive._docs.keys()].filter((k) => !env.drive._files.get(k).trashed);
  assert.deepEqual(left, []);
  assert.equal(ok(owner.write('report.save', { report_run_id: id, kind: 'CATALOG', filters: {}, format: 'PDF' })).data.run.code, 'BC-2611-001');
});

test('I8 gửi lại vì mất phản hồi trong khi lượt đầu còn đang chạy: lượt sau trả đúng báo cáo đã lưu, không báo lỗi', () => {
  const x = seeded();
  const { env, owner } = x;
  const id = uuid();
  const p = { report_run_id: id, kind: 'CATALOG', filters: {}, format: 'XLSX' };
  const r = between(env, () => owner.write('report.save', p), () => ok(owner.write('report.save', p)));
  assert.equal(ok(r).data.run.code, 'BC-2611-001');
  env.g.dbReset_();
  assert.equal(env.rows('ReportRuns').length, 1);
});

test('I9 tải PDF trả kèm bố cục của bản đã lưu (app hiện đúng số liệu của số báo cáo vừa cấp)', () => {
  const x = seeded();
  const { owner } = x;
  const r = ok(owner.write('report.save', { report_run_id: uuid(), kind: 'CATALOG', filters: {}, format: 'PDF' })).data;
  assert.ok(r.layout, 'có layout');
  assert.ok(r.layout.meta_right.some((l) => l[1] === r.run.code));
});
