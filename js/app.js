// Điều khiển app sau đăng nhập: khung, định tuyến, đồng bộ nền, quét tem QR của biểu
import { bi, esc, session, resMsg } from './core.js';
import { getMeta, pullChanges, queueItems, flushQueue, takeWriteChanges } from './sync.js';
import { mountShell, isWide } from './shell.js';
import { route, match, currentPath, queryParams, navigate, back, startRouter, refresh, lastNavKind } from './router.js';
import { invalidate, boot as bootData, today, modOn } from './data.js';
import { toast, dialog, reloadFreshHtml, wireReloadFresh, resetListChunks } from './ui.js';
import { openScanner, parseScan, resolveScan, qrStateText } from './scan.js';
import { pendingFor } from './pending.js';
import { syncBg } from './bg.js';
import { typed, isTyped, retype } from './keep.js';

export const app = {
  shell: null,
  offline: false,
  /** máy chủ đang bảo trì (SYSTEM_MAINTENANCE): chỉ xem dữ liệu trên máy */
  maintenance: false,
  /** do main.js gán: đăng xuất, đăng nhập lại, xử lý lỗi phiên */
  onLogout: null,
  onRelogin: null,
  onSessionError: null
};

let lastWide = null;
let renderSeq = 0;
let shownDay = '', badgeDay = ''; // ngày của màn đang hiện, của số việc chờ

async function renderRoute() {
  const seq = ++renderSeq;
  const path = currentPath();
  const m = match(path);
  const shell = app.shell;
  if (!m) { navigate('/', { replace: true }); return; }
  shell.setActive(m.route.opts.nav || '');
  shell.setBackHandler((target) => back(target || '/'));
  const main = shell.view;
  main.className = 'view';
  shownDay = today();
  // Mỗi địa chỉ một khung nội dung riêng: màn trước tải chậm xong muộn chỉ vẽ vào khung cũ đã gỡ
  const hash = location.hash || '#/';
  let view = main.firstElementChild;
  const redraw = !!view && view.classList.contains('view-page') && view.dataset.hash === hash;
  if (!redraw) {
    const fresh = document.createElement('div');
    fresh.className = 'view-page';
    fresh.dataset.hash = hash;
    main.replaceChildren(fresh);
    view = fresh;
    view.innerHTML = '<div class="loading"><div class="spinner small" aria-hidden="true"></div></div>';
  }
  const mod = path.split('/').slice(0, 2).join('/');
  const kind = lastNavKind();
  const entered = mod !== main.dataset.path && kind !== 'pop' && kind !== 'refresh';
  if (entered) resetListChunks();
  main.dataset.path = mod;
  // Màn đã bị thay không được đổi tiêu đề/nút trên header nữa
  const pageShell = Object.assign(Object.create(shell), { setScreen: (o) => { if (seq === renderSeq) shell.setScreen(o); } });
  try {
    await m.route.handler(view, { params: m.params, query: Object.fromEntries(queryParams()), shell: pageShell, app, seq, entered, isCurrent: () => seq === renderSeq });
  } catch (e) {
    if (seq !== renderSeq) return;
    view.innerHTML = `<div class="card"><p class="banner warn">${bi('err.client')}: ${esc(e && e.message)}</p>${reloadFreshHtml()}</div>`;
    wireReloadFresh(view);
    console.error(e);
  }
}

