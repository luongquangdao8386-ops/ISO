/* 23_backup: sao lưu có kiểm chứng (hằng tuần + Sao lưu ngay), lấy từ M&E.
 * Bản sao ở thư mục Backups riêng tư: <yyyy-mm-dd_HHmm>/ gồm 2 spreadsheet + manifest.json.
 * ScriptProperties không nằm trong bản sao. Không chép ảnh. Khôi phục: adminRestoreBackup (chạy từ trình soạn, HUONG_DAN phần I.6). */

/** Sheet ghi không qua sync_revision (đăng nhập, phiên): không dùng để kiểm chứng số dòng */
var BACKUP_VOLATILE_ = { AuthAttempts: 1, Sessions: 1, AuditLogs: 1, Operations: 1 };

function backupRoot_() {
  var id = prop_('DRIVE_BACKUP_FOLDER_ID');
  if (!id) throw new Error('Chưa có DRIVE_BACKUP_FOLDER_ID');
  return DriveApp.getFolderById(id);
}

/** Số dòng dữ liệu (trừ tiêu đề) từng sheet đã biết của một spreadsheet */
function countRows_(ss, out) {
  ss.getSheets().forEach(function (sh) {
    if (SHEETS[sh.getName()]) out[sh.getName()] = Math.max(0, sh.getLastRow() - 1);
  });
  return out;
}

function backupStamp_(d) {
  var iso = isoVN_(d);
  return iso.slice(0, 10) + '_' + iso.slice(11, 13) + iso.slice(14, 16);
}

/** Đọc manifest.json của một thư mục sao lưu, null nếu không có/hỏng */
function readManifest_(folder) {
  var it = folder.getFilesByName('manifest.json');
  if (!it.hasNext()) return null;
  try { return JSON.parse(it.next().getBlob().getDataAsString()); } catch (e) { return null; }
}

/** Danh sách thư mục sao lưu, mới nhất trước: [{folder, name, manifest}] */
function listBackups_() {
  var out = [];
  var it = backupRoot_().getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (!/^\d{4}-\d{2}-\d{2}_\d{4}/.test(f.getName())) continue;
    out.push({ folder: f, name: f.getName(), manifest: readManifest_(f) });
  }
  out.sort(function (a, b) { return a.name < b.name ? 1 : a.name > b.name ? -1 : 0; });
  return out;
}

/**
 * Trigger chạy một lần của backupData (Sao lưu ngay, chạy lại sau INCONSISTENT) còn trong danh sách trigger của dự án. Trigger đã mất
 * (xóa tay, cài lại trigger) thì không tính: trước d4.15 màn Sao lưu báo "đang chờ" và không bấm lại được tới lần sao lưu tuần sau.
 */
function oneShotIds_() {
  var ids;
  try { ids = JSON.parse(prop_('BACKUP_ONESHOT_IDS') || '[]'); } catch (e) { return []; }
  if (!ids.length) return ids;
  var live = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { live[t.getUniqueId()] = true; });
  return ids.filter(function (id) { return live[id]; });
}
function scheduleBackupOnce_(afterMs) {
  var t = ScriptApp.newTrigger('backupData').timeBased().after(afterMs).create();
  var ids = oneShotIds_();
  ids.push(t.getUniqueId());
  setProp_('BACKUP_ONESHOT_IDS', JSON.stringify(ids));
  return t.getUniqueId();
}
function clearOneShotTriggers_() {
  if (!prop_('BACKUP_ONESHOT_IDS') || prop_('BACKUP_ONESHOT_IDS') === '[]') return;
  var ids = oneShotIds_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'backupData' && ids.indexOf(t.getUniqueId()) >= 0) ScriptApp.deleteTrigger(t);
  });
  setProp_('BACKUP_ONESHOT_IDS', '[]');
}

/**
 * Trigger hằng tuần và "Sao lưu ngay" (6.5.4). Chạy được cả khi bảo trì (thủ tục khôi phục bước 2).
 * VERIFIED: số dòng bản sao khớp và sync_revision không đổi; INCONSISTENT: có ghi trong lúc chép (chạy lại một lần sau 15 phút);
 * FAILED: lỗi hoặc số dòng lệch khi không có ghi.
 */
function backupData() {
  var t0 = Date.now();
  try { return backupDataRun_(); } finally { recordTriggerRun_('backupData', t0); }
}

