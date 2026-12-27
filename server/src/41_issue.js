/* 41_issue: đơn giản hóa (27/12/2026, người dùng: "app này chỉ là nơi lưu giữ giấy tờ để đối ứng với ISO").
 * 1) Ẩn / hiện chức năng (Settings modules_off): mục ẩn không hiện ở menu, ô, chi tiết biểu, việc chờ xử lý, báo cáo; Gmail không nhắc
 *    việc của mục đó. Chỉ ẩn: dữ liệu còn nguyên, máy chủ vẫn nhận thao tác, bật lại ở Quản trị → Ẩn / hiện chức năng.
 * 2) item.issue: ban hành thẳng biểu đã có mẫu (tệp trong Kho tệp mẫu, hoặc in từ app M&E / Checksheet) — không phải soạn phiên bản và
 *    tải PDF từng biểu; ban hành lần mới khi sửa mẫu; bỏ ban hành khi bấm nhầm. */

/* ---------------- Ẩn / hiện chức năng ---------------- */

/** Mục ẩn: chuẩn hóa "versions, capa" → theo thứ tự MODULE_KEYS_. Mục cần mục khác (MODULE_NEEDS_) thì ẩn theo. Mã lạ → VALIDATION_ERROR */
function normModulesOff_(s) {
  var off = {}, bad = false;
  String(s || '').split(/[,;\s]+/).forEach(function (x) {
    var k = x.trim().toLowerCase();
    if (!k) return;
    if (MODULE_KEYS_.indexOf(k) < 0) { bad = true; return; }
    off[k] = true;
  });
  if (bad) throw validationError_([fieldError_('modules_off', 'INVALID_VALUE')]);
  Object.keys(MODULE_NEEDS_).forEach(function (k) { if (off[MODULE_NEEDS_[k]]) off[k] = true; });
  return MODULE_KEYS_.filter(function (k) { return off[k]; }).join(',');
}

/** Mục đang hiện? Khóa không phải mục ẩn được → luôn hiện */
function moduleOn_(key) {
  return String(setting_('modules_off') || '').split(',').indexOf(key) < 0;
}

/** Loại thư nhắc thuộc mục nào (mục ẩn thì không nhắc) */
var MAIL_MODULE_ = {
  VERSION_WAIT: 'versions', CAPA_DUE: 'capa', CAPA_VERIFY: 'capa', CAPA_REPLY: 'capa', NCR_DECIDE: 'ncr', NCR_DUE: 'ncr', AUDIT_SOON: 'audits'
};
function mailKindOn_(kind) { return !MAIL_MODULE_[kind] || moduleOn_(MAIL_MODULE_[kind]); }

/* ---------------- Ban hành thẳng từ Kho tệp mẫu ---------------- */

var ISSUE_MAX_ITEMS_ = 100;

/** item_id → true: biểu có tệp mẫu trong Kho (ghép sheet ↔ biểu như app, kể cả chỉ sheet phụ) */
function tplItemIds_(items) {
  var have = {};
  if (!sheetExists_('TplFiles')) return have;
  var idx = evItemIndex_(items);
  readRows_('TplFiles').forEach(function (t) {
    if (t.state !== 'ACTIVE' || t.archived_at || (t.dept_code && !inScopeDept_(t.dept_code))) return;
    (Array.isArray(t.sheets_json) ? t.sheets_json : []).forEach(function (s) {
      var it = evMatchItem_(idx, s.n);
      if (it) have[it.item_id] = true;
    });
  });
  return have;
}

/** Biểu có mẫu để in — cùng cách tính "Có mẫu" của màn Kiểm tra ISO (js/readyx.js) */
function itemHasForm_(it, tplIds) { return !!tplIds[it.item_id] || it.where === 'ME' || it.where === 'CS'; }