/** Cập nhật dải đồng bộ và số việc chờ */
export async function updateSyncStatus() {
  if (!app.shell) return;
  const q = await queueItems().catch(() => []);
  const mine = q.filter((o) => o.user_id === (session.user && session.user.user_id) && o.dataset_epoch === session.epoch);
  const problems = mine.filter((o) => o.state === 'CONFLICT' || o.state === 'REJECTED').length;
  app.shell.setSync({ offline: app.offline || !navigator.onLine, maintenance: !!app.maintenance, lastSync: await getMeta('last_sync'), queued: mine.length - problems, problems });
  app.shell.applyModules(); // Quản trị vừa ẩn / hiện chức năng: menu và nút giữa đổi theo
  // Số đỏ trên Trang chủ (iPhone) và mục Phiên bản (web): việc chờ bạn xử lý
  try {
    const p = await pendingFor();
    if (!app.shell) return;
    app.shell.setBadge('home', p.total);
    app.shell.setBadge('versions', p.review.length + p.issue.length + p.returned.length);
    app.shell.setBadge('records', p.rec_returned.length);
    app.shell.setBadge('requests', p.req_review.length + p.req_todo.length);
    app.shell.setBadge('dist', p.dist_due.length);
    app.shell.setBadge('capa', p.capa_acts.length + p.capa_verify.length + p.capa_owner.length + p.capa_reply.length);
    app.shell.setBadge('ncr', p.ncr_decide.length + p.ncr_due.length + p.ncr_capa.length);
    app.shell.setBadge('mreview', p.mr_decisions.length + p.mr_late.length + p.mr_prepare.length);
    app.shell.setBadge('audits', p.aud_review.length + p.aud_returned.length + p.aud_soon.length + p.aud_doing.length + p.aud_plan.length +
      p.aud_report.length + p.aud_capa.length + p.aud_close.length);
  } catch (e) { /* không chặn */ }
}

let syncing = null;

async function runSync() {
  const f = await flushQueue();
  if (f.stopped_code === 'SYSTEM_MAINTENANCE') { await setMaintenance(true); return { ok: false, code: f.stopped_code, committed: f.committed }; }
  if (f.stopped_code && app.onSessionError && await app.onSessionError({ code: f.stopped_code, data: f.response && f.response.data })) return { ok: false, code: f.stopped_code, handled: true, committed: f.committed };
  const r = await pullChanges();
  if (r.code === 'SYSTEM_MAINTENANCE') { await setMaintenance(true); return { ...r, committed: f.committed }; }
  invalidate();
  const wasOff = app.offline;
  if (r.code !== 'NETWORK_ERROR') app.offline = false; // máy chủ đã trả lời
  if (r.ok && app.maintenance) { app.maintenance = false; toast(bi('sys.maintenance_over'), 'ok'); }
  await updateSyncStatus();
  if (!r.ok) {
    if (app.onSessionError && await app.onSessionError(r)) return { ...r, handled: true, committed: f.committed };
    return { ...r, committed: f.committed };
  }
  syncBg(); // ảnh nền riêng (Quản trị → Ảnh nền) đổi thì tải ở nền
  return { ok: true, committed: f.committed, applied: r.applied || (wasOff ? 1 : 0) }; // vừa nối lại: vẽ lại màn xem (nút cần mạng sáng lên)
}

/** Máy chủ đang bảo trì: app chỉ xem dữ liệu trên máy; mỗi phút hỏi lại */
export async function setMaintenance(on) {
  app.maintenance = on;
  if (on) app.offline = true;
  await updateSyncStatus();
}

let rechecking = false;
async function recheckMaintenance() {
  if (!app.shell || !app.maintenance || rechecking || !navigator.onLine || document.visibilityState !== 'visible') return;
  rechecking = true;
  try {
    const r = await syncNow({ quiet: true });
    if (r && r.ok) refresh();
  } finally { rechecking = false; }
}
setInterval(recheckMaintenance, 60000);

/**
 * Đồng bộ ngay: gửi hàng chờ rồi lấy thay đổi. Trả {ok, code, committed}.
 * Hai lần gọi trùng nhau dùng chung một lượt, không gửi hai lần.
 */
export async function syncNow({ quiet = false } = {}) {
  if (!navigator.onLine) { if (!quiet) toast(bi('sync.need_network'), 'err'); return { ok: false, code: 'NETWORK_ERROR' }; }
  const r = await (syncing || (syncing = runSync().finally(() => { syncing = null; })));
  if (!r.ok) { if (!quiet && !r.handled) toast(esc(resMsg(r)), 'err'); return r; }
  if (r.committed) toast(bi('sync.committed_n', { N: r.committed }), 'ok');
  else if (!quiet) toast(bi('sync.done'), 'ok');
  return r;
}

/** Sau một thao tác ghi COMMITTED: lấy thay đổi (dùng luôn thay đổi máy chủ gửi kèm phản hồi ghi nếu cùng cursor) */
export async function afterCommit() {
  const r = await pullChanges({ first: takeWriteChanges(await getMeta('cursor')) });
  invalidate();
  await updateSyncStatus();
  return r;
}