function backupDataRun_() {
  clearOneShotTriggers_();
  var isRetry = prop_('BACKUP_RETRY_PENDING') === 'true';
  if (isRetry) delProp_('BACKUP_RETRY_PENDING');
  dbReset_();
  var started = now_();
  var stamp = backupStamp_(started);
  var root = backupRoot_();
  var folder = root.createFolder(stamp);
  // Mọi bước sau khi có thư mục đều trong try: lỗi gì cũng ghi được manifest FAILED kèm lý do
  var manifest = {
    app_id: APP_ID, created_at: isoVN_(started), folder: stamp, server_version: SERVER_VERSION, retry: isRetry,
    status: 'FAILED', consistent: false, counts: {}, copied_counts: {}, files: {}
  };
  try {
    var st0 = readState_();
    var rev0 = Number(stateGet_(st0, 'sync_revision', 0));
    var bizId = prop_('BUSINESS_SPREADSHEET_ID'), secId = prop_('SECURITY_SPREADSHEET_ID');
    manifest.env = envName_();
    manifest.schema_version = stateGet_(st0, 'schema_version', SCHEMA_VERSION);
    manifest.dataset_epoch = sysProps_().dataset_epoch;
    manifest.sync_revision = rev0;
    countRows_(SpreadsheetApp.openById(bizId), manifest.counts);
    countRows_(SpreadsheetApp.openById(secId), manifest.counts);
    manifest.documents = manifest.counts.Documents || 0;
    var bizCopy = DriveApp.getFileById(bizId).makeCopy(NAME_PREFIX + 'NghiepVu_' + stamp, folder);
    var secCopy = DriveApp.getFileById(secId).makeCopy(NAME_PREFIX + 'BaoMat_' + stamp, folder);
    manifest.files = { business: bizCopy.getId(), security: secCopy.getId() };
    countRows_(SpreadsheetApp.openById(bizCopy.getId()), manifest.copied_counts);
    countRows_(SpreadsheetApp.openById(secCopy.getId()), manifest.copied_counts);
    dbReset_();
    var rev1 = Number(stateGet_(readState_(), 'sync_revision', 0));
    manifest.sync_revision_end = rev1;
    var mismatch = Object.keys(manifest.counts).filter(function (k) {
      return !BACKUP_VOLATILE_[k] && manifest.counts[k] !== manifest.copied_counts[k];
    });
    manifest.mismatch = mismatch;
    if (rev1 !== rev0) manifest.status = 'INCONSISTENT';
    else manifest.status = mismatch.length ? 'FAILED' : 'VERIFIED';
    manifest.consistent = manifest.status === 'VERIFIED';
  } catch (e) {
    manifest.status = 'FAILED';
    manifest.error = String(e && e.message || e).slice(0, 200);
  }
  manifest.finished_at = isoVN_(now_());
  // Từ đây lỗi nào cũng không được làm mất kết quả và lượt chạy lại (d4.15)
  var steps = [];
  var step = function (name, fn) { try { return fn(); } catch (e) { steps.push(name + ': ' + String(e && e.message || e).slice(0, 120)); return undefined; } };
  step('manifest.json', function () {
    folder.createFile(Utilities.newBlob(JSON.stringify(manifest, null, 2), 'application/json', 'manifest.json'));
  });
  // Không có manifest thì không ai biết bản này đã kiểm chứng (màn Sao lưu, tài khoản thứ hai, khôi phục): tính là lỗi
  if (steps.length) { manifest.status = 'FAILED'; manifest.consistent = false; manifest.error = steps[0]; }
  if (manifest.status === 'INCONSISTENT' && !isRetry) step('hẹn chạy lại', function () {
    setProp_('BACKUP_RETRY_PENDING', 'true');
    scheduleBackupOnce_(15 * 60000);
  });
  step('SystemState', function () {
    withWriteLock_(function () {
      stateWrite_(readState_(), {
        last_backup_at: ['DATETIME', manifest.created_at], last_backup_ref: ['STRING', stamp], last_backup_status: ['ENUM', manifest.status]
      }, SYSTEM_USER);
    });
  });
  cache_().remove('sys:state');
  var trashed = step('dọn bản cũ', pruneBackups_);
  var mir = null;
  try { mir = backupMirrorEnsure_(); } catch (e) { mir = { status: 'FAILED', error: String(e && e.message || e).slice(0, 120) }; }
  log_('backupData: ' + stamp + ' → ' + manifest.status + (trashed ? '; đã chuyển ' + trashed + ' bản cũ vào thùng rác' : '') +
    (mir ? '; tài khoản thứ hai: ' + mir.status : '') + (steps.length ? '; lỗi ở bước ' + steps.join(' · ') : '') + '.');
  return manifest;
}

