/* 09_api: doPost, doGet, điều phối action (cùng phong bì và quy trình như M&E, Checksheet) */

/** Bảng thao tác đã có mã. Action có trong registry mà chưa có ở đây → FEATURE_NOT_ENABLED. */
var HANDLERS_ = {
  'auth.login': function (req) { return authLogin_(req); },
  'auth.reauth': function (ctx) { return authReauth_(ctx); },
  'auth.logout': function (ctx) { return authLogout_(ctx); },
  'auth.logoutAll': function (ctx) { return authLogoutAll_(ctx); },
  'pin.change': function (ctx) { return pinChange_(ctx); },
  'account.view': function (ctx) { return accountView_(ctx); },
  'session.listOwn': function (ctx) { return sessionListOwn_(ctx); },
  'session.revokeOwn': function (ctx) { return sessionRevokeOwn_(ctx); },
  'system.getPublicState': function (req) { return publicState_(req); },
  'system.health': function () { return { app_id: APP_ID }; },
  'sync.bootstrap': function (ctx) { return syncBootstrap_(ctx); },
  'sync.changes': function (ctx) { return syncChanges_(ctx); },
  'sync.push': function (ctx) { return syncPush_(ctx); },
  'sync.getOperationStatus': function (ctx) { return syncOpStatus_(ctx); },
  'item.edit': function (ctx) { return itemEdit_(ctx); },
  'dept.edit': function (ctx) { return deptEdit_(ctx); },
  'import.preview': function (ctx) { return importPreview_(ctx); },
  'import.list': function (ctx) { return importList_(ctx); },
  'import.rows': function (ctx) { return importRows_(ctx); },
  'import.commit': function (ctx) { return importCommit_(ctx); },
  'import.cancel': function (ctx) { return importCancel_(ctx); },
  'i18n.suggest': function (ctx) { return i18nSuggest_(ctx); },
  'version.save': function (ctx) { return versionSave_(ctx); },
  'version.submit': function (ctx) { return versionSubmit_(ctx); },
  'version.approve': function (ctx) { return versionApprove_(ctx); },
  'version.return': function (ctx) { return versionReturn_(ctx); },
  'version.issue': function (ctx) { return versionIssue_(ctx); },
  'version.cancel': function (ctx) { return versionCancel_(ctx); },
  'item.setNa': function (ctx) { return itemSetNa_(ctx); },
  'item.review': function (ctx) { return itemReview_(ctx); },
  'item.issue': function (ctx) { return itemIssue_(ctx); },
  'record.submit': function (ctx) { return recordSubmit_(ctx); },
  'record.return': function (ctx) { return recordReturn_(ctx); },
  'record.status': function (ctx) { return recordStatus_(ctx); },
  'link.info': function (ctx) { return linkInfo_(ctx); },
  'link.test': function (ctx) { return linkTest_(ctx); },
  'link.set': function (ctx) { return linkSet_(ctx); },
  'evidence.sync': function (ctx) { return evidenceSyncAction_(ctx); },
  'mail.view': function (ctx) { return mailView_(ctx); },
  'mail.settings.set': function (ctx) { return mailSettingsSet_(ctx); },
  'mail.recipient.set': function (ctx) { return mailRecipientSet_(ctx); },
  'mail.test': function (ctx) { return mailOnce_(ctx, function () { return mailTest_(ctx); }); },
  'mail.run': function (ctx) { return mailOnce_(ctx, function () { return mailRunAction_(ctx); }); },
  'mail.resend': function (ctx) { return mailOnce_(ctx, function () { return mailResend_(ctx); }); },
  'docreq.save': function (ctx) { return docreqSave_(ctx); },
  'docreq.approve': function (ctx) { return docreqApprove_(ctx); },
  'docreq.reject': function (ctx) { return docreqReject_(ctx); },
  'docreq.cancel': function (ctx) { return docreqCancel_(ctx); },
  'docreq.done': function (ctx) { return docreqDone_(ctx); },
  'dist.issue': function (ctx) { return distIssue_(ctx); },
  'dist.recall': function (ctx) { return distRecall_(ctx); },
  'dist.edit': function (ctx) { return distEdit_(ctx); },
  'capa.save': function (ctx) { return capaSave_(ctx); },
  'capa.action.save': function (ctx) { return capaActionSave_(ctx); },
  'capa.action.done': function (ctx) { return capaActionDone_(ctx); },
  'capa.action.cancel': function (ctx) { return capaActionCancel_(ctx); },
  'capa.complete': function (ctx) { return capaComplete_(ctx); },
  'capa.verify': function (ctx) { return capaVerify_(ctx); },
  'capa.cancel': function (ctx) { return capaCancel_(ctx); },
  'capa.reply': function (ctx) { return capaReply_(ctx); },
  'ncr.save': function (ctx) { return ncrSave_(ctx); },
  'ncr.decide': function (ctx) { return ncrDecide_(ctx); },
  'ncr.close': function (ctx) { return ncrClose_(ctx); },
  'ncr.cancel': function (ctx) { return ncrCancel_(ctx); },
  'iaudit.program.save': function (ctx) { return auditProgramSave_(ctx); },
  'iaudit.program.submit': function (ctx) { return auditProgramSubmit_(ctx); },
  'iaudit.program.approve': function (ctx) { return auditProgramApprove_(ctx); },
  'iaudit.program.return': function (ctx) { return auditProgramReturn_(ctx); },
  'iaudit.program.reopen': function (ctx) { return auditProgramReopen_(ctx); },
  'iaudit.program.cancel': function (ctx) { return auditProgramCancel_(ctx); },
  'iaudit.save': function (ctx) { return auditSave_(ctx); },
  'iaudit.cancel': function (ctx) { return auditCancel_(ctx); },
  'iaudit.ready': function (ctx) { return auditReady_(ctx); },
  'iaudit.start': function (ctx) { return auditStart_(ctx); },
  'iaudit.check.save': function (ctx) { return auditCheckSave_(ctx); },
  'iaudit.check.add': function (ctx) { return auditCheckAdd_(ctx); },
  'iaudit.check.record': function (ctx) { return auditCheckRecord_(ctx); },
  'iaudit.finding.save': function (ctx) { return auditFindingSave_(ctx); },
  'iaudit.report': function (ctx) { return auditReport_(ctx); },
  'iaudit.close': function (ctx) { return auditClose_(ctx); },
  'mreview.save': function (ctx) { return mreviewSave_(ctx); },
  'mreview.hold': function (ctx) { return mreviewHold_(ctx); },
  'mreview.cancel': function (ctx) { return mreviewCancel_(ctx); },
  'mreview.decision': function (ctx) { return mreviewDecision_(ctx); },
  'mreview.stats': function (ctx) { return mreviewStats_(ctx); },
  'system.reset.info': function (ctx) { return systemResetInfo_(ctx); },
  'system.reset': function (ctx) { return systemReset_(ctx); },
  'tpl.upload': function (ctx) { return tplUpload_(ctx); },
  'tpl.edit': function (ctx) { return tplEdit_(ctx); },
  'tpl.delete': function (ctx) { return tplDelete_(ctx); },
  'doc.upload': function (ctx) { return docUpload_(ctx); },
  'doc.get': function (ctx) { return docGet_(ctx); },
  'report.run': function (ctx) { return reportRun_(ctx); },
  'report.save': function (ctx) { return reportSave_(ctx); },
  'report.list': function (ctx) { return reportList_(ctx); },
  'report.logo.get': function (ctx) { return reportLogoGet_(ctx); },
  'report.logo.set': function (ctx) { return reportLogoSet_(ctx); },
  'bg.get': function (ctx) { return bgGet_(ctx); },
  'bg.set': function (ctx) { return bgSet_(ctx); },
  'user.pickList': function (ctx) { return userPickList_(ctx); },
  'user.view': function (ctx) { return userView_(ctx); },
  'user.create': function (ctx) { return userCreate_(ctx); },
  'user.setRole': function (ctx) { return userSetRole_(ctx); },
  'user.lock': function (ctx) { return userLock_(ctx); },
  'user.unlock': function (ctx) { return userUnlock_(ctx); },
  'user.resetPin': function (ctx) { return userResetPin_(ctx); },
  'user.revokeSessions': function (ctx) { return userRevokeSessions_(ctx); },
  'audit.own': function (ctx) { return auditOwn_(ctx); },
  'audit.view': function (ctx) { return auditView_(ctx); },
  'backup.view': function (ctx) { return backupView_(ctx); },
  'backup.run': function (ctx) { return backupRun_(ctx); },
  'backup.mirror.set': function (ctx) { return backupMirrorSet_(ctx); },
  'settings.edit': function (ctx) { return settingsEdit_(ctx); },
  'system.status': function (ctx) { return systemStatus_(ctx); },
  'sample.seed': function (ctx) { return sampleSeedAction_(ctx); }
};