/** Quét tem QR từ nav/menu: tem của biểu (…/ISO/#/f/<mã>?r=<lần>) hoặc nhập tay mã biểu */
export function scanAndOpen() {
  openScanner({
    onResult: async (raw, info) => {
      const r = await resolveScan(parseScan(raw, info.manual));
      await openResolved(r);
    }
  });
}

export async function openResolved(r, { replace = false } = {}) {
  if (r.qr_state === 'OK' && r.item_id) { navigate('/item/' + encodeURIComponent(r.item_id) + (r.rev ? '?r=' + encodeURIComponent(r.rev) : ''), { replace }); return; }
  await dialog({
    title: bi('nav.scan'),
    body: `<p>${bi(qrStateText(r.qr_state) || 'qr_unavailable')}</p>${r.qr_state === 'FOREIGN' && r.raw ? `<p class="raw">${esc(r.raw.slice(0, 300))}</p>` : ''}`,
    actions: [{ label: bi('btn.close'), kind: 'primary', value: true }]
  });
}

function registerRoutes() {
  const lazy = (mod, fn) => async (view, ctx) => { const m = await import(mod); return m[fn](view, ctx); };
  // Màn của chức năng đang ẩn (d4.18): mở bằng đường dẫn cũ thì báo mục đang ẩn, dữ liệu vẫn còn (chi tiết một phiên bản vẫn xem được)
  const mod = (key, h) => async (view, ctx) => (modOn(key) ? h(view, ctx) : (await import('./pages/modules.js')).renderHidden(view, ctx, key));
  route('/', lazy('./pages/home.js', 'renderHome'), { nav: 'home' });
  route('/menu', lazy('./pages/home.js', 'renderMenu'), { nav: 'home' });
  route('/catalog', lazy('./pages/catalog.js', 'renderCatalog'), { nav: 'catalog' });
  route('/item/new', lazy('./pages/item.js', 'renderItemForm'), { nav: 'catalog' });
  route('/item/:id/edit', lazy('./pages/item.js', 'renderItemForm'), { nav: 'catalog' });
  route('/item/:id', lazy('./pages/item.js', 'renderItem'), { nav: 'catalog' });
  route('/versions', mod('versions', lazy('./pages/version.js', 'renderVersions')), { nav: 'versions' });
  route('/version/new/:item', mod('versions', lazy('./pages/version.js', 'renderVersionNew')), { nav: 'catalog' });
  route('/version/:id', lazy('./pages/version.js', 'renderVersion'), { nav: 'catalog' });
  route('/records', lazy('./pages/records.js', 'renderRecords'), { nav: 'records' });
  route('/record/new', lazy('./pages/records.js', 'renderRecordNew'), { nav: 'records' });
  route('/record/:id', lazy('./pages/records.js', 'renderRecord'), { nav: 'records' });
  route('/excel', lazy('./pages/excel.js', 'renderExcel'), { nav: 'excel' });
  route('/excel/batch/:id', lazy('./pages/excel.js', 'renderBatch'), { nav: 'excel' });
  route('/coverage', lazy('./pages/coverage.js', 'renderCoverage'), { nav: 'coverage' });
  route('/reports', lazy('./pages/reports.js', 'renderReports'), { nav: 'reports' });
  route('/requests', mod('requests', lazy('./pages/docreq.js', 'renderRequests')), { nav: 'requests' });
  route('/request/new', mod('requests', lazy('./pages/docreq.js', 'renderRequestNew')), { nav: 'requests' });
  route('/request/:id', mod('requests', lazy('./pages/docreq.js', 'renderRequest')), { nav: 'requests' });
  route('/dist', mod('dist', lazy('./pages/dist.js', 'renderDist')), { nav: 'dist' });
  route('/dist/new/:item', mod('dist', lazy('./pages/dist.js', 'renderDistNew')), { nav: 'dist' });
  route('/labels', mod('labels', lazy('./pages/labels.js', 'renderLabels')), { nav: 'labels' });
  route('/templates', lazy('./pages/tpl.js', 'renderTemplates'), { nav: 'templates' });
  // Kiểm tra ISO (25/11/2026): biểu đã có / còn thiếu khi có đoàn đánh giá
  route('/ready', lazy('./pages/ready.js', 'renderReady'), { nav: 'ready' });
  route('/templates/upload', lazy('./pages/tpl.js', 'renderTplUpload'), { nav: 'templates' });
  // Khắc phục (Đợt 3, phiên 3a)
  route('/capa', mod('capa', lazy('./pages/capa.js', 'renderCapas')), { nav: 'capa' });
  route('/capa/new', mod('capa', lazy('./pages/capa.js', 'renderCapaForm')), { nav: 'capa' });
  route('/capa/:id/edit', mod('capa', lazy('./pages/capa.js', 'renderCapaForm')), { nav: 'capa' });
  route('/capa/:id', mod('capa', lazy('./pages/capa.js', 'renderCapa')), { nav: 'capa' });
  // Sản phẩm không phù hợp (Đợt 3, phiên 3c)
  route('/ncr', mod('ncr', lazy('./pages/ncr.js', 'renderNcrs')), { nav: 'ncr' });
  route('/ncr/new', mod('ncr', lazy('./pages/ncr.js', 'renderNcrForm')), { nav: 'ncr' });
  route('/ncr/:id/edit', mod('ncr', lazy('./pages/ncr.js', 'renderNcrForm')), { nav: 'ncr' });
  route('/ncr/:id', mod('ncr', lazy('./pages/ncr.js', 'renderNcr')), { nav: 'ncr' });
  // Đánh giá nội bộ (Đợt 4, phiên 4a)
  route('/audits', mod('audits', lazy('./pages/audits.js', 'renderAudits')), { nav: 'audits' });
  route('/audits/program/new', mod('audits', lazy('./pages/audits.js', 'renderProgramForm')), { nav: 'audits' });
  route('/audits/program/:id/edit', mod('audits', lazy('./pages/audits.js', 'renderProgramForm')), { nav: 'audits' });
  route('/audit/new', mod('audits', lazy('./pages/audits.js', 'renderAuditForm')), { nav: 'audits' });
  route('/audit/:id/edit', mod('audits', lazy('./pages/audits.js', 'renderAuditForm')), { nav: 'audits' });
  route('/audit/:id', mod('audits', lazy('./pages/audits.js', 'renderAudit')), { nav: 'audits' });
  // Xem xét lãnh đạo (4c)
  route('/mreview', mod('mreview', lazy('./pages/mreview.js', 'renderMreviews')), { nav: 'mreview' });
  route('/mreview/new', mod('mreview', lazy('./pages/mreview.js', 'renderMreviewForm')), { nav: 'mreview' });
  route('/mreview/:id/edit', mod('mreview', lazy('./pages/mreview.js', 'renderMreviewForm')), { nav: 'mreview' });
  route('/mreview/:id', mod('mreview', lazy('./pages/mreview.js', 'renderMreview')), { nav: 'mreview' });
  route('/links', lazy('./pages/links.js', 'renderLinks'), { nav: 'account' });
  route('/account', lazy('./pages/account.js', 'renderAccount'), { nav: 'account' });
  route('/account/drafts', lazy('./pages/drafts.js', 'renderDrafts'), { nav: 'account' });
  route('/account/conflict/:op', lazy('./pages/drafts.js', 'renderConflict'), { nav: 'account' });
  route('/admin/users', lazy('./pages/admin.js', 'renderUsers'), { nav: 'account' });
  route('/admin/depts', lazy('./pages/admin.js', 'renderDepts'), { nav: 'account' });
  route('/admin/status', lazy('./pages/admin.js', 'renderStatus'), { nav: 'account' });
  route('/admin/report-logo', lazy('./pages/admin.js', 'renderReportLogo'), { nav: 'account' });
  route('/admin/backgrounds', lazy('./pages/bg.js', 'renderBackgrounds'), { nav: 'account' });
  route('/admin/backup', lazy('./pages/admin.js', 'renderBackup'), { nav: 'account' });
  route('/admin/audit', lazy('./pages/admin.js', 'renderAudit'), { nav: 'account' });
  route('/admin/sample', lazy('./pages/admin.js', 'renderSample'), { nav: 'account' });
  route('/admin/mail', lazy('./pages/mail.js', 'renderMail'), { nav: 'account' });
  route('/admin/offdays', lazy('./pages/offdays.js', 'renderOffDays'), { nav: 'account' });
  route('/admin/modules', lazy('./pages/modules.js', 'renderModules'), { nav: 'account' });
  route('/admin/reset', lazy('./pages/sysreset.js', 'renderReset'), { nav: 'account' });
  // Tem QR của biểu: APP_BASE_URL/#/f/<qr_key>?r=<lần ban hành> (mở bằng Camera rồi chọn mở app, hoặc nút Quét)
  route('/f/:key', async (view, ctx) => {
    const r = await resolveScan(parseScan(location.href, false));
    if (r.qr_state === 'OK') { await openResolved(r, { replace: true }); return; }
    navigate('/', { replace: true });
    await openResolved(r);
  }, { nav: '' });
}