/**
 * Giữ backup_keep_count bản VERIFIED mới nhất; thư mục cũ hơn bản giữ cuối cùng vào thùng rác (chỉ trong Backups). Bản mà máy chủ đang
 * dùng thẳng làm dữ liệu (ai đó trỏ ID vào tệp sao lưu) thì không bao giờ bỏ.
 */
function pruneBackups_() {
  var keep = Number(setting_('backup_keep_count') || 8);
  var list = listBackups_();
  var verified = list.filter(function (b) { return b.manifest && b.manifest.status === 'VERIFIED'; });
  if (verified.length <= keep) return 0;
  var cut = verified[keep - 1].name;
  var live = [prop_('BUSINESS_SPREADSHEET_ID'), prop_('SECURITY_SPREADSHEET_ID')];
  var n = 0;
  list.forEach(function (b) {
    var fl = (b.manifest && b.manifest.files) || {};
    if (b.name >= cut || live.indexOf(fl.business) >= 0 || live.indexOf(fl.security) >= 0) return;
    var it = b.folder.getFiles();
    while (it.hasNext()) it.next().setTrashed(true);
    b.folder.setTrashed(true);
    n++;
  });
  return n;
}

/* ---------------- Khôi phục (d4.15, chạy từ trình soạn) ---------------- */

/** Yêu cầu đã vào chờ khóa ghi (tối đa 10 giây, 05_lock) vẫn giữ ID bảng tính cũ: giữ bảo trì lâu hơn thế rồi mới mở */
var RESTORE_DRAIN_MS_ = 12000;
/** Thời gian lấy tệp ra khỏi thùng rác ngay trong lần khôi phục; còn lại runBackgroundJobs làm tiếp */
var RESTORE_FILES_MS_ = 120000;

/**
 * Đưa dữ liệu về một bản sao lưu đã kiểm chứng. Chưa đặt RESTORE_REF: in danh sách bản có thể chọn, không làm gì.
 * Có RESTORE_REF (tên thư mục, vd 2026-12-20_0200): bật bảo trì → chép hai bảng tính của bản đó ra bản mới → so số dòng → trỏ máy chủ sang
 * bản mới, đổi thế hệ dữ liệu (mọi máy đăng nhập lại) → tắt bảo trì. Bảng tính đang dùng chỉ đổi tên, không xóa; bản sao lưu không bị đụng
 * tới. Lỗi trước lúc trỏ sang bản mới thì app chạy tiếp với dữ liệu cũ.
 */
