// "Chờ bạn xử lý" (trang chủ) và số đỏ trên nút Trang chủ: tính từ dữ liệu đã đồng bộ trên máy.
// Phiên 1b: phiên bản chờ tôi duyệt, chờ ban hành, bị trả lại, nháp của tôi; biểu ● chưa có tệp; tài liệu sắp/quá hạn rà soát.
// Phiên 1c: hồ sơ của tôi bị trả lại (chưa nộp lại kỳ đó, trong 60 ngày).
// Phiên 1d: biểu có kỳ gần nhất quá hạn hồ sơ mà tôi nộp được; tài liệu tôi phụ trách sắp/quá hạn rà soát; thao tác gửi không được.
// Phiên 2d: phiếu đề nghị chờ tôi xem xét, phiếu đã chấp thuận chờ thực hiện (Thư ký ISO; người đề nghị soạn phiên bản theo phiếu),
// phiếu của tôi không được chấp thuận (30 ngày), bản in cần thu hồi (Thư ký ISO).
// Phiên 3a: hành động khắc phục của tôi đến hạn trong 7 ngày / quá hạn; phiếu chờ tôi kiểm tra hiệu lực (hạn trong 7 ngày / quá hạn);
// phiếu tôi phụ trách chưa có hành động đang mở (cần lập kế hoạch, hoặc đã xong hành động — gửi kiểm tra hiệu lực).
// Phiên 3c: sản phẩm không phù hợp chờ tôi quyết định xử lý; phiếu tôi phụ trách đang xử lý đến hạn trong 7 ngày / quá hạn; phiếu cần
// phiếu khắc phục mà chưa lập (tôi sửa được phiếu).
// Phiên 4a: chương trình đánh giá nội bộ chờ tôi duyệt / bị trả lại (Thư ký ISO); đợt đánh giá tôi tham gia trong 7 ngày tới, đang đánh giá;
// đợt đã đến tháng dự kiến mà chưa chốt kế hoạch (Thư ký ISO, trưởng đoàn).
// Phiên 4b: đợt đang đánh giá đã ghi đủ kết quả và phát hiện — chờ gửi báo cáo (Thư ký ISO, trưởng đoàn); phát hiện không phù hợp chưa có
// phiếu khắc phục (tôi lập phiếu được cho bộ phận được đánh giá); đợt đã báo cáo đủ điều kiện đóng (Thư ký ISO).
import { session } from './core.js';
import { recs, items, isSecretary, canApprove, versionEditable, reviewSoon, today, addDaysIso, canSeeRecords, canSubmitRecord, recordCheck,
  recordStatusMap, recordsOn, canDecideReq, distDue, distOverdue, canVerifyCapa, capaIsParty, canDecideNcr, canEditNcr,
  canApproveProgram, isAuditMember, canPlanAudit, canRecordAudit, canCreateCapa, findingIsNc, findingCapa, auditReportGaps, auditCloseGaps,
  canCloseAudit, mrDecisions, mrDecisionLate, modOn } from './data.js';
import { queueItems } from './sync.js';
import { covers } from './periods.js';

/** Hồ sơ của tôi bị trả lại mà chưa có hồ sơ nộp sau phủ cùng khoảng ngày (nộp lại rồi thì thôi nhắc); trả lại quá 60 ngày thì thôi */
function returnedRecords(all, uid, byId) {
  const cut = addDaysIso(today(), -60);
  return all.filter((r) => r.status === 'RETURNED' && r.submitted_by === uid && byId.has(r.item_id) && String(r.returned_at).slice(0, 10) >= cut &&
    !all.some((x) => x.item_id === r.item_id && x.status === 'SUBMITTED' && String(x.created_at) > String(r.created_at) && covers(x, { from: r.period_from, to: r.period_to })));
}

// Mục đang ẩn (d4.18): việc của mục đó không hiện, không đếm số đỏ
const MODULE_PARTS = {
  versions: ['review', 'issue', 'returned', 'drafts'], requests: ['req_review', 'req_todo', 'req_rejected'], dist: ['dist_due', 'dist_overdue'],
  capa: ['capa_acts', 'capa_verify', 'capa_owner', 'capa_reply'], ncr: ['ncr_decide', 'ncr_due', 'ncr_capa'],
  audits: ['aud_review', 'aud_returned', 'aud_soon', 'aud_doing', 'aud_plan', 'aud_report', 'aud_capa', 'aud_close'],
  mreview: ['mr_decisions', 'mr_late', 'mr_prepare']
};

/**
 * {review, issue, returned, drafts, nofile, to_issue, review_due, rec_returned, rec_late, send_problems, total} — mỗi phần là danh sách để màn
 * Phiên bản / Hồ sơ / Danh mục lọc theo. total (số đỏ trên nút Trang chủ): mỗi việc cụ thể đếm 1; "biểu ● chưa có tệp",
 * "sắp/quá hạn rà soát", "hồ sơ quá hạn" mỗi nhóm đếm 1; "biểu có mẫu chưa ban hành" (to_issue, d4.18) chỉ hiện, không đếm.
 */