let routesReady = false;

/** Vào app (sau đăng nhập hoặc mở khóa ngoại tuyến) */
export async function enterApp(root, { offline = false, maintenance = false } = {}) {
  app.offline = offline || maintenance;
  app.maintenance = maintenance;
  invalidate();
  const b = await bootData();
  if (!routesReady) { registerRoutes(); routesReady = true; }
  app.shell = mountShell(root, { env: b.env, onScan: scanAndOpen });
  app.shell.setSessionWarn(session.expires_at, () => app.onRelogin && app.onRelogin());
  await updateSyncStatus();
  lastWide = isWide();
  startRouter(renderRoute);
  await renderRoute();
  // Vào app khi có mạng: gửi nháp của người này ở nền; ảnh nền riêng mới (nếu có) tải ở nền
  if (!offline) { sendMineInBackground(); syncBg(); }
}

async function hasMineQueued() {
  const uid = session.user && session.user.user_id;
  return !!uid && (await queueItems().catch(() => [])).some((o) => o.user_id === uid && o.dataset_epoch === session.epoch && o.state !== 'REJECTED' && o.state !== 'CONFLICT');
}

async function sendMineInBackground() {
  if (!navigator.onLine || !app.shell || !(await hasMineQueued())) return;
  refreshAfterSend(await syncNow({ quiet: true }));
}