function adminRestoreBackup() {
  if (!prop_('DRIVE_BACKUP_FOLDER_ID')) throw new Error('Chưa setup');
  dbReset_();
  var ref = trimStr_(prop_('RESTORE_REF'));
  var usable = listBackups_().filter(function (b) { return b.manifest && b.manifest.status === 'VERIFIED' && b.manifest.files && b.manifest.files.business; });
  if (!ref) {
    log_('Chưa khôi phục gì. Các bản sao lưu đã kiểm chứng (mới nhất trước):');
    usable.slice(0, 15).forEach(function (b) {
      var n = b.manifest.counts || {};
      log_('  ' + b.name + ' · máy chủ ' + b.manifest.server_version + ' · ' + (n.Items || 0) + ' biểu, ' + (n.Records || 0) + ' hồ sơ, ' + (n.Versions || 0) + ' phiên bản');
    });
    log_('Muốn khôi phục: Cài đặt dự án → Thuộc tính tập lệnh → thêm RESTORE_REF = tên bản (vd ' + (usable[0] ? usable[0].name : '2026-12-20_0200') + ') → Lưu → chạy lại adminRestoreBackup.');
    return null;
  }
  delProp_('RESTORE_REF');
  var pick = usable.filter(function (b) { return b.name === ref; })[0];
  if (!pick) throw new Error('Không có bản sao lưu đã kiểm chứng tên "' + ref + '". Để trống RESTORE_REF rồi chạy lại để xem danh sách.');
  var m = pick.manifest;
  if (m.env && m.env !== envName_()) throw new Error('Bản sao lưu của máy chủ ' + m.env + ', máy chủ này là ' + envName_() + '.');
  if (cmpVersion_(m.schema_version, SCHEMA_VERSION) > 0) throw new Error('Bản sao lưu có cấu trúc ' + m.schema_version + ' mới hơn mã máy chủ (' + SCHEMA_VERSION + '): cài Code.gs mới trước.');
  var wasOn = prop_('MAINTENANCE_MODE') === 'true', switched = false, out;
  // Không qua setMaintenance_: bảng tính đang dùng có thể đã hỏng / bị xóa, chính là lý do khôi phục
  setProp_('MAINTENANCE_MODE', 'true');
  clearSysCaches_();
  try {
    out = withWriteLock_(function () {
      var stamp = backupStamp_(now_());
      var sfx = envName_() === 'THU' ? '_THU' : '';
      var old = [['NghiepVu', 'BUSINESS_SPREADSHEET_ID'], ['BaoMat', 'SECURITY_SPREADSHEET_ID']].map(function (x) { return { name: NAME_PREFIX + x[0] + sfx, id: prop_(x[1]) }; });
      var kept = restoreKeep_();
      var up = backupRoot_().getParents();
      var parent = up.hasNext() ? up.next() : backupRoot_();
      var biz = DriveApp.getFileById(m.files.business).makeCopy(old[0].name, parent), sec = DriveApp.getFileById(m.files.security).makeCopy(old[1].name, parent);
      var counts = {};
      countRows_(SpreadsheetApp.openById(biz.getId()), counts);
      countRows_(SpreadsheetApp.openById(sec.getId()), counts);
      var bad = Object.keys(m.copied_counts).filter(function (k) { return counts[k] !== m.copied_counts[k]; });
      if (bad.length) throw new Error('Bản chép ra lệch số dòng so với lúc sao lưu: ' + bad.join(', ') + '. Chưa đổi gì, chọn bản khác.');
      PropertiesService.getScriptProperties().setProperties({ BUSINESS_SPREADSHEET_ID: biz.getId(), SECURITY_SPREADSHEET_ID: sec.getId(), DATASET_EPOCH: uuid_() });
      switched = true;
      // Tệp chờ vào thùng rác của lần Xóa sạch sau bản sao lưu này: dữ liệu vừa lấy lại cần các tệp đó
      delProp_('RESET_TRASH_FILE');
      setProp_('RESTORE_FILES_AT', '0');
      propsReset_(false);
      dbReset_();
      clearSysCaches_();
      old.forEach(function (o) { try { DriveApp.getFileById(o.id).setName(o.name + ' (thay ' + stamp + ')'); } catch (e) { /* tệp cũ đã mất */ } });
      // Bản đệm người dùng, phiên bản quyền của dữ liệu trước khi khôi phục: còn thì đăng nhập xong vẫn bị báo phiên cũ tới 6 giờ
      var keys = ['users:dir', 'glossary:approved'];
      readRows_('Users').forEach(function (u) { keys.push('us:' + u.user_id, 'av:' + u.user_id); });
      cache_().removeAll(keys);
      if (String(stateGet_(readState_(), 'schema_version', '')) !== SCHEMA_VERSION) { migrateSchema(); dbReset_(); }
      restoreMail_(kept.mails);
      var st = readState_();
      var su = {
        dataset_epoch: ['STRING', prop_('DATASET_EPOCH')], last_restore_at: ['DATETIME', isoVN_(now_())], restored_from_ref: ['STRING', ref],
        restored_backup_at: ['DATETIME', m.created_at], restored_by: ['STRING', SYSTEM_USER], reset_trash_left: ['INT', 0]
      };
      Object.keys(kept.seqs).forEach(function (k) { if (kept.seqs[k] > Number(st.map[k] || 0)) su[k] = ['INT', kept.seqs[k]]; });
      stateWrite_(st, su, SYSTEM_USER);
      writeAudit_({ user_id: SYSTEM_USER, action: 'system.restore', entity_type: 'SYSTEM', entity_id: 'RESTORE', before_json: null, after_json: { ref: ref, backup_at: m.created_at }, auth_basis: 'OWNER' });
      return { ref: ref, backup_at: m.created_at, counts: counts };
    });
    try { installTriggers(); } catch (e) { log_('Chưa cài lại được trigger (' + (e && e.message) + '): chạy installTriggers.'); }
  } catch (e2) {
    if (!switched) { setProp_('MAINTENANCE_MODE', wasOn ? 'true' : 'false'); clearSysCaches_(); }
    log_(switched ? 'Đã trỏ sang bản khôi phục nhưng còn bước lỗi; app đang ở chế độ bảo trì. Gửi nhật ký này cho người code.' : 'Chưa khôi phục: dữ liệu đang dùng không đổi.');
    throw e2;
  }
  Utilities.sleep(RESTORE_DRAIN_MS_);
  setMaintenance_(wasOn);
  clearSysCaches_();
  var fl = null;
  try { fl = restoreFiles_(RESTORE_FILES_MS_); } catch (e3) { log_('Lấy tệp ra khỏi thùng rác: ' + (e3 && e3.message) + ' (việc nền làm tiếp).'); }
  log_('Đã khôi phục dữ liệu về bản ' + ref + ' (sao lưu lúc ' + String(m.created_at).slice(0, 16).replace('T', ' ') + '): ' + (out.counts.Items || 0) + ' biểu, ' + (out.counts.Records || 0) + ' hồ sơ.' +
    (fl && fl.left ? ' Còn ' + fl.left + ' tệp đang lấy lại (việc nền làm tiếp).' : '') + (fl && fl.bad ? ' ' + fl.bad + ' tệp không còn trên Drive.' : ''));
  log_('Bảng tính trước khi khôi phục vẫn còn trong thư mục ' + NAME_PREFIX + 'HeThong, tên có "(thay …)". Mọi người phải đăng nhập lại. Vào app xem lại số liệu, người dùng, rồi bấm Sao lưu ngay.');
  return out;
}