/**
 * Kiểm quyền theo hồ sơ (bộ phận, cấp công ty, người soạn) và trạng thái TRƯỚC khi hỏi PIN: người không có quyền nhận FORBIDDEN
 * ngay, không bị hỏi PIN cho việc sẽ bị từ chối (mục 4 quy tắc 4).
 */
var PRECHECK_ = {
  'version.approve': function (ctx) { precheckApprove_(ctx); },
  'version.return': function (ctx) { precheckReturn_(ctx); },
  'version.issue': function (ctx) { precheckIssue_(ctx); },
  'item.issue': function (ctx) { precheckItemIssue_(ctx); },
  'record.return': function (ctx) { precheckRecordReturn_(ctx); },
  'docreq.approve': function (ctx) { precheckDocreqDecide_(ctx); },
  'docreq.reject': function (ctx) { precheckDocreqDecide_(ctx); },
  'docreq.done': function (ctx) { precheckDocreqDone_(ctx); },
  'dist.recall': function (ctx) { precheckDistRecall_(ctx); },
  'tpl.delete': function (ctx) { precheckTplDelete_(ctx); },
  'capa.verify': function (ctx) { precheckCapaVerify_(ctx); },
  'capa.cancel': function (ctx) { precheckCapaCancel_(ctx); },
  'ncr.decide': function (ctx) { precheckNcrDecide_(ctx); },
  'ncr.close': function (ctx) { precheckNcrClose_(ctx); },
  'ncr.cancel': function (ctx) { precheckNcrCancel_(ctx); },
  'iaudit.program.approve': function (ctx) { precheckAuditApprove_(ctx); },
  'iaudit.program.return': function (ctx) { precheckAuditReturn_(ctx); },
  'iaudit.program.reopen': function (ctx) { precheckAuditReopen_(ctx); },
  'iaudit.program.cancel': function (ctx) { precheckAuditProgCancel_(ctx); },
  'iaudit.close': function (ctx) { precheckAuditClose_(ctx); },
  'mreview.hold': function (ctx) { precheckMreviewHold_(ctx); },
  'mreview.cancel': function (ctx) { precheckMreviewCancel_(ctx); },
  'system.reset': function (ctx) { precheckSystemReset_(ctx); },
  'link.set': function (ctx) { precheckLinkSet_(ctx); },
  'mail.recipient.set': function (ctx) { precheckMailRecipient_(ctx); },
  'mail.test': function (ctx) { precheckMailRecipient_(ctx); }
};