/**
 * Vì sao biểu không ban hành thẳng được ('' = được). mode: 'issue' ○ ◐ → ●, hoặc ● nhập từ Excel chưa có tệp → gắn mẫu trong Kho;
 * 'next' ● → lần mới; 'undo' bỏ ban hành (chỉ biểu ban hành thẳng). Biểu ban hành bằng Phiên bản thì làm tiếp ở Phiên bản.
 */
function itemIssueBlock_(it, mode, tplIds, open) {
  if (!it || it.archived_at || !inScope_(it)) return 'ID_INVALID';
  if (it.status === 'NA') return 'ITEM_NA';
  if (open[it.item_id]) return 'VERSION_OPEN';
  if (it.current_version_id) return 'VERSION_OWNED';
  if (mode === 'undo') return it.status === 'ISSUED' && it.issued_source === 'TPL' ? '' : 'ISSUE_UNDO';
  if (!itemHasForm_(it, tplIds)) return 'TPL_NONE';
  if (mode === 'next') return it.status === 'ISSUED' ? '' : 'ITEM_NOT_ISSUED';
  return it.status === 'ISSUED' && !it.file_missing ? 'ITEM_ISSUED' : '';
}

/** Đọc payload item.issue: {ids, mode, issued_at, records_from, note} */
function itemIssueInput_(ctx) {
  var p = ctx.req.payload || {};
  var ids = Array.isArray(p.item_ids) ? p.item_ids : [];
  ids = ids.filter(function (x, i) { return ids.indexOf(x) === i; });
  if (!ids.length || ids.length > ISSUE_MAX_ITEMS_ || ids.some(function (x) { return !isUuidV4_(x); })) throw validationError_([fieldError_('item_ids', 'ID_INVALID')]);
  var mode = p.undo === true ? 'undo' : p.next === true ? 'next' : 'issue';
  if (mode !== 'issue' && ids.length > 1) throw validationError_([fieldError_('item_ids', 'INVALID_VALUE')]);
  var today = todayVN_();
  var errs = [];
  var at = p.issued_at ? String(p.issued_at) : today;
  if (!isDateStr_(at) || at > today) errs.push(fieldError_('issued_at', 'ISSUE_DATE'));
  var start = String(setting_('records_start_date') || '');
  var from = p.records_from ? String(p.records_from) : (start > at ? start : at);
  if (mode === 'issue' && !errs.length && (!isDateStr_(from) || from < at || from > addDaysIso_(today, 366))) errs.push(fieldError_('records_from', 'RECORDS_FROM'));
  if (errs.length) throw validationError_(errs);
  return { ids: ids, mode: mode, issued_at: at, records_from: from, note: reasonText_(p, 'note', mode !== 'issue', 300) };
}

/** Kiểm trước khi hỏi PIN: phải còn ít nhất một biểu ban hành được; chỉ một biểu thì báo rõ lý do */
function precheckItemIssue_(ctx) {
  if (!isSecretary_(ctx.user)) throw apiError_('FORBIDDEN');
  var inp = itemIssueInput_(ctx);
  var items = readRows_('Items');
  var byId = {};
  items.forEach(function (it) { byId[it.item_id] = it; });
  var tplIds = inp.mode === 'undo' ? {} : tplItemIds_(items);
  var open = openVersionItems_();
  var why = inp.ids.map(function (id) { return itemIssueBlock_(byId[id], inp.mode, tplIds, open); });
  if (why.every(Boolean)) throw validationError_([fieldError_('item_ids', why[0])]);
}

/**
 * item.issue {item_ids (≤ 100), issued_at?, records_from?, note?} (Thư ký ISO / cấp 4, PIN) — ban hành các biểu đã có mẫu: ○ ◐ → ●,
 * lần giữ như danh mục hoặc 01, hạn rà soát = ngày ban hành + doc_review_months, bắt đầu tính hồ sơ từ records_from. ● nhập từ Excel mà
 * chưa có tệp: chỉ bỏ cờ chưa có tệp, giữ lần, ngày ban hành và ngày bắt đầu tính. Biểu vừa đổi, không ban hành được nữa thì bỏ qua
 * (skipped: [{item_id, code, reason}]).
 * {item_ids: [một], next: true, issued_at, note} — sửa mẫu rồi ban hành lần mới (lần + 1). {item_ids: [một], undo: true, note} — bấm nhầm:
 * về ◐, thôi tính hồ sơ (hồ sơ đã nộp giữ nguyên).
 */
