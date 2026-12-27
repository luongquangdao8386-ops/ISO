// Máy chủ giả có đủ mọi loại hồ sơ của app ISO, mỗi loại ở nhiều trạng thái, cùng tài khoản đủ vai trò — dùng chung cho test rà soát và
// các công cụ tools/review (mở mọi màn, bấm mọi nút, bắn dữ liệu lỗi). d4.10
import { freshServer, ownerClient, userClient, uuid, fakeJpegB64, fakePngB64, OWNER_CODE, OWNER_PIN } from './helpers.mjs';

export const NOW = '2026-11-12T08:10:00+07:00';
const PDF = (n = 2000) => { const b = Buffer.alloc(n, 32); Buffer.from('%PDF-1.4\n').copy(b); return b.toString('base64'); };
const ZIP = (n = 2000) => { const b = Buffer.alloc(n, 1); Buffer.from([0x50, 0x4b, 0x03, 0x04]).copy(b); return b.toString('base64'); };
const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Tài khoản thử: mã → {cấp, PIN, bộ phận, cờ} (PIN chỉ có trên máy chủ giả) */
export const WHO = {
  [OWNER_CODE]: { level: 4, pin: OWNER_PIN },
  TK2: { level: 2, pin: '583922', depts: 'ISO', secretary: true },
  SX3: { level: 3, pin: '583924', depts: 'SX' },
  SX2: { level: 2, pin: '583920', depts: 'SX' },
  CL2: { level: 2, pin: '583931', depts: 'CL', auditor: true },
  KD1: { level: 1, pin: '583926', depts: 'KD' }
};