/**
 * Hai thứ của dữ liệu đang dùng phải giữ qua lần khôi phục (đọc được thì giữ, bảng tính đã mất thì thôi): bộ đếm mã (mã đã cấp sau lần sao
 * lưu có thể đã ghi trên giấy, không cấp lại cho hồ sơ khác) và nhật ký thư (thư đã gửi không gửi lại).
 */
function restoreKeep_() {
  var out = { seqs: {}, mails: null };
  try {
    var st = readState_().map;
    Object.keys(st).forEach(function (k) { if (k.indexOf('code_seq.') === 0) out.seqs[k] = Number(st[k]) || 0; });
    out.mails = readRows_('NotificationLogs');
  } catch (e) { log_('Không đọc được bảng tính đang dùng (' + String(e && e.message || e).slice(0, 80) + '): khôi phục không giữ bộ đếm mã và nhật ký thư.'); }
  return out;
}

/** Nhật ký thư của dữ liệu trước khi khôi phục thay cho nhật ký trong bản sao; thư chưa gửi thì bỏ (còn cần thì lần gửi sau tự xếp lại) */
function restoreMail_(mails) {
  if (!mails || !mails.length) return;
  resetRewrite_('NotificationLogs', mails.map(function (n) {
    if (n.status === 'QUEUED') { n.status = 'SKIPPED'; n.error_code = 'RESTORE'; } else if (n.status === 'SENDING') n.status = 'UNKNOWN';
    return n;
  }));
}

/**
 * Tệp của dữ liệu vừa khôi phục: bản sao lưu không chứa tệp, mà Xóa sạch đã bỏ tệp vào thùng rác (Google giữ 30 ngày) → lấy ra lại. Nhiều
 * tệp thì làm dần: chỗ đang làm ở RESTORE_FILES_AT, runBackgroundJobs làm tiếp. Trả {left, bad: số tệp không mở được}; không có việc thì null.
 */
function restoreFiles_(budgetMs) {
  var at = prop_('RESTORE_FILES_AT');
  if (at === null || at === '') return null;
  var t0 = Date.now(), docs = readRows_('Documents'), i = Number(at) || 0, bad = 0;
  for (; i < docs.length && Date.now() - t0 < budgetMs; i++) {
    [docs[i].drive_file_id, docs[i].thumb_drive_file_id].forEach(function (id) {
      if (!id) return;
      try { var f = DriveApp.getFileById(String(id)); if (f.isTrashed()) f.setTrashed(false); } catch (e) { bad++; }
    });
  }
  if (i >= docs.length) delProp_('RESTORE_FILES_AT'); else setProp_('RESTORE_FILES_AT', String(i));
  return { left: docs.length - i, bad: bad };
}