/** Action không cần phiên */
var PUBLIC_ACTIONS_ = { 'auth.login': 1, 'system.getPublicState': 1, 'system.health': 1 };

/** Action được chạy khi bảo trì */
var MAINTENANCE_ALLOW_ = { 'system.health': 1, 'system.getPublicState': 1, 'auth.logout': 1 };

/**
 * Một ô Sheets chứa tối đa 50 000 ký tự: chữ quá dài báo lỗi đúng ô nhập (TEXT_TOO_LONG) thay vì để Google ném lỗi giữa chừng (d4.9).
 * Trả danh sách trường (vd note_vi, items[3].name_vi, op.payload.note).
 */
var TEXT_MAX_ = 20000;
function longTextFields_(v, path, depth, out) {
  if (out.length >= 10 || depth > 6 || v === null || v === undefined) return out;
  if (typeof v === 'string') {
    if (v.length > TEXT_MAX_) out.push(path || 'payload');
  } else if (Array.isArray(v)) {
    for (var i = 0; i < v.length; i++) longTextFields_(v[i], path + '[' + i + ']', depth + 1, out);
  } else if (typeof v === 'object') {
    Object.keys(v).forEach(function (k) { if (!/_b64$/.test(k)) longTextFields_(v[k], path ? path + '.' + k : k, depth + 1, out); });
  }
  return out;
}