// Màn xem (trang chủ, danh mục, chi tiết biểu, hồ sơ, tài khoản) vẽ lại sau khi tự gửi nháp xong.
// Không vẽ lại màn nhập (sửa biểu, Excel), khi đang mở hộp thoại hoặc đang gõ.
const VIEW_PAGE = /^\/(menu|catalog|coverage|item\/(?!new)[^/]+|versions|records|record\/(?!new)[^/]+|requests|request\/(?!new)[^/]+|dist|templates|ready|capa|capa\/(?!new)[^/]+|ncr|ncr\/(?!new)[^/]+|audits|audit\/(?!new)[^/]+|mreview|mreview\/(?!new)[^/]+|account(\/drafts)?)?$/; // không có /links (đang nhập link, mã)
export function refreshAfterSend(r) {
  if (!app.shell) return;
  if (!r || !(r.committed || r.applied)) return;
  redrawView();
}
/** Vẽ lại màn xem đang mở; không đụng màn nhập, hộp thoại, ô đang gõ. Trả true nếu đã vẽ lại */
function redrawView() {
  if (!app.shell || !VIEW_PAGE.test(currentPath()) || document.querySelector('.modal')) return false;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('.view')) return false;
  const form = document.querySelector('.view form');
  if (form && isTyped(form)) return false; // màn xem có ô sửa (phiếu đề nghị): đang sửa dở (d4.12)
  refresh();
  return true;
}

/**
 * Lưu bị từ chối vì người khác vừa sửa cùng hồ sơ (d4.12): tải bản mới, vẽ lại màn theo bản mới; màn sửa thì điền lại đúng các ô vừa gõ để bấm
 * Lưu là được. Trước đây chỉ báo lỗi, màn giữ bản cũ nên bấm Lưu mãi không được, muốn thoát phải bỏ hết chữ đã gõ.
 */
