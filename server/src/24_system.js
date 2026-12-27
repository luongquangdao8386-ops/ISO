/* 24_system: nhật ký thao tác, cấu hình, trạng thái hệ thống (lấy từ M&E qua Checksheet) */

/* ---------------- Nhật ký thao tác ---------------- */

function projectAudit_(ctx, a, dir) {
  var o = {
    audit_id: a.audit_id, occurred_at: a.occurred_at, user_id: a.user_id, action: a.action, entity_type: a.entity_type, entity_id: a.entity_id,
    before_json: a.before_json || null, after_json: a.after_json || null, reason: a.reason || '', operation_id: a.operation_id || '',
    auth_basis: a.auth_basis || ''
  };
  var u = dir[a.user_id];
  o.user_name = u ? u.employee_code + ' · ' + u.display_name : a.user_id;
  return o;
}

/** audit.own: nhật ký thao tác và trạng thái đồng bộ (Operations) của chính mình */
function auditOwn_(ctx) {
  var uid = ctx.user.user_id;
  var dir = userDirectory_();
  // Nhật ký ghi nối đuôi theo thời gian: chỉ đọc các dòng cuối của người này, không đọc mọi dòng từ trước tới nay (d4.15)
  var lastOf = function (name, n) { return readRowsByNums_(name, findRowNums_(name, 'user_id', uid).slice(-n)); };
  var logs = lastOf('AuditLogs', 200).sort(function (a, b) { return String(b.occurred_at).localeCompare(String(a.occurred_at)); })
    .map(function (a) { return projectAudit_(ctx, a, dir); });
  var ops = lastOf('Operations', 100).sort(function (a, b) { return String(b.received_at).localeCompare(String(a.received_at)); })
    .map(function (o) {
      return { operation_id: o.operation_id, action: o.action, entity_type: o.entity_type, entity_id: o.entity_id, state: o.state, result_code: o.result_code, received_at: o.received_at, committed_at: o.committed_at };
    });
  return { items: logs, operations: ops };
}

var ADMIN_ACTION_PREFIX_ = ['user.', 'auth.', 'session.', 'pin.', 'settings.', 'system.', 'backup.', 'dept.', 'report.logo', 'sample.', 'mail.', 'bg.set', 'link.', 'admin.'];

/**
 * Người có bộ phận phụ trách: chỉ thấy việc trên hồ sơ mình xem được (đúng quy tắc đồng bộ, syncProject_) và việc mình làm (d4.14; trước đó thấy
 * tên khách hàng, lý do trả lại… của bộ phận khác). null = thấy hết. Loại hồ sơ không có trong bảng đồng bộ (lô Excel, báo cáo người khác): ẩn.
 */
function auditDeptFilter_(ctx) {
  if (seesAllDepts_(ctx.user)) return null;
  var ents = {}, maps = {}, seen = {};
  syncEntities_().forEach(function (e) { ents[e.type] = e; });
  var rowsOf = function (sheet) {
    if (!maps[sheet]) {
      var m = maps[sheet] = { rows: readRows_(sheet), by: {} };
      var k = sheetSchema_(sheet).key;
      m.rows.forEach(function (r) { m.by[r[k]] = r; });
    }
    return maps[sheet];
  };
  var aux = { tc: { rows: function (sheet) { return rowsOf(sheet).rows; } } };
  var sees = function (type, id) {
    var ent = own_(ents, String(type || ''));
    if (!ent || !id) return false;
    var key = type + '|' + id;
    if (seen[key] === undefined) {
      var row = own_(rowsOf(ent.sheet).by, String(id));
      // Phân phối ghi theo biểu (dist.issue) hoặc theo dòng (dist.recall, dist.edit)
      seen[key] = row ? !!syncProject_(ctx, ent, row, aux) : type === 'DIST' && canSeeRecords_(ctx.user, own_(rowsOf('Items').by, String(id)));
    }
    return seen[key];
  };
  return function (a) {
    if (a.user_id === ctx.user.user_id) return true;
    if (a.entity_type !== 'DOCUMENT') return sees(a.entity_type, a.entity_id);
    var j = a.after_json || {};
    return sees(j.entity_type, j.entity_id);
  };
}

var AUDIT_CHUNK_ = 1000;

/** audit.view {entity_id?, user_id?, action?, from?, to?, limit?}: Trưởng bộ phận, Quản trị (Trưởng bộ phận không xem thao tác quản trị; người có bộ phận
 *  phụ trách chỉ xem việc của hồ sơ mình thấy) */