/** {env, c: {mã: client đã nhập PIN}, id: {...}, item(mã), row(sheet, khóa, id), rv(sheet, khóa, id)} */
export function world({ now = NOW, scope = '' } = {}) {
  const env = freshServer({ now, scope });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const c = { [OWNER_CODE]: owner };
  for (const [code, u] of Object.entries(WHO)) if (code !== OWNER_CODE) c[code] = userClient(env, code, u.level, u.pin, { depts: u.depts, secretary: u.secretary, auditor: u.auditor });
  const pinAll = () => Object.entries(WHO).forEach(([code, u]) => c[code].pin(u.pin));
  pinAll();
  const { TK2: tk, SX3: sx3, SX2: sx2, CL2: cl2 } = c;
  const row = (sheet, k, id) => { env.g.dbReset_(); return env.rows(sheet).find((x) => x[k] === id); };
  const rv = (sheet, k, id) => row(sheet, k, id).record_version;
  const item = (code) => row('Items', 'code', code);
  const uid = (code) => row('Users', 'employee_code', code).user_id;
  const ok = (r, what) => { if (!r.ok) throw new Error(`${what}: ${JSON.stringify(r).slice(0, 500)}`); return r; };
  const W = (cl, action, p, ev = 0) => ok(cl.write(action, p, { expected_version: ev }), action);
  const id = {};

  // Thêm một biểu của bộ phận SX (bộ mẫu chỉ có ba) để mỗi trạng thái phiên bản có một biểu riêng
  W(tk, 'item.edit', { item_id: uuid(), code: 'BM-SX-02-02', kind: 'FORM', name_vi: 'Sổ giao ca sản xuất', name_zh: '生产交接班记录', dept_code: 'SX', group_key: 'SX-02', where: 'MANUAL', period_type: 'DAY' });

  /* Phiên bản: đang hiệu lực (thay bản cũ), chờ duyệt, đã duyệt chờ ban hành, bị trả lại, nháp thiếu PDF, đã hủy */
  const draft = (cl, code, extra = {}, pdf = true) => {
    const v = uuid();
    W(cl, 'version.save', { version_id: v, item_id: item(code).item_id, change_summary_vi: 'Sửa cột ghi ca', change_summary_zh: '修改班次栏', ...extra });
    if (pdf) W(cl, 'doc.upload', { document_id: uuid(), entity_type: 'VERSION', entity_id: v, kind: 'PDF', mime_type: 'application/pdf', file_name: code + '.pdf', content_b64: PDF() });
    return v;
  };
  const step = (cl, action, v, extra = {}) => W(cl, action, { version_id: v, ...extra }, rv('Versions', 'version_id', v));
  const issue = (author, code, extra) => { const v = draft(author, code, extra); step(author, 'version.submit', v); step(owner, 'version.approve', v, { note: 'Đồng ý' }); step(tk, 'version.issue', v); return v; };

  /* Phiếu đề nghị: chờ xem xét, chấp thuận (soạn theo phiếu), không chấp thuận, đề nghị ban hành mới đã chấp thuận */
  id.reqWait = uuid(); W(sx2, 'docreq.save', { request_id: id.reqWait, req_type: 'REVISE', item_id: item('BM-SX-02-03').item_id, reason_vi: 'Thiếu cột phế', content_vi: 'Thêm cột phế phẩm' });
  id.reqOk = uuid(); W(sx2, 'docreq.save', { request_id: id.reqOk, req_type: 'REVISE', item_id: item('BM-SX-02-01').item_id, reason_vi: 'Đổi ca', content_vi: 'Thêm cột ca' });
  W(sx3, 'docreq.approve', { request_id: id.reqOk, note: 'Làm đi' }, rv('DocRequests', 'request_id', id.reqOk));
  id.reqNo = uuid(); W(sx2, 'docreq.save', { request_id: id.reqNo, req_type: 'CANCEL', item_id: item('BM-SX-01-01').item_id, reason_vi: 'Không dùng nữa' });
  W(sx3, 'docreq.reject', { request_id: id.reqNo, note: 'Vẫn dùng', reason: 'Vẫn dùng' }, rv('DocRequests', 'request_id', id.reqNo));
  id.reqNew = uuid(); W(sx2, 'docreq.save', { request_id: id.reqNew, req_type: 'NEW', dept_code: 'SX', new_kind: 'FORM', title_vi: 'Sổ giao ca máy in', reason_vi: 'Chưa có sổ', content_vi: 'Lập sổ mới' });
  W(sx3, 'docreq.approve', { request_id: id.reqNew, note: '' }, rv('DocRequests', 'request_id', id.reqNew));

  /* Phân phối: phát bản cũ rồi ban hành bản mới → cần thu hồi; một dòng đã thu hồi */
  id.verOld = issue(sx2, 'BM-SX-02-01');
  id.dist = [uuid(), uuid(), uuid()];
  W(tk, 'dist.issue', { item_id: item('BM-SX-02-01').item_id, rows: [{ dist_id: id.dist[0], dept_code: 'SX', holder: 'Tổ in 1', copies: 2 }, { dist_id: id.dist[1], dept_code: 'CL', holder: 'QA', copies: 1 }, { dist_id: id.dist[2], dept_code: 'KD', holder: 'Kinh doanh', copies: 1 }] });
  id.verCur = issue(sx2, 'BM-SX-02-01', { request_id: id.reqOk });
  W(tk, 'dist.recall', { dist_ids: [id.dist[1]] });
  id.verReview = draft(sx2, 'BM-SX-02-02'); step(sx2, 'version.submit', id.verReview);
  id.verApproved = draft(sx2, 'BM-SX-02-03'); step(sx2, 'version.submit', id.verApproved); step(sx3, 'version.approve', id.verApproved);
  id.verReturned = draft(sx2, 'BM-SX-01-01'); step(sx2, 'version.submit', id.verReturned); step(sx3, 'version.return', id.verReturned, { reason: 'Thiếu cột' });
  id.verDraft = draft(tk, 'BM-ISO-03-01', {}, false);
  id.item = item('BM-SX-02-01').item_id;

  /* Hồ sơ: đã nộp có ảnh, bị trả lại, hồ sơ giấy */
  const rec = (cl, code, from, to, extra = {}) => { const r = uuid(); W(cl, 'record.submit', { record_id: r, item_id: item(code).item_id, period_from: from, period_to: to, pages: 1, note: 'Sổ ca', ...extra }); return r; };
  id.rec = rec(sx2, 'BM-SX-02-01', '2026-11-10', '2026-11-11');
  W(sx2, 'doc.upload', { document_id: uuid(), entity_type: 'RECORD', entity_id: id.rec, kind: 'PHOTO', page_no: 1, mime_type: 'image/jpeg', file_name: 't1.jpg', content_b64: fakeJpegB64() });
  id.recBack = rec(sx2, 'BM-SX-02-01', '2026-11-09', '2026-11-09');
  W(sx3, 'record.return', { record_id: id.recBack, reason: 'Ảnh mờ' }, rv('Records', 'record_id', id.recBack));

  /* Sản phẩm không phù hợp: chờ quyết định, đã quyết định (cần khắc phục), đã xong */
  const ncr = (extra = {}) => { const n = uuid(); W(sx2, 'ncr.save', { ncr_id: n, stage: 'PROCESS', dept_code: 'SX', found_date: '2026-11-10', product_text: 'Túi in', lot_text: 'L-11', qty_text: '500', problem_vi: 'Lệch màu', contain_vi: 'Treo thẻ đỏ', hold_place: 'Kệ cách ly', ...extra }); return n; };
  const decide = (n, extra = {}) => W(sx3, 'ncr.decide', { ncr_id: n, lines: [{ d: 'REWORK', qty: '300', note: 'In lại' }], need_capa: 'NO', decision_date: '2026-11-11', exec_due: '2026-11-14', ...extra }, rv('Ncrs', 'ncr_id', n));
  id.ncrOpen = ncr();
  id.ncrDecided = ncr(); decide(id.ncrDecided, { need_capa: 'YES' });
  id.ncrClosed = ncr(); decide(id.ncrClosed);
  W(sx2, 'ncr.close', { ncr_id: id.ncrClosed, done_date: '2026-11-12', result_vi: 'Đã in lại', recheck: 'PASS' }, rv('Ncrs', 'ncr_id', id.ncrClosed));

  /* Khắc phục: đang làm (hành động mở, xong), chờ kiểm tra hiệu lực, đã đóng, khiếu nại, SCAR, đã hủy */
  const capa = (cl, extra = {}) => { const k = uuid(); W(cl, 'capa.save', { capa_id: k, source: 'PROCESS', dept_code: 'SX', found_date: '2026-11-10', due_date: '2026-12-10', title_vi: 'Lệch màu', problem_vi: 'Lệch màu máy in 2', ...extra }); return k; };
  const act = (k, extra = {}) => { const a = uuid(); W(sx2, 'capa.action.save', { action_id: a, capa_id: k, content_vi: 'Thay trục mực', due_date: '2026-11-15', ...extra }); return a; };
  const doneAct = (a) => W(sx2, 'capa.action.done', { action_id: a, done_date: '2026-11-12', result_vi: 'Đã thay' }, rv('CapaActions', 'action_id', a));
  const cause = (k) => W(sx2, 'capa.save', { capa_id: k, cause_vi: 'Trục mòn' }, rv('Capas', 'capa_id', k));
  const complete = (k) => W(sx2, 'capa.complete', { capa_id: k, verify_due: '2026-11-12' }, rv('Capas', 'capa_id', k));
  id.capa = capa(sx2); id.act = act(id.capa); id.actDone = act(id.capa, { atype: 'PREVENTIVE' }); doneAct(id.actDone);
  id.capaVerify = capa(sx2); cause(id.capaVerify); doneAct(act(id.capaVerify)); complete(id.capaVerify);
  id.capaClosed = capa(sx2); cause(id.capaClosed); doneAct(act(id.capaClosed)); complete(id.capaClosed);
  W(owner, 'capa.verify', { capa_id: id.capaClosed, result: 'EFFECTIVE', note_vi: 'Đạt' }, rv('Capas', 'capa_id', id.capaClosed));
  id.complaint = capa(sx2, { source: 'COMPLAINT', party_name: 'Khách A', severity: 'MAJOR', problem_vi: 'Khách báo lệch màu' });
  id.scar = capa(owner, { source: 'SUPPLIER', dept_code: 'MH', party_name: 'NCC B', severity: 'MINOR', problem_vi: 'Mực sai mã' });
  id.capaCancelled = capa(sx2);
  W(owner, 'capa.cancel', { capa_id: id.capaCancelled, reason: 'Lập nhầm' }, rv('Capas', 'capa_id', id.capaCancelled));

  /* Đánh giá nội bộ: chương trình 2026 đã duyệt — một đợt đang đánh giá (có phát hiện), một đợt đã báo cáo, một đợt chưa chốt; chương trình 2027 nháp */
  const clauses = (std) => env.rows('Clauses').filter((x) => x.std === std && x.active !== false).map((x) => x.clause_id);
  id.prog = uuid(); W(tk, 'iaudit.program.save', { program_id: id.prog, year: 2026, stds: ['ISO9001', 'BRC'] });
  const all = clauses('ISO9001').concat(clauses('BRC'));
  id.audit = uuid(); id.auditDone = uuid(); id.auditPlan = uuid();
  W(tk, 'iaudit.save', { audit_id: id.audit, program_id: id.prog, dept_code: 'SX', plan_month: '2026-11', title_vi: 'Sản xuất', clauses: all });
  W(tk, 'iaudit.save', { audit_id: id.auditDone, program_id: id.prog, dept_code: 'SX', plan_month: '2026-11', title_vi: 'Kho màng', clauses: all.slice(0, 3) });
  W(tk, 'iaudit.save', { audit_id: id.auditPlan, program_id: id.prog, dept_code: 'KV', plan_month: '2026-12', title_vi: 'Kho vận', clauses: all.slice(3, 5) });
  W(tk, 'iaudit.program.submit', { program_id: id.prog }, rv('AuditPrograms', 'program_id', id.prog));
  W(owner, 'iaudit.program.approve', { program_id: id.prog }, rv('AuditPrograms', 'program_id', id.prog));
  const A = (cl, action, a, p = {}) => W(cl, action, { audit_id: a, ...p }, rv('Audits', 'audit_id', a));
  const run = (a, n) => {
    A(tk, 'iaudit.save', a, { audit_date: '2026-11-12', auditee_text: 'Trưởng bộ phận', team: [{ u: uid('CL2'), r: 'L' }, { n: 'Người ngoài', d: 'KV', r: 'M' }] });
    const q = Array.from({ length: n }, () => uuid());
    W(cl2, 'iaudit.check.add', { audit_id: a, lines: q.map((x, i) => ({ check_id: x, clause_id: i ? '' : all[0], question_vi: 'Câu hỏi ' + (i + 1) })) });
    A(cl2, 'iaudit.ready', a); A(cl2, 'iaudit.start', a);
    return q;
  };
  const record = (q, result) => W(cl2, 'iaudit.check.record', { check_id: q, result, evidence_vi: 'Thấy tận nơi' }, rv('AuditChecks', 'check_id', q));
  id.checks = run(id.audit, 3); record(id.checks[0], 'NC'); record(id.checks[1], 'C');
  id.finding = uuid(); W(cl2, 'iaudit.finding.save', { finding_id: id.finding, audit_id: id.audit, check_id: id.checks[0], ftype: 'MINOR', content_vi: 'Thiếu ghi ca' });
  const q2 = run(id.auditDone, 1); record(q2[0], 'NC');
  id.findingDone = uuid(); W(cl2, 'iaudit.finding.save', { finding_id: id.findingDone, audit_id: id.auditDone, check_id: q2[0], ftype: 'MAJOR', content_vi: 'Không có thẻ kho' });
  A(cl2, 'iaudit.report', id.auditDone, { summary_vi: 'Cơ bản phù hợp' });
  id.prog27 = uuid(); W(tk, 'iaudit.program.save', { program_id: id.prog27, year: 2027, stds: ['ISO9001'] });

  /* Xem xét lãnh đạo: đã họp (có quyết định), đang chuẩn bị */
  id.mrHeld = uuid(); id.decision = uuid();
  W(tk, 'mreview.save', { review_id: id.mrHeld, period_from: '2026-01-01', period_to: '2026-10-31', meeting_date: '2026-11-10', chair_name: 'Giám đốc', conclusion_vi: 'Hệ thống phù hợp', attendees_text: 'Các trưởng bộ phận',
    decisions: [{ id: id.decision, kind: 'IMPROVE', text_vi: 'Lắp cảm biến', owner_user_id: uid('SX2'), due: '2026-11-15' }, { id: uuid(), kind: 'RESOURCE', text_vi: 'Thêm thợ', owner_name: 'Nhân sự', due: '2026-11-01' }] });
  W(tk, 'mreview.hold', { review_id: id.mrHeld }, rv('MgmtReviews', 'review_id', id.mrHeld));
  id.mrDraft = uuid(); W(tk, 'mreview.save', { review_id: id.mrDraft, period_from: '2026-11-01', period_to: '2026-11-30', in_context_vi: 'Thị trường ổn định' });

  /* Kho tệp mẫu (một tệp đã thay), logo, báo cáo đã lưu, lô nhập chờ ghi, hồ sơ từ app khác */
  const tpl = (name, sheets) => { const t = uuid(); W(tk, 'tpl.upload', { tpl_id: t, document_id: uuid(), file_name: name, mime_type: XL, content_b64: ZIP(), sheets }); return t; };
  id.tplOld = tpl('BM-SX-02_cu.xlsx', [{ n: 'BM-SX-02-01', p: 'A4', o: 'P' }]);
  id.tpl = tpl('BM-SX-02_moi.xlsx', [{ n: 'BM-SX-02-01', p: 'A4', o: 'P' }, { n: 'BM-SX-02-01a', p: 'A3', o: 'L' }, { n: 'BM-SX-02-99', p: '', o: '' }]);
  W(owner, 'report.logo.set', { content_b64: fakePngB64(), mime_type: 'image/png' });
  id.report = uuid(); W(tk, 'report.save', { report_run_id: id.report, kind: 'CATALOG', filters: {}, format: 'XLSX' });
  id.batch = uuid();
  W(tk, 'import.preview', { import_batch_id: id.batch, file_name: 'danh-muc.xlsx', source_sha256: 'x', meta: null, part: { index: 0, count: 1 },
    rows: [{ row_number: 5, cells: { B: 'BM-SX-07-01', C: 'Biểu nhập thử\n试导入表', E: 'Sản xuất · 生产', F: '07. Nhóm thử · 试验组', T: '○' } }] });
  env.g.dbReset_();
  env.g.systemWrite_([{ sheet: 'Evidence', mode: 'insert', row: env.g.cNewSystem_({ evidence_id: uuid(), source: 'ME', form_code: 'BM-CĐ-04-01', item_id: (env.rows('Items').find((x) => x.where === 'ME') || {}).item_id || '', period_key: '2026-11', count: 3, last_date: '2026-11-10', synced_at: '2026-11-12T07:00:00+07:00' }) }]);
  env.g.dbReset_();
  pinAll();
  return { env, c, id, item, row, rv, uid, ok, W, pinAll };
}