function itemIssue_(ctx) {
  var inp = itemIssueInput_(ctx);
  return executeWrite_(ctx, {
    entity_type: 'ITEM', entity_id: inp.ids[0],
    build: function () {
      var items = readRows_('Items');
      var byId = {};
      items.forEach(function (it) { byId[it.item_id] = it; });
      var tplIds = inp.mode === 'undo' ? {} : tplItemIds_(items);
      var open = openVersionItems_();
      var months = Number(setting_('doc_review_months') || 12);
      var startSet = String(setting_('records_start_date') || '');
      var writes = [], codes = [], skipped = [], last = null, before = null;
      inp.ids.forEach(function (id) {
        var cur = byId[id];
        var why = itemIssueBlock_(cur, inp.mode, tplIds, open);
        if (why) { skipped.push({ item_id: id, code: cur ? cur.code : '', reason: why }); return; }
        if (inp.ids.length === 1) assertVersion_(ctx, cur, 'ITEM', 'Items');
        var row = clone_(cur); delete row.__row;
        before = { status: cur.status, current_rev: cur.current_rev || '', issued_at: cur.issued_at || '', records_from: cur.records_from || '', issued_source: cur.issued_source || '' };
        if (inp.mode === 'undo') {
          row.status = 'DRAFTING';
          row.issued_at = ''; row.review_due = ''; row.records_from = ''; row.issued_source = '';
        } else {
          var was = cur.status === 'ISSUED';
          var keep = was && inp.mode === 'issue';
          if (keep) {
            row.records_from = recordsStart_(cur, startSet) || inp.records_from;
            row.issued_at = cur.issued_at || inp.issued_at;
            row.review_due = cur.review_due || addMonthsIso_(row.issued_at, months);
          } else {
            row.records_from = was ? recordsStart_(cur, startSet) || inp.issued_at : inp.records_from;
            row.issued_at = inp.issued_at;
            row.review_due = addMonthsIso_(inp.issued_at, months);
          }
          row.current_rev = inp.mode === 'next' ? nextRev_(cur, []) : cur.current_rev || '01';
          row.status = 'ISSUED';
          row.issued_source = 'TPL';
        }
        row.file_missing = false;
        cUpdate_(ctx, row);
        writes.push({ sheet: 'Items', mode: 'update', row: row, rowNum: cur.__row });
        codes.push(row.code);
        last = row;
      });
      if (!writes.length) throw validationError_([fieldError_('item_ids', skipped[0].reason)]);
      writes.sort(function (a, b) { return a.rowNum - b.rowNum; }); // dòng liền nhau ghi một lần
      var one = writes.length === 1;
      var result = { entity_type: 'ITEM', entity_id: last.item_id, record_version: last.record_version, mode: inp.mode, issued: codes.length, codes: codes, skipped: skipped };
      if (one) result.record = projectRow_(ctx, last);
      return {
        writes: writes, result: result, record_version: last.record_version,
        audit: {
          entity_type: 'ITEM', entity_id: one ? last.item_id : '', before_json: one ? before : null,
          after_json: one ? { mode: inp.mode, code: last.code, status: last.status, current_rev: last.current_rev, issued_at: last.issued_at, records_from: last.records_from }
            : { mode: inp.mode, n: codes.length, codes: codes, issued_at: inp.issued_at, records_from: inp.records_from, skipped: skipped.length },
          reason: inp.note
        }
      };
    }
  });
}