/* ---------------- Action ---------------- */

/** backup.view: danh sách bản, trạng thái kiểm chứng, lần gần nhất, đang chờ chạy (C4) */
/** Bản sao lưu mất bao lâu tối đa (thời hạn trigger 6 phút + dư) trước khi coi thư mục không manifest là thất bại */
var BACKUP_RUNNING_MS_ = 30 * 60000;

/** Thư mục chưa có manifest.json: đang chạy nếu tạo chưa quá 30 phút, quá thì thất bại (trigger bị dừng giữa chừng) */
function backupRunningRef_(b, nowMs) {
  if (b.manifest) return false;
  var n = b.name;
  var t = Date.parse(n.slice(0, 10) + 'T' + n.slice(11, 13) + ':' + n.slice(13, 15) + ':00+07:00');
  return !isNaN(t) && nowMs - t < BACKUP_RUNNING_MS_;
}

function backupView_(ctx) {
  var st = readState_();
  var nowMs = now_().getTime();
  var running = false;
  var items = listBackups_().slice(0, 30).map(function (b) {
    var m = b.manifest || {};
    var total = 0;
    Object.keys(m.counts || {}).forEach(function (k) { if (!BACKUP_VOLATILE_[k]) total += m.counts[k]; });
    var isRunning = backupRunningRef_(b, nowMs);
    if (isRunning) running = true;
    return {
      ref: b.name, created_at: m.created_at || '', finished_at: m.finished_at || '', status: isRunning ? 'RUNNING' : (m.status || 'FAILED'), consistent: !!m.consistent,
      schema_version: m.schema_version || '', rows: total, documents: m.documents || 0, retry: !!m.retry,
      error: m.error || (b.manifest || isRunning ? '' : 'NO_MANIFEST'), mismatch: m.mismatch || []
    };
  });
  return {
    items: items, queued: oneShotIds_().length > 0, running: running,
    last_backup_at: stateGet_(st, 'last_backup_at', ''), last_backup_ref: stateGet_(st, 'last_backup_ref', ''), last_backup_status: stateGet_(st, 'last_backup_status', ''),
    last_restore_at: stateGet_(st, 'last_restore_at', ''), restored_from_ref: stateGet_(st, 'restored_from_ref', ''),
    backup_weekday: setting_('backup_weekday'), backup_hour: setting_('backup_hour'), keep_count: setting_('backup_keep_count'),
    mirror: { email: String(setting_('backup_mirror_email') || ''), status: stateGet_(st, 'backup_mirror_status', ''), at: stateGet_(st, 'backup_mirror_at', ''),
      error: stateGet_(st, 'backup_mirror_error', ''), folders: mirrorFolders_().map(function (f) { return f.getName(); }) }
  };
}

/** backup.run: tạo trigger chạy một lần cho backupData, trả QUEUED (C4, PIN) */
function backupRun_(ctx) {
  if (oneShotIds_().length) return { status: 'QUEUED', already: true };
  var nowMs = now_().getTime();
  if (listBackups_().some(function (b) { return backupRunningRef_(b, nowMs); })) return { status: 'QUEUED', already: true };
  withWriteLock_(function () {
    scheduleBackupOnce_(1000);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'backup.run', entity_type: 'BACKUP', entity_id: '',
      before_json: null, after_json: { status: 'QUEUED' }, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
  });
  return { status: 'QUEUED', already: false };
}


/* ---------------- Bản sao ở tài khoản Google thứ hai ----------------
 * Ba app (ISO, M&E, Checksheet) dùng chung một tài khoản Google: tài khoản bị khóa thì mất cả dữ liệu lẫn bản sao lưu.
 * Máy chủ chia sẻ (chỉ xem) thư mục Sao lưu và thư mục Dữ liệu cho tài khoản thứ hai; script SaoLuuPhu.gs chạy trong tài khoản đó
 * chép bản sao lưu VERIFIED và tệp dữ liệu về Drive của chính nó (bản chép thuộc tài khoản thứ hai, còn nguyên khi tài khoản chính
 * bị khóa). Email chỉ lưu trong Settings của máy chủ, không ghi vào mã (repo public). */