/** Mọi màn của app với hồ sơ của world() (tools/review/clickall.mjs, test mở mọi màn) */
export function routes(w) {
  const { id } = w; const q = w.item('BM-SX-02-01');
  return ['/', '/menu', '/catalog', '/catalog?std=ISO9001&cl=8.7', '/item/new', `/item/${id.item}`, `/item/${id.item}/edit`, `/item/${w.item('BM-CĐ-04-03').item_id}`, '/versions', `/version/new/${w.item('BM-CL-01-01').item_id}`,
    `/version/${id.verOld}`, `/version/${id.verCur}`, `/version/${id.verReview}`, `/version/${id.verApproved}`, `/version/${id.verReturned}`, `/version/${id.verDraft}`, '/records', '/record/new', `/record/new?item=${id.item}`, `/record/${id.rec}`, `/record/${id.recBack}`,
    '/ready', '/coverage', '/coverage?std=BRC', '/requests', '/request/new', `/request/${id.reqWait}`, `/request/${id.reqOk}`, `/request/${id.reqNo}`, `/request/${id.reqNew}`, '/dist', `/dist/new/${id.item}`, '/labels', '/templates', '/templates/upload',
    '/capa', '/capa/new', '/capa/new?source=COMPLAINT', `/capa/${id.capa}`, `/capa/${id.capa}/edit`, `/capa/${id.capaVerify}`, `/capa/${id.capaClosed}`, `/capa/${id.complaint}`, `/capa/${id.scar}`, `/capa/${id.capaCancelled}`,
    '/ncr', '/ncr/new', `/ncr/${id.ncrOpen}`, `/ncr/${id.ncrOpen}/edit`, `/ncr/${id.ncrDecided}`, `/ncr/${id.ncrClosed}`, '/audits', '/audits/program/new', `/audits/program/${id.prog27}/edit`, `/audits/program/${id.prog}/edit`,
    `/audit/new?program=${id.prog27}`, `/audit/${id.audit}`, `/audit/${id.audit}/edit`, `/audit/${id.auditDone}`, `/audit/${id.auditPlan}`, `/audit/${id.auditPlan}/edit`, '/mreview', '/mreview/new', `/mreview/${id.mrHeld}`, `/mreview/${id.mrHeld}/edit`, `/mreview/${id.mrDraft}`, `/mreview/${id.mrDraft}/edit`,
    '/reports', '/reports?kind=CAPA', '/reports?kind=RECORDS', '/excel', `/excel/batch/${id.batch}`, '/links', '/account', '/account/drafts', '/admin/users', '/admin/depts', '/admin/status', '/admin/report-logo', '/admin/backgrounds', '/admin/backup', '/admin/audit', '/admin/sample', '/admin/mail', '/admin/reset',
    `/f/${q.qr_key}?r=01`, `/f/${q.qr_key}?r=03`];
}