function auditView_(ctx) {
  var p = ctx.req.payload || {};
  var lvl = Number(ctx.user.role_level);
  var dir = userDirectory_();
  var limit = Math.min(500, Number(p.limit) || 200);
  var from = p.from && isDateStr_(p.from) ? p.from : '', to = p.to && isDateStr_(p.to) ? p.to : '';
  var visible = auditDeptFilter_(ctx);
  var items = [];
  // Đọc từ cuối bảng lên theo từng khúc (nhật ký chỉ thêm vào cuối): đủ số dòng hoặc qua ngày "từ" thì dừng, không đọc cả bảng (d4.15)
  var sheet = sh_('AuditLogs'), last = sheet.getLastRow(), h = hdr_('AuditLogs');
  for (var end = last, older = false; end >= 2 && items.length < limit && !older; end -= AUDIT_CHUNK_) {
    var start = Math.max(2, end - AUDIT_CHUNK_ + 1);
    var vals = sheet.getRange(start, 1, end - start + 1, h.cols.length).getValues();
    for (var i = vals.length - 1; i >= 0 && items.length < limit; i--) {
      if (vals[i][0] === '' || vals[i][0] === null) continue;
      var a = rowToObj_('AuditLogs', h, vals[i], start + i);
      var day = String(a.occurred_at).slice(0, 10);
      if (from && day < from) { older = true; break; }
      var act = String(a.action || '');
      if (lvl < 4 && ADMIN_ACTION_PREFIX_.some(function (x) { return act.indexOf(x) === 0; })) continue;
      if (p.entity_id && a.entity_id !== p.entity_id) continue;
      if (p.user_id && a.user_id !== p.user_id) continue;
      if (p.action && act.indexOf(p.action) !== 0) continue;
      if (to && day > to) continue;
      if (visible && !visible(a)) continue;
      items.push(projectAudit_(ctx, a, dir));
    }
  }
  items.sort(function (x, y) { return String(y.occurred_at).localeCompare(String(x.occurred_at)); });
  return { items: items, more: items.length >= limit };
}

/* ---------------- Cấu hình ---------------- */

/** Khóa không sửa trong màn Cấu hình (logo sửa ở màn riêng) */
var SETTINGS_READONLY_ = { report_logo_file_id: 1, report_logo_rev: 1, bg_login_file_id: 1, bg_login_rev: 1, bg_home_file_id: 1, bg_home_rev: 1,
  bg_login_video_file_id: 1, bg_login_video_poster_id: 1, bg_login_video_rev: 1, backup_mirror_email: 1, evidence_sources: 1, gmail_enabled: 1, email_hour: 1 };
/** Cài đặt là mã biểu in trên phiếu / sổ (viết hoa, bỏ dấu cách, đúng dạng mã biểu) */
var FORM_CODE_SETTINGS_ = ['capa_form_code', 'capa_log_form_code', 'complaint_form_code', 'd8_form_code', 'scar_form_code', 'ncr_form_code', 'ncr_log_form_code', 'ncr_decision_form_code',
  'audit_program_form_code', 'audit_plan_form_code', 'audit_checklist_form_code', 'audit_report_form_code', 'mreview_form_code'];

var SETTINGS_BOUNDS_ = {
  session_days: [1, 90], session_warn_days: [0, 30], change_pin_session_minutes: [5, 60], reauth_window_minutes: [1, 30], temp_pin_hours: [1, 168],
  max_sessions_per_user: [1, 50], login_fail_limit: [3, 20], login_fail_window_minutes: [1, 120], login_lock_minutes: [1, 1440],
  login_global_fail_limit: [5, 1000], login_global_window_minutes: [1, 120], login_global_pause_minutes: [1, 1440], auth_attempts_retention_days: [7, 3650],
  offline_unlock_attempts: [3, 20], offline_lock_minutes: [1, 1440], offline_max_lockouts: [1, 10], offline_pbkdf2_iterations: [150000, 2000000],
  offline_probe_seconds: [3, 30], mt_chunk_chars: [200, 5000], mt_max_fields_per_request: [1, 100], mt_sync_budget_seconds: [1, 20], mt_daily_budget: [0, 100000],
  client_timeout_seconds: [10, 60], client_long_timeout_seconds: [20, 300],
  sync_page_size: [100, 2000], doc_max_bytes: [1048576, 52428800], doc_mobile_upload_max_bytes: [1048576, 52428800],
  photo_max_edge_px: [640, 4096], photo_jpeg_quality: [0.5, 0.95], photo_thumb_edge_px: [120, 1024], backup_hour: [0, 23], backup_keep_count: [2, 52],
  doc_review_months: [1, 60], record_grace_days: [0, 60], version_wait_days: [1, 30], mail_quota_reserve: [0, 90], capa_verify_days: [0, 365], capa_reply_days: [1, 90],
  ncr_decide_days: [0, 30], ncr_exec_days: [0, 365], audit_notice_days: [1, 30]
};
var SETTINGS_ENUMS_ = {
  backup_weekday: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
};