/** "abcdef@example.com" → "ab***@example.com" (nhật ký, trạng thái hệ thống) */
function maskEmail_(e) {
  var m = /^([^@]{0,2})[^@]*(@.*)$/.exec(String(e || ''));
  return m ? m[1] + '***' + m[2] : '';
}

/** Thư mục chia sẻ cho tài khoản thứ hai: Sao lưu (bản sao bảng tính) và Dữ liệu (tệp PDF, ảnh, logo) */
function mirrorFolders_() {
  var out = [backupRoot_()];
  try { out.push(appFolder_()); } catch (e) { /* chưa có thư mục dữ liệu */ }
  return out;
}

function hasViewer_(folder, email) {
  var e = String(email).toLowerCase();
  var list = folder.getViewers().concat(folder.getEditors());
  for (var i = 0; i < list.length; i++) if (String(list[i].getEmail()).toLowerCase() === e) return true;
  return false;
}

/**
 * Chia sẻ (chỉ xem) các thư mục cho email; bỏ chia sẻ email cũ nếu đổi. Trả {status: 'OK'|'FAILED', error}.
 * Không gọi trong khóa ghi (Drive chậm). Google gửi thư báo chia sẻ một lần cho tài khoản thứ hai.
 */
function backupMirrorShare_(email, oldEmail) {
  var err = '';
  mirrorFolders_().forEach(function (f) {
    try {
      if (oldEmail && String(oldEmail).toLowerCase() !== String(email || '').toLowerCase()) { try { f.removeViewer(oldEmail); } catch (e0) { /* chưa từng chia sẻ */ } }
      if (email && !hasViewer_(f, email)) f.addViewer(email);
    } catch (e) {
      err = (f.getName() + ': ' + String(e && e.message || e)).slice(0, 180);
    }
  });
  return { status: email ? (err ? 'FAILED' : 'OK') : 'OFF', error: err };
}

function noteMirror_(r, by) {
  withWriteLock_(function () {
    var st = readState_();
    stateWrite_(st, { backup_mirror_status: ['STRING', r.status], backup_mirror_at: ['DATETIME', isoVN_(now_())], backup_mirror_error: ['STRING', r.error || ''] }, by || SYSTEM_USER);
  });
  cache_().remove('sys:state');
}

/** Sau mỗi lần sao lưu: kiểm lại chia sẻ (thư mục mới nằm trong thư mục đã chia sẻ nên tự được xem) */
function backupMirrorEnsure_() {
  var email = String(setting_('backup_mirror_email') || '');
  if (!email) return null;
  var r = backupMirrorShare_(email, '');
  noteMirror_(r, SYSTEM_USER);
  return r;
}

/** backup.mirror.set {email} (cấp 4, PIN): đặt / đổi / bỏ ('' ) tài khoản thứ hai, chia sẻ ngay và báo kết quả */
function backupMirrorSet_(ctx) {
  var p = ctx.req.payload || {};
  var email = trimStr_(p.email).toLowerCase();
  if (email && (!EMAIL_RE_.test(email) || email.length > 120)) throw validationError_([fieldError_('email', 'INVALID_VALUE')]);
  var old = String(setting_('backup_mirror_email') || '');
  var owner = '';
  try { owner = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { owner = ''; }
  if (email && owner && email === owner) throw validationError_([fieldError_('email', 'MIRROR_SAME_ACCOUNT')]);
  var r = backupMirrorShare_(email, old);
  withWriteLock_(function () {
    writeSetting_('backup_mirror_email', email, ctx.user.user_id);
    writeAudit_({ user_id: ctx.user.user_id, device_id: ctx.req.device_id, action: 'backup.mirror.set', entity_type: 'BACKUP', entity_id: 'mirror',
      before_json: { email: maskEmail_(old) }, after_json: { email: maskEmail_(email), status: r.status, error: r.error }, operation_id: ctx.req.operation_id || '', auth_basis: authBasis_(ctx) });
  });
  noteMirror_(r, ctx.user.user_id);
  return { email: email, status: r.status, error: r.error, folders: mirrorFolders_().map(function (f) { return f.getName(); }) };
}