/** Yêu cầu hợp lệ của mọi thao tác cần phiên, nhắm vào hồ sơ bộ phận Sản xuất: {thao tác: [payload, extra?]} */
export function requests(w) {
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
    'tpl.upload': [{ tpl_id: uuid(), document_id: uuid(), file_name: 'a.pdf', mime_type: 'application/pdf', content_b64: PDF(500) }],
    'tpl.edit': [{ tpl_id: id.tpl, note: 'sửa' }, ev('TplFiles', 'tpl_id', id.tpl)], 'tpl.delete': [{ tpl_id: id.tpl, reason: 'x' }, ev('TplFiles', 'tpl_id', id.tpl)],
    'version.save': [{ version_id: id.verReturned, change_summary_vi: 'Đổi' }, V(id.verReturned)], 'version.submit': [{ version_id: id.verReturned }, V(id.verReturned)],
    'version.approve': [{ version_id: id.verReview }, V(id.verReview)], 'version.return': [{ version_id: id.verReview, reason: 'x' }, V(id.verReview)],
    'version.issue': [{ version_id: id.verApproved }, V(id.verApproved)], 'version.cancel': [{ version_id: id.verReturned, reason: 'x' }, V(id.verReturned)],
    'item.issue': [{ item_ids: [it.item_id] }, ev('Items', 'item_id', it.item_id)],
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