function settingsList_() {
  var s = settings_();
  return SETTINGS_DEFAULTS.filter(function (d) { return d[4] <= RELEASED_DOT; }).map(function (d) {
    return {
      key: d[0], type: d[1], value: s[d[0]], default_value: d[2], client: !!d[3], description_vi: d[5], description_zh: d[6],
      readonly: !!SETTINGS_READONLY_[d[0]], bounds: SETTINGS_BOUNDS_[d[0]] || null, options: SETTINGS_ENUMS_[d[0]] || null
    };
  });
}

/** Chuẩn hóa và kiểm một giá trị Settings; ném VALIDATION_ERROR */
function parseSettingInput_(def, v) {
  var key = def[0], type = def[1];
  var bad = function () { return validationError_([fieldError_(key, 'INVALID_VALUE')]); };
  if (type === 'INT' || type === 'NUMBER') {
    var n = Number(v);
    if (v === '' || v === null || !isFinite(n) || (type === 'INT' && Math.floor(n) !== n)) throw bad();
    var b = SETTINGS_BOUNDS_[key];
    if (b && (n < b[0] || n > b[1])) throw bad();
    return n;
  }
  if (type === 'BOOL') { if (typeof v !== 'boolean') throw bad(); return v; }
  if (type === 'ENUM') { if ((SETTINGS_ENUMS_[key] || []).indexOf(v) < 0) throw bad(); return v; }
  if (type === 'JSON') {
    var arr;
    try { arr = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { throw bad(); }
    if (!Array.isArray(arr)) throw bad();
    // Ngày lễ, nghỉ Tết (d4.17): [{d: 'YYYY-MM-DD', t: 'HOLIDAY' | 'TET'}], tối đa 400 ngày, mỗi ngày một lần, sắp theo ngày
    if (key === 'off_dates_json') {
      if (arr.length > 400) throw bad();
      var seenD = {};
      return arr.map(function (o) {
        o = o || {};
        var d = String(o.d || ''), t = String(o.t || '');
        if (!isDateStr_(d) || OFF_DATE_KINDS_.indexOf(t) < 0 || seenD[d]) throw bad();
        seenD[d] = true;
        return { d: d, t: t };
      }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    }
    return arr;
  }
  var s = trimStr_(v);
  if (key === 'app_base_url' && s && !/^https:\/\/[^\s]+\/$/.test(s)) throw bad();
  // Cao hơn bản đang chạy thì mọi máy, kể cả máy Quản trị, bị chặn và không vào được để sửa lại
  if (key === 'min_client_version' && (!appVersionParts_(s) || cmpAppVersion_(s, SERVER_VERSION) > 0)) throw bad();
  if (key === 'records_start_date' && s && !isDateStr_(s)) throw bad();
  if (key === 'scope_depts') return normScopeDepts_(s);
  if (key === 'modules_off') return normModulesOff_(s);
  // Ngày nghỉ hằng tuần: "7" (Chủ nhật), "6,7"… hoặc trống; nghỉ cả 7 ngày thì không biểu nào còn hạn nộp → không nhận
  if (key === 'off_weekdays') {
    var wds = s ? s.split(',').map(function (x) { return x.trim(); }) : [];
    if (wds.some(function (x) { return !/^[1-7]$/.test(x); })) throw bad();
    wds = wds.filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
    if (wds.length > 6) throw bad();
    return wds.join(',');
  }
  if (FORM_CODE_SETTINGS_.indexOf(key) >= 0 && s && !ITEM_CODE_RE_.test(s.toUpperCase().replace(/\s+/g, ''))) throw bad();
  if (FORM_CODE_SETTINGS_.indexOf(key) >= 0) return s.toUpperCase().replace(/\s+/g, '');
  if (s.length > 500) throw bad();
  return s;
}

function writeSetting_(key, value, by) {
  var def = SETTINGS_DEFAULTS.filter(function (d) { return d[0] === key; })[0];
  var cell = def[1] === 'JSON' ? JSON.stringify(value) : (def[1] === 'BOOL' ? (value ? 'true' : 'false') : String(value));
  var rn = findRowNums_('Settings', 'setting_key', key)[0];
  var nowIso = isoVN_(now_());
  // Cài đặt gửi xuống app nằm trong bootstrap: tăng mốc để app tải lại
  var st = readState_();
  var rev = Number(stateGet_(st, 'sync_revision', 0)) + 1;
  try {
    commitRows_(st, { settings_rev: ['INT', rev], 'table_rev.Settings': ['INT', rev], sync_revision: ['INT', rev] }, by, function () {
      if (rn) writeCells_('Settings', rn, { value: cell, updated_at: nowIso, updated_by: by });
      else insertRows_('Settings', [Object.assign(settingRow_(def), { value: cell, updated_by: by })]);
    });
  } finally {
    cache_().remove('cfg:settings');
    DB_.settings = null;
  }
}

/** Giá trị cài đặt đọc thẳng từ sheet (không qua đệm); không đọc được thì trả null */
function settingCell_(key) {
  try { var r = findOne_('Settings', 'setting_key', key); return r ? String(r.value || '') : ''; } catch (e) { return null; }
}

/** settings.edit {changes: {key: value}, reason} — Quản trị, PIN */
function settingsEdit_(ctx) {
  var p = ctx.req.payload || {};
  var changes = p.changes && typeof p.changes === 'object' ? p.changes : null;
  if (!changes || !Object.keys(changes).length) throw validationError_([fieldError_('changes', 'REQUIRED')]);
  var parsed = {};
  var errs = [];
  Object.keys(changes).forEach(function (k) {
    var def = SETTINGS_DEFAULTS.filter(function (d) { return d[0] === k; })[0];
    if (!def || def[4] > RELEASED_DOT || SETTINGS_READONLY_[k]) { errs.push(fieldError_(k, 'INVALID_VALUE')); return; }
    try { parsed[k] = parseSettingInput_(def, changes[k]); } catch (e) { errs.push(e && e.apiErrors && e.apiErrors[0] ? e.apiErrors[0] : fieldError_(k, 'INVALID_VALUE')); }
  });
  if (parsed.client_long_timeout_seconds !== undefined || parsed.client_timeout_seconds !== undefined) {
    var shortT = parsed.client_timeout_seconds !== undefined ? parsed.client_timeout_seconds : setting_('client_timeout_seconds');
    var longT = parsed.client_long_timeout_seconds !== undefined ? parsed.client_long_timeout_seconds : setting_('client_long_timeout_seconds');
    if (longT < shortT) errs.push(fieldError_('client_long_timeout_seconds', 'INVALID_VALUE'));
  }
  if (errs.length) throw validationError_(errs);
  var before = {};
  Object.keys(parsed).forEach(function (k) { before[k] = setting_(k); });
  withWriteLock_(function () {
    Object.keys(parsed).forEach(function (k) { writeSetting_(k, parsed[k], ctx.user.user_id); });
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'settings.edit', entity_type: 'SETTINGS', entity_id: Object.keys(parsed).join(','),
      before_json: before, after_json: parsed, operation_id: ctx.req.operation_id || '', reason: trimStr_(p.reason).slice(0, 300), auth_basis: authBasis_(ctx) });
  });
  cache_().remove('cfg:settings');
  DB_.settings = null;
  if (['backup_weekday', 'backup_hour'].some(function (k) { return parsed[k] !== undefined && parsed[k] !== before[k]; })) {
    try { installTriggers(); } catch (e) { console.warn('installTriggers ' + (e && e.message)); }
  }
  return { settings: settingsList_() };
}