function doPost(e) {
  var t0 = Date.now();
  var res;
  propsReset_(true);
  try {
    var body = e && e.postData ? e.postData.contents : '';
    var req;
    try { req = JSON.parse(body); } catch (err) { req = null; }
    if (!req || typeof req !== 'object' || Array.isArray(req)) {
      res = envelope_({}, { ok: false, code: 'VALIDATION_ERROR', errors: [fieldError_('body', 'INVALID_VALUE')] });
    } else {
      var tooLong = req.payload && typeof req.payload === 'object' ? longTextFields_(req.payload, '', 0, []) : [];
      res = tooLong.length ? envelope_(req, { ok: false, code: 'VALIDATION_ERROR', errors: tooLong.map(function (f) { return fieldError_(f.replace(/^op\.payload\./, ''), 'TEXT_TOO_LONG'); }) })
        : apiDispatch_(req);
    }
  } catch (err2) {
    res = internalError_({}, err2);
  } finally {
    propsReset_(false);
  }
  res.server_ms = Date.now() - t0;
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var out;
  if (p.action === 'system.health') {
    out = { ok: true, code: 'OK', api_contract_version: API_CONTRACT_VERSION, app_id: APP_ID, server_time: isoVN_(now_()) };
  } else {
    // via:'GET' giúp app nhận ra một POST đã bị chuyển thành GET trên đường đi (bài học PoC của M&E)
    out = { ok: false, code: 'NOT_FOUND', via: 'GET', api_contract_version: API_CONTRACT_VERSION, app_id: APP_ID, server_time: isoVN_(now_()) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function publicState_(req) {
  var props = sysProps_();
  return {
    app_id: APP_ID, api_contract_version: API_CONTRACT_VERSION, server_version: SERVER_VERSION,
    maintenance_mode: props.maintenance_mode, env: props.env, min_client_version: setting_('min_client_version'),
    ready: !!prop_('BUSINESS_SPREADSHEET_ID')
  };
}

/** Phong bì phản hồi chuẩn */
function envelope_(req, r) {
  var props;
  try { props = sysProps_(); } catch (e) { props = { dataset_epoch: '', maintenance_mode: false }; }
  var pair = MSG[r.code] || MSG.INTERNAL_ERROR;
  if (r.code === 'AUTH_REQUIRED' && r.data && (r.data.reason === 'REVOKED' || r.data.reason === 'AUTH_VERSION')) pair = MSG.AUTH_REQUIRED_REVOKED;
  pair = fmtMsg_(pair, r.msgVars);
  return {
    ok: !!r.ok, code: r.code, message_vi: pair[0], message_zh: pair[1],
    data: r.data === undefined ? null : r.data,
    api_contract_version: API_CONTRACT_VERSION, dataset_epoch: props.dataset_epoch || '',
    maintenance_mode: !!props.maintenance_mode,
    operation_id: req && req.operation_id ? String(req.operation_id) : null,
    state: r.state || null, record_version: r.record_version === undefined ? null : r.record_version,
    sync_cursor: r.sync_cursor || null, server_time: isoVN_(now_()), errors: r.errors || []
  };
}

function internalError_(req, err) {
  var id = uuid_();
  console.error('INTERNAL_ERROR ' + id + ' ' + (req && req.action) + ' ' + (err && err.stack ? err.stack : err));
  return envelope_(req, { ok: false, code: 'INTERNAL_ERROR', data: { error_id: id } });
}

function errorToResponse_(req, e) {
  if (e && e.apiCode) {
    return envelope_(req, { ok: false, code: e.apiCode, data: e.apiData, errors: e.apiErrors, msgVars: e.msgVars });
  }
  return internalError_(req, e);
}

/** Điều phối một request (đã parse JSON). Luôn trả object phản hồi. */
function apiDispatch_(req) {
  try {
    return dispatchInner_(req, false);
  } catch (e) {
    return errorToResponse_(req, e);
  }
}

/**
 * auth.login {with_bootstrap: true}: kèm trang đầu của sync.bootstrap để app vào được sau một lượt gọi thay vì hai.
 * Lỗi phần dữ liệu không làm hỏng đăng nhập (app tự gọi sync.bootstrap như cũ).
 */
function loginWithBootstrap_(req, data) {
  var out = JSON.parse(JSON.stringify(data));
  try {
    var inner = {
      api_contract_version: req.api_contract_version, action: 'sync.bootstrap', payload: { budget_ms: 6000 }, token: data.token,
      dataset_epoch: sysProps_().dataset_epoch, device_id: req.device_id, app_version: req.app_version
    };
    var env = dispatchInner_(inner, false);
    if (env && env.ok && env.data) out.bootstrap = env.data;
  } catch (e) { /* app tự gọi sync.bootstrap */ }
  return out;
}

/** Lỗi không liên quan tới việc thao tác đã ghi hay chưa: trả luôn */
var NO_REPLAY_CODES_ = { SERVER_BUSY: 1, SYSTEM_MAINTENANCE: 1, SYSTEM_NOT_READY: 1, OPERATION_ID_REUSED: 1, RECOVERY_REQUIRED: 1, REAUTH_REQUIRED: 1, AUTH_REQUIRED: 1 };

function replayAfterError_(ctx) {
  try { return opPrev_(ctx); } catch (e) { return null; }
}

function dispatchInner_(req, viaPush) {
  if (typeof req.action !== 'string' || typeof req.payload !== 'object' || req.payload === null || Array.isArray(req.payload)) {
    throw validationError_([fieldError_('action', 'REQUIRED')]);
  }
  if (req.api_contract_version !== API_CONTRACT_VERSION) throw apiError_('CLIENT_UPDATE_REQUIRED');
  var def = own_(ACTION_REGISTRY, req.action);
  if (!def) throw apiError_('FORBIDDEN');
  if (!own_(HANDLERS_, req.action)) throw apiError_('FEATURE_NOT_ENABLED');
  if (req.action !== 'system.health' && req.action !== 'system.getPublicState') {
    if (cmpAppVersion_(req.app_version, setting_('min_client_version')) < 0) throw apiError_('CLIENT_UPDATE_REQUIRED');
    if (!isUuidV4_(req.device_id)) throw validationError_([fieldError_('device_id', 'ID_INVALID')]);
  }
  if (sysProps_().maintenance_mode && !MAINTENANCE_ALLOW_[req.action]) throw apiError_('SYSTEM_MAINTENANCE');
  if (PUBLIC_ACTIONS_[req.action]) {
    if (!prop_('BUSINESS_SPREADSHEET_ID') && req.action !== 'system.health' && req.action !== 'system.getPublicState') throw apiError_('SYSTEM_NOT_READY');
    var pub = HANDLERS_[req.action](req);
    if (req.action === 'auth.login' && req.payload.with_bootstrap && pub && pub.session_kind === 'FULL') pub = loginWithBootstrap_(req, pub);
    return envelope_(req, { ok: true, code: 'OK', data: pub });
  }
  var ctx = requireSession_(req, req.action);
  if (def.write && !isUuidV4_(req.operation_id)) throw validationError_([fieldError_('operation_id', 'ID_INVALID')]);
  ctx.auth = authorize_(ctx, req.action);
  ctx.viaPush = !!viaPush;
  var out;
  try {
    if (PRECHECK_[req.action]) PRECHECK_[req.action](ctx);
    // Hỏi lại PIN sau khi đã biết người dùng có quyền (không hỏi PIN người không có quyền)
    if (def.net === 'pin' && !verifyReauth_(ctx, req.reauth_token)) throw apiError_('REAUTH_REQUIRED');
    out = HANDLERS_[req.action](ctx);
  } catch (e) {
    // Gửi lại một thao tác đã lưu (không nhận được phản hồi lần trước): bước kiểm trước khi ghi thấy dữ liệu đã đổi bởi chính nó nên báo
    // trạng thái không hợp lệ / hết quyền — trả kết quả đã lưu (hoặc ghi nốt phần dở) thay vì báo lỗi (d4.9)
    out = def.write && e && e.apiCode && !NO_REPLAY_CODES_[e.apiCode] ? replayAfterError_(ctx) : null;
    if (!out) throw e;
  }
  if (out && out.__envelope) return out.__envelope; // sync.push: phản hồi giống action gốc
  var env = out && out.state === 'COMMITTED' && out.ok ? envelope_(req, out)
    : envelope_(req, { ok: true, code: 'OK', data: out, sync_cursor: out && out.sync_cursor ? String(out.sync_cursor) : null });
  // Xóa sạch: thế hệ dữ liệu đã đổi — app đăng nhập lại và tải từ đầu, không kèm thay đổi theo cursor cũ
  if (def.write && !viaPush && env.ok && req.action !== 'system.reset' && req.changes_since !== undefined && req.changes_since !== null) attachChanges_(ctx, req, env);
  return env;
}

/**
 * Ghi xong (COMMITTED): kèm luôn thay đổi từ cursor của app (như sync.changes) → app không phải gọi thêm một lượt sau mỗi lần lưu.
 */
function attachChanges_(ctx, req, env) {
  var since = Number(req.changes_since);
  if (!(since >= 0)) return;
  try {
    var c2 = Object.create(ctx);
    c2.req = { action: 'sync.changes', payload: { cursor: since, limit: 500 }, device_id: req.device_id };
    env.changes = syncChanges_(c2);
  } catch (e) { /* app tự gọi sync.changes */ }
}