export async function pendingFor() {
  const uid = session.user && session.user.user_id;
  const sec = isSecretary();
  const list = await items();
  const byId = new Map(list.map((x) => [x.item_id, x]));
  const vers = (await recs('VERSION')).filter((v) => byId.has(v.item_id));
  const it = (v) => byId.get(v.item_id);
  const out = {
    review: vers.filter((v) => v.state === 'IN_REVIEW' && canApprove(it(v), v)),
    issue: sec ? vers.filter((v) => v.state === 'APPROVED') : [],
    returned: vers.filter((v) => v.state === 'DRAFT' && v.returned_at && v.author_id === uid),
    drafts: vers.filter((v) => v.state === 'DRAFT' && !v.returned_at && (v.author_id === uid || (sec && v.vtype === 'ATTACH')) && versionEditable(it(v), v)),
    nofile: sec ? list.filter((x) => x.status === 'ISSUED' && x.file_missing && !vers.some((v) => v.item_id === x.item_id && v.state === 'DRAFT')) : [],
    review_due: list.filter((x) => (sec || (uid && x.owner_user_id === uid)) && reviewSoon(x, today()))
  };
  // Biểu đã có mẫu mà chưa ban hành (Thư ký ISO): ban hành một lần ở Kho tệp mẫu; biểu ● thiếu tệp mà Kho đã có mẫu thì tính ở đây
  out.to_issue = sec ? await (await import('./pages/issue.js')).issuable() : [];
  out.nofile = out.nofile.filter((x) => !out.to_issue.includes(x));
  out.rec_returned = returnedRecords(await recs('RECORD'), uid, byId);
  out.rec_late = [];
  if (canSeeRecords() && await recordsOn()) {
    const sm = await recordStatusMap();
    out.rec_late = list.filter((x) => sm.get(x.item_id) && sm.get(x.item_id).overdue && canSubmitRecord(x) && !recordCheck(x));
  }
  out.send_problems = (await queueItems().catch(() => [])).filter((o) => o.user_id === uid && o.dataset_epoch === session.epoch && (o.state === 'CONFLICT' || o.state === 'REJECTED'));
  const reqs = (await recs('DOCREQ')).filter((r) => !r.archived_at);
  const cut30 = addDaysIso(today(), -30);
  out.req_review = reqs.filter((r) => canDecideReq(r));
  out.req_todo = reqs.filter((r) => r.state === 'APPROVED' && (sec || (r.submitted_by === uid && r.req_type !== 'CANCEL' && !r.version_id)));
  out.req_rejected = reqs.filter((r) => r.state === 'REJECTED' && r.submitted_by === uid && String(r.decided_at).slice(0, 10) >= cut30);
  const dists = sec ? (await recs('DIST')).filter((d) => d.state === 'ACTIVE' && distDue(d, byId.get(d.item_id))) : [];
  out.dist_due = dists;
  out.dist_overdue = dists.filter((d) => distOverdue(d, byId.get(d.item_id)));
  const capas = (await recs('CAPA')).filter((c) => !c.archived_at);
  const capaActs = (await recs('CAPA_ACT')).filter((a) => !a.archived_at);
  const soon = addDaysIso(today(), 7);
  const openCapa = new Set(capas.filter((c) => c.state === 'OPEN').map((c) => c.capa_id));
  out.capa_acts = capaActs.filter((a) => a.state === 'OPEN' && a.owner_user_id === uid && openCapa.has(a.capa_id) && a.due_date && a.due_date <= soon);
  out.capa_verify = capas.filter((c) => c.state === 'VERIFYING' && canVerifyCapa(c) && (!c.verify_due || c.verify_due <= soon));
  out.capa_owner = capas.filter((c) => c.state === 'OPEN' && c.owner_user_id === uid && !capaActs.some((a) => a.capa_id === c.capa_id && a.state === 'OPEN'));
  // Khiếu nại / SCAR (3b) của tôi chưa phản hồi, hạn phản hồi trong 7 ngày hoặc đã quá
  out.capa_reply = capas.filter((c) => capaIsParty(c) && (c.state === 'OPEN' || c.state === 'VERIFYING') && c.owner_user_id === uid && !c.reply_date && c.reply_due && c.reply_due <= soon);
  // Sản phẩm không phù hợp (3c)
  const ncrs = (await recs('NCR')).filter((n) => !n.archived_at);
  const liveCapa = new Set(capas.filter((c) => c.state !== 'CANCELLED').map((c) => c.capa_id));
  out.ncr_decide = ncrs.filter((n) => n.state === 'OPEN' && canDecideNcr(n));
  out.ncr_due = ncrs.filter((n) => n.state === 'DECIDED' && n.owner_user_id === uid && n.exec_due && n.exec_due <= soon);
  out.ncr_capa = ncrs.filter((n) => n.state === 'DECIDED' && n.need_capa === 'YES' && !(n.capa_id && liveCapa.has(n.capa_id)) && canEditNcr(n));
  // Đánh giá nội bộ (4a)
  const progs = (await recs('AUD_PROG')).filter((x) => !x.archived_at);
  const approved = new Set(progs.filter((x) => x.state === 'APPROVED').map((x) => x.program_id));
  const audits = (await recs('AUDIT')).filter((a) => !a.archived_at);
  const t = today();
  out.aud_review = progs.filter((x) => x.state === 'IN_REVIEW' && canApproveProgram(x));
  out.aud_returned = sec ? progs.filter((x) => x.state === 'DRAFT' && x.return_reason) : [];
  out.aud_soon = audits.filter((a) => (a.state === 'PLANNED' || a.state === 'READY') && a.audit_date && a.audit_date >= t && a.audit_date <= soon && (isAuditMember(a) || canPlanAudit(a)));
  // Phát hiện, báo cáo, đóng đợt (4b)
  const fnd = (await recs('AUD_FND')).filter((f) => !f.archived_at);
  const fndOf = (id) => fnd.filter((f) => f.audit_id === id);
  const chkAll = (await recs('AUD_CHK')).filter((c) => !c.archived_at);
  const capaMap = new Map(capas.map((c) => [c.capa_id, c]));
  const doing = audits.filter((a) => a.state === 'IN_PROGRESS' && canRecordAudit(a));
  out.aud_report = doing.filter((a) => {
    if (!canPlanAudit(a)) return false;
    const ch = chkAll.filter((c) => c.audit_id === a.audit_id);
    const g = auditReportGaps(ch, fndOf(a.audit_id));
    return ch.length > 0 && !g.unrecorded.length && !g.missing.length;
  });
  out.aud_doing = doing.filter((a) => !out.aud_report.includes(a));
  const reported = audits.filter((a) => a.state === 'REPORTED');
  out.aud_capa = reported.filter((a) => canCreateCapa(a.dept_code)).flatMap((a) => fndOf(a.audit_id).filter((f) => findingIsNc(f) && !findingCapa(f, capaMap)));
  out.aud_close = canCloseAudit() ? reported.filter((a) => { const g = auditCloseGaps(fndOf(a.audit_id), capaMap); return !g.noCapa.length && !g.open.length; }) : [];
  out.aud_plan = audits.filter((a) => a.state === 'PLANNED' && approved.has(a.program_id) && canPlanAudit(a) && !(a.audit_date && a.audit_date >= t) && String(a.plan_month) <= t.slice(0, 7));
  // Xem xét lãnh đạo (4c): quyết định tôi phụ trách đến hạn trong 7 ngày / quá hạn; quyết định quá hạn của người khác, cuộc xem xét sắp họp /
  // đã qua ngày họp mà chưa ghi Đã họp (Thư ký ISO)
  const mrs = (await recs('MREVIEW')).filter((r) => !r.archived_at);
  const held = mrs.filter((r) => r.state === 'HELD');
  const decOf = (pred) => held.flatMap((r) => mrDecisions(r).filter((d) => (d.state || 'OPEN') === 'OPEN' && pred(d)).map((d) => ({ ...d, review_id: r.review_id, code: r.code })));
  out.mr_decisions = decOf((d) => d.owner_user_id === uid && (!d.due || d.due <= soon));
  out.mr_late = sec ? decOf((d) => d.owner_user_id !== uid && mrDecisionLate(d)) : [];
  out.mr_prepare = sec ? mrs.filter((r) => r.state === 'DRAFT' && r.meeting_date && r.meeting_date <= soon) : [];
  Object.keys(MODULE_PARTS).forEach((m) => { if (!modOn(m)) MODULE_PARTS[m].forEach((k) => { out[k] = []; }); });
  out.total = out.mr_decisions.length + out.mr_late.length + out.mr_prepare.length + out.aud_review.length + out.aud_returned.length + out.aud_soon.length + out.aud_doing.length + out.aud_plan.length +
    out.aud_report.length + out.aud_capa.length + out.aud_close.length +
    out.ncr_decide.length + out.ncr_due.length + out.ncr_capa.length + out.review.length + out.issue.length + out.returned.length + out.rec_returned.length + out.send_problems.length +
    out.req_review.length + out.req_todo.length + out.req_rejected.length + out.capa_acts.length + out.capa_verify.length + out.capa_owner.length + out.capa_reply.length +
    (out.nofile.length ? 1 : 0) + (out.review_due.length ? 1 : 0) + (out.rec_late.length ? 1 : 0) + (out.dist_due.length ? 1 : 0);
  return out;
}