/* ---------------- Trạng thái hệ thống (healthCheck) ---------------- */

/** Ghi thời gian chạy trigger (24 giờ gần nhất) để healthCheck báo tổng phút */
function recordTriggerRun_(fn, startMs) {
  try {
    var now = Date.now();
    var list = JSON.parse(prop_('TRIGGER_RUNS') || '[]').filter(function (r) { return now - r.s < 86400000; });
    list.push({ f: fn, s: startMs, ms: now - startMs });
    setProp_('TRIGGER_RUNS', JSON.stringify(list.slice(-80)));
  } catch (e) { /* không chặn trigger */ }
}

var TEMP_PROP_KEYS_ = ['SETUP_OWNER_CODE', 'SETUP_OWNER_NAME', 'SETUP_OWNER_TEMP_PIN', 'OWNER_RESET_TEMP_PIN'];
var TEST_PROP_KEYS_ = ['TEST_TODAY', 'TEST_SESSION_SECONDS', 'TEST_MT_FAIL'];

/** Kết quả kiểm tra: [{key, status: 'OK'|'WARN', value, note}] */
function healthRows_() {
  var rows = [];
  var add = function (key, ok, value, note) { rows.push({ key: key, status: ok ? 'OK' : 'WARN', value: value === undefined ? '' : value, note: note || '' }); };
  dbReset_();
  var st = readState_();
  var props = sysProps_();
  add('schema_version', String(stateGet_(st, 'schema_version', '')) === SCHEMA_VERSION, stateGet_(st, 'schema_version', ''), SCHEMA_VERSION);
  add('server_version', true, SERVER_VERSION);
  add('dataset_epoch', !!props.dataset_epoch, String(props.dataset_epoch || '').slice(0, 8));
  add('env', true, envName_());
  var leftover = TEMP_PROP_KEYS_.concat(isTestEnv_() ? [] : TEST_PROP_KEYS_).filter(function (k) { return prop_(k) !== null && prop_(k) !== ''; });
  add('temp_props', !leftover.length, leftover.join(', '), leftover.length ? 'Xóa ở Cài đặt dự án → Thuộc tính tập lệnh' : '');
  add('maintenance', !props.maintenance_mode, props.maintenance_mode ? 'ON' : 'OFF');
  var trig = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  var missing = TRIGGER_FUNCS_.filter(function (f) { return trig.indexOf(f) < 0; });
  add('triggers', !missing.length, trig.join(', '), missing.length ? 'Thiếu: ' + missing.join(', ') + ' — chạy installTriggers' : '');
  var runs = [];
  try { runs = JSON.parse(prop_('TRIGGER_RUNS') || '[]'); } catch (e) { runs = []; }
  var minutes = Math.round(runs.filter(function (r) { return Date.now() - r.s < 86400000; }).reduce(function (s, r) { return s + r.ms; }, 0) / 600) / 100;
  add('trigger_minutes_24h', minutes < 90, minutes);
  var allItems = readRows_('Items').filter(function (it) { return !it.archived_at; });
  var items = allItems.filter(inScope_);
  var scope = scopeDepts_();
  // Phạm vi áp dụng (2e): biểu ngoài phạm vi ẩn với mọi người (không xóa)
  add('scope', true, scope.length ? scope.join(', ') : 'Toàn công ty',
    (scope.length ? items.length + ' biểu trong phạm vi · ' + (allItems.length - items.length) + ' biểu ngoài phạm vi (ẩn, không xóa)' : '') +
    (scope.length ? ' — đổi ở Tài khoản → Quản trị → Bộ phận → Phạm vi áp dụng' : ''));
  add('items', items.length > 0, items.length, items.length ? '' : 'Excel → Nhập file Excel tổng');
  var cls = readRows_('Clauses').filter(function (c) { return c.active; });
  var cov = coverageCounts_(items, cls);
  var bs = cov.by_std;
  var noCl = CLAUSE_STDS_.filter(function (x) { return !bs[x].total; });
  add('clauses', !noCl.length, CLAUSE_STDS_.map(function (x) { return STD_SHORT_[x] + ': ' + bs[x].total; }).join(' · '),
    noCl.length ? (noCl.some(function (x) { return x === 'ISO9001' || x === 'BRC'; }) ? 'Nhập file Excel tổng (sheet Phủ ISO 9001, Phủ BRCGS)' : 'Chạy migrateSchema để nạp điều khoản ' +
      noCl.map(function (x) { return STD_SHORT_[x]; }).join(', ')) : '');
  add('coverage', !cov.missing, CLAUSE_STDS_.filter(function (x) { return bs[x].total; }).map(function (x) {
    return STD_SHORT_[x] + ': ' + bs[x].covered + '/' + bs[x].total + (x === 'BRC' ? ' chủ đề có biểu' : ' điều khoản có biểu · bắt buộc chưa có biểu ' + bs[x].missing);
  }).join(' · '), cov.missing ? 'Phủ điều khoản → Thiếu biểu – bắt buộc: ' + ISO_STDS_.filter(function (x) { return bs[x].missing; }).map(function (x) {
    return STD_SHORT_[x] + ' ' + bs[x].missing_keys.join(', ');
  }).join(' · ') : '');
  var th = tplHealth_(items);
  add('templates', th.ok, th.value, th.note);
  var heads = readRows_('Depts').filter(function (d) { return d.active && inScopeDept_(d.dept_code); });
  var noHead = heads.filter(function (d) { return !d.head_user_id; }).map(function (d) { return d.dept_code; });
  // Không có trưởng bộ phận thì Quản trị (cấp 4) duyệt thay — không coi là lỗi khi có Quản trị đang hoạt động
  var admins = readRows_('Users').filter(function (u) { return u.active && Number(u.role_level) === 4; }).length;
  add('dept_heads', !noHead.length || admins > 0, (heads.length - noHead.length) + ' / ' + heads.length,
    noHead.length ? 'Chưa có trưởng bộ phận: ' + noHead.join(', ') + (admins ? ' — Quản trị duyệt thay' : '') : '');
  if (sheetExists_('Versions')) {
    var inV = {};
    items.forEach(function (it) { inV[it.item_id] = true; });
    var vs = readRows_('Versions').filter(function (v) { return inV[v.item_id]; });
    var cnt = function (st) { return vs.filter(function (v) { return v.state === st; }).length; };
    add('versions', true, 'Nháp ' + cnt('DRAFT') + ' · Chờ duyệt ' + cnt('IN_REVIEW') + ' · Chờ ban hành ' + cnt('APPROVED') + ' · Đang hiệu lực ' + cnt('ISSUED'));
  } else {
    add('versions', false, 'Thiếu sheet Versions', 'Chạy migrateSchema');
  }
  if (sheetExists_('Records')) {
    var inR = {};
    items.forEach(function (it) { inR[it.item_id] = true; });
    var rs = readCols_('Records', ['item_id', 'status', 'pages', 'files_json', 'archived_at']).filter(function (r) { return !r.archived_at && inR[r.item_id]; });
    var rcnt = function (x) { return rs.filter(function (r) { return r.status === x; }).length; };
    var all = recordStatusAll_();
    var inIds = {};
    items.forEach(function (it) { inIds[it.item_id] = true; });
    var od = Object.keys(all.items).filter(function (k) { return inIds[k] && all.items[k][6] === 'L'; }).length;
    var missingFiles = rs.filter(function (r) { return r.status === 'SUBMITTED' && (r.files_json || []).length < Number(r.pages || 0); }).length;
    add('records', true, 'Đã nộp ' + rcnt('SUBMITTED') + ' · Bị trả lại ' + rcnt('RETURNED') + ' · Biểu quá hạn ' + od + ' · Chưa đủ tệp ' + missingFiles,
      'Ngày bắt đầu tính (biểu nhập từ Excel): ' + (all.start_setting || '—') + ' · cho phép trễ ' + all.grace + ' ngày');
  } else {
    add('records', false, 'Thiếu sheet Records', 'Chạy migrateSchema');
  }
  // Lịch ngày nghỉ (d4.17): năm mới chưa nhập lễ, Tết thì ngày nghỉ bị báo quá hạn
  var oh = offDaysHealth_(todayVN_());
  add('offdays', oh.ok, oh.value, oh.note);
  // Kết nối M&E / Checksheet (2a): ngày có hồ sơ từ app kia
  EVIDENCE_SRC_LIST_.forEach(function (src) {
    var inf = linkSourceInfo_(src, st);
    var nm = inf.name;
    var hk = src === 'ME' ? 'link_me' : 'link_cs';
    if (!inf.linked) { add(hk, true, 'OFF', 'Chưa nối ' + nm + ' — Tài khoản → Quản trị → Kết nối M&E / Checksheet'); return; }
    var okAt = parseTime_(inf.ok_at);
    var fresh = okAt && now_().getTime() - okAt.getTime() < 3 * 3600000;
    var s = inf.stats || {};
    var unk = (inf.unknown || []).map(function (u) { return u.code + ' (' + u.n + ')'; });
    var val = (inf.ok_at ? 'Lần lấy được gần nhất ' + String(inf.ok_at).slice(0, 16).replace('T', ' ') : 'Chưa lấy được lần nào') +
      (s.matched !== undefined ? ' · ' + s.matched + ' biểu · ' + s.dates + ' dòng ngày' : '');
    var note = inf.last_status === 'FAILED' ? 'Lần gần nhất lỗi: ' + inf.last_error + ' — Kết nối → Thử kết nối'
      : (!fresh ? 'Quá 3 giờ chưa cập nhật — kiểm trigger syncEvidenceHourly (chạy installTriggers)' : '');
    if (unk.length) note = (note ? note + ' · ' : '') + 'Mã biểu không có trong danh mục ISO (bỏ qua): ' + unk.join(', ');
    add(hk, inf.last_status !== 'FAILED' && !!fresh, val, note);
  });
  // Gmail nhắc hạn (2b)
  var gm = mailHealth_(st);
  add('gmail', gm[0], gm[1], gm[2]);
  var nofile = items.filter(function (it) { return it.status === 'ISSUED' && it.file_missing; }).length;
  add('file_missing', true, nofile, nofile ? 'Biểu ● chưa có tệp: tải mẫu lên Kho tệp mẫu rồi bấm Ban hành các biểu có mẫu' : '');
  var today = todayVN_();
  var overdue = items.filter(function (it) { return it.status === 'ISSUED' && it.review_due && it.review_due < today; }).length;
  add('review_overdue', !overdue, overdue, overdue ? 'Tài liệu quá hạn rà soát: rà soát rồi bấm Đã rà soát, hoặc soạn phiên bản mới' : '');
  var owners = readRows_('Users').filter(function (u) { return u.active && (u.iso_secretary || Number(u.role_level) === 4); });
  var hasSec = readRows_('Users').some(function (u) { return u.active && u.iso_secretary; });
  add('iso_secretary', hasSec, owners.length, hasSec ? '' : 'Chưa có Thư ký ISO: Tài khoản → Quản trị → Người dùng → cờ Thư ký ISO');
  var lb = stateGet_(st, 'last_backup_at', ''), lbs = stateGet_(st, 'last_backup_status', '');
  var lbt = parseTime_(lb);
  add('last_backup', lbs === 'VERIFIED' && lbt && now_().getTime() - lbt.getTime() < 8 * 86400000, (lb ? lb.slice(0, 16).replace('T', ' ') : '') + (lbs ? ' · ' + lbs : ''), stateGet_(st, 'last_backup_ref', ''));
  // Bản sao ở tài khoản Google thứ hai: đã đặt email và lần chia sẻ gần nhất thành công
  var mEmail = String(setting_('backup_mirror_email') || '');
  var mStatus = stateGet_(st, 'backup_mirror_status', '');
  add('backup_mirror', !!mEmail && mStatus === 'OK', mEmail ? maskEmail_(mEmail) + (mStatus ? ' · ' + mStatus : '') : 'OFF',
    !mEmail ? 'Quản trị → Sao lưu → Tài khoản sao lưu thứ hai' : (mStatus === 'OK' ? '' : String(stateGet_(st, 'backup_mirror_error', '') || 'Chưa chia sẻ')));
  var mtp = parseTime_(stateGet_(st, 'mt_paused_until', ''));
  add('mt_paused_until', !(mtp && mtp.getTime() > now_().getTime()), stateGet_(st, 'mt_paused_until', ''));
  var lpu = parseTime_(stateGet_(st, 'login_paused_until', ''));
  add('login_paused_until', !(lpu && lpu.getTime() > now_().getTime()), stateGet_(st, 'login_paused_until', ''));
  var base = String(setting_('app_base_url') || '');
  add('app_base_url', !!base, base, base ? '' : 'Chưa điền app_base_url');
  add('report_logo', true, setting_('report_logo_rev') ? 'ON' : 'OFF');
  // Tệp ảnh / video trên Drive bị xóa tay → app tự về ảnh mặc định; dòng này báo để Quản trị chọn lại
  var bgL = bgHealthText_('LOGIN'), bgH = bgHealthText_('HOME'), bgV = bgHealthText_('LOGIN_VIDEO'), bgLost = /mất/.test(bgL + bgH + bgV);
  add('bg', !bgLost, 'Đăng nhập: ' + bgL + ' · Trang chủ: ' + bgH + (bgRev_('LOGIN_VIDEO') ? ' · Video đăng nhập: ' + bgV : ''), bgLost ? 'Chọn lại ảnh / video ở Tài khoản → Quản trị → Ảnh nền đăng nhập, trang chủ' : '');
  // Báo cáo (2c): số báo cáo đã lưu (mã BC), thiếu sheet ReportRuns → chạy migrateSchema
  var rh = reportHealth_();
  add('reports', rh[0], rh[1], rh[2]);
  var dc = docControlHealth_();
  add('doc_control', dc[0], dc[1], dc[2]);
  // Khắc phục (3a)
  var ch = capaHealth_();
  add('capa', ch[0], ch[1], ch[2]);
  // Sản phẩm không phù hợp (3c)
  var nh = ncrHealth_();
  add('ncr', nh[0], nh[1], nh[2]);
  // Đánh giá nội bộ (4a)
  var ah = iauditHealth_();
  add('iaudit', ah[0], ah[1], ah[2]);
  // Xem xét lãnh đạo (4c)
  var mh = mreviewHealth_();
  add('mreview', mh[0], mh[1], mh[2]);
  // Xóa sạch dữ liệu (4c): lần gần nhất, tệp còn chờ bỏ vào thùng rác
  var xh = resetHealth_(st);
  add('reset', xh[0], xh[1], xh[2]);
  var cells = 0;
  [prop_('BUSINESS_SPREADSHEET_ID'), prop_('SECURITY_SPREADSHEET_ID')].forEach(function (id) {
    if (!id) return;
    SpreadsheetApp.openById(id).getSheets().forEach(function (s) { cells += s.getMaxRows() * s.getMaxColumns(); });
  });
  add('spreadsheet_cells', cells < 5000000, cells);
  return rows;
}