window.addEventListener('iso:stale', async () => {
  const view = document.querySelector('.view > .view-page');
  const form = view && view.querySelector('form');
  await afterCommit().catch(() => {});
  if (!view || !view.isConnected) return; // đã sang màn khác
  if (document.querySelector('.modal')) { toast(bi('conflict.reopen'), 'err'); return; }
  toast(bi('conflict.reloaded'), 'err');
  if (form && form.isConnected) {
    let mine = typed(form);
    const mo = new MutationObserver(() => {
      const f = view.querySelector('form');
      if (!f || f === form) return;
      mo.disconnect();
      if (!mine.size) return;
      const both = retype(f, mine);
      if (both) f.insertAdjacentHTML('afterbegin', `<p class="banner warn">${bi('conflict.both')}</p>`);
      toast(bi('conflict.kept'), both ? 'err' : 'ok');
    });
    mo.observe(view, { childList: true });
    setTimeout(() => mo.disconnect(), 10000);
    const more = () => { if (form.isConnected) mine = typed(form); }; // gõ thêm trong lúc màn đang vẽ lại
    form.addEventListener('input', more); form.addEventListener('change', more);
  }
  refresh(view);
});

// Đổi giữa bố cục iPhone và web khi xoay máy / kéo cửa sổ: vẽ lại màn xem. Màn đang nhập giữ nguyên (trước d4.11 mất ảnh, chữ vừa ghi)
window.addEventListener('resize', () => {
  if (!app.shell) return;
  const w = isWide();
  if (w === lastWide) return;
  lastWide = w;
  redrawView();
});

// App để mở qua nửa đêm: bảng kỳ, quá hạn, lịch tuần tính theo hôm nay nên màn xem đang mở vẽ lại khi sang ngày mới (d4.11)
export function onNewDay() {
  if (!app.shell || document.visibilityState !== 'visible') return;
  const t = today();
  if (shownDay === t) return;
  if (badgeDay !== t) { badgeDay = t; updateSyncStatus(); }
  redrawView(); // đang gõ / đang mở hộp thoại thì phút sau thử lại
}
setInterval(onNewDay, 60000);

window.addEventListener('online', async () => {
  app.offline = false;
  await updateSyncStatus();
  const r = app.shell && await hasMineQueued() ? await syncNow({ quiet: true }) : null;
  refreshAfterSend(r);
});
window.addEventListener('offline', () => { updateSyncStatus(); if (app.shell && currentPath().startsWith('/account')) refresh(); });

// Quay lại app/tab: lần đồng bộ cuối quá 1 phút thì lấy thay đổi của người khác; có thay đổi thì vẽ lại màn xem đang mở
let lastReturnSync = 0;
async function syncOnReturn() {
  if (app.maintenance) return recheckMaintenance();
  onNewDay();
  // Mở bằng PIN lúc máy chủ chậm (app.offline) mà điện thoại vẫn có mạng: cứ hỏi lại máy chủ, trước d4.9 không bao giờ tự nối lại
  if (!app.shell || !navigator.onLine || document.visibilityState !== 'visible') return;
  const last = Date.parse((await getMeta('last_sync')) || '') || 0;
  if (Date.now() - Math.max(last, lastReturnSync) < 60000) return;
  lastReturnSync = Date.now();
  refreshAfterSend(await syncNow({ quiet: true }));
}
document.addEventListener('visibilitychange', syncOnReturn);
window.addEventListener('focus', syncOnReturn);

/**
 * Còn mục chờ gửi mà app vẫn đang mở (sóng chập chờn, máy chủ bận): tự gửi lại mỗi phút, lỗi tiếp thì giãn dần tới 15 phút (d4.9;
 * trước đây phải thoát ra vào lại hoặc bấm Đồng bộ). Không chạy khi đang gõ.
 */
let retryWait = 1, retryLeft = 1;
export async function retryQueued() {
  if (!app.shell || app.maintenance || syncing || !navigator.onLine || document.visibilityState !== 'visible') return;
  if (!(await hasMineQueued())) { retryWait = retryLeft = 1; return; }
  if (--retryLeft > 0) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { retryLeft = 1; return; }
  refreshAfterSend(await syncNow({ quiet: true }));
  retryWait = (await hasMineQueued()) ? Math.min(15, retryWait * 2) : 1;
  retryLeft = retryWait;
}
setInterval(retryQueued, 60000);