/** Chạy từ trình soạn: in kết quả kiểm tra */
/**
 * Phủ điều khoản (như js/coverage.js và các trang Phủ của file Excel tổng): ISO — mã ở cột của chuẩn (G 9001, H 14001, I 45001,
 * J 50001) bắt đầu bằng điều khoản; BRCGS — cột K (brc_topics) chứa khóa chủ đề, không phân biệt hoa thường.
 * Trả {by_std: {STD: {total, covered, missing, missing_keys}}, iso_covered, brc_covered (ISO 9001, BRCGS), missing, missing_keys (mọi chuẩn ISO;
 * chuẩn khác ISO 9001 ghi kèm tên chuẩn)}.
 */
function coverageCounts_(items, clauses) {
  var keys = {};
  ISO_STDS_.forEach(function (std) {
    var f = STD_FIELD_[std];
    keys[std] = items.map(function (it) { return ';' + String(it[f] || '').split(' ').join('') + ';'; });
  });
  var topics = items.map(function (it) { return String(it.brc_topics || '').toLowerCase(); });
  var by = {};
  CLAUSE_STDS_.forEach(function (std) { by[std] = { total: 0, covered: 0, missing: 0, missing_keys: [] }; });
  var out = { by_std: by, iso_covered: 0, missing: 0, missing_keys: [], brc_covered: 0 };
  clauses.forEach(function (c) {
    if (c.active === false || c.archived_at || !by[c.std]) return;
    var k = String(c.key);
    var b = by[c.std];
    b.total++;
    var hit;
    if (c.std === 'BRC') {
      var kl = k.toLowerCase();
      hit = topics.some(function (x) { return x.indexOf(kl) >= 0; });
    } else {
      hit = keys[c.std].some(function (x) { return x.indexOf(';' + k) >= 0; });
    }
    if (hit) b.covered++;
    else if (c.std !== 'BRC' && c.mandatory_record) {
      b.missing++; b.missing_keys.push(k);
      out.missing++; out.missing_keys.push((c.std === 'ISO9001' ? '' : STD_SHORT_[c.std] + ' ') + k);
    }
  });
  out.iso_covered = by.ISO9001.covered;
  out.brc_covered = by.BRC.covered;
  return out;
}

function healthCheck() {
  var rows = healthRows_();
  rows.forEach(function (r) { log_((r.status === 'OK' ? 'ĐẠT     ' : 'CẢNH BÁO') + '  ' + r.key + ': ' + r.value + (r.note ? ' (' + r.note + ')' : '')); });
  return rows;
}

/** system.status (Quản trị): kết quả healthCheck + Settings */
function systemStatus_(ctx) {
  dbReset_();
  return { checks: healthRows_(), settings: settingsList_(), checked_at: isoVN_(now_()) };
}
