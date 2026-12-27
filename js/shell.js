// Khung app sau đăng nhập (không logo công ty): header, nav 5 nút iPhone, menu trái web
import { bi, biText, esc, fmtDate, fmtDateTime, session, badge, L } from './core.js';
import { ICON, h, $, $$ } from './ui.js';
import { isIosSafariTab } from './auth.js';
import { modOn, modulesOff } from './data.js';

/** Nav dưới của iPhone (5 nút): Trang chủ · Danh mục · nút giữa (mainBtn) · Hồ sơ · Tài khoản */
const NAV = [
  { key: 'home', label: 'nav.home', icon: 'home', path: '/' },
  { key: 'catalog', label: 'nav.catalog', icon: 'library', path: '/catalog' },
  { key: 'scan', label: 'nav.scan', icon: 'scan' },
  { key: 'records', label: 'nav.records', icon: 'file', path: '/records' },
  { key: 'account', label: 'nav.account', icon: 'user', path: '/account' }
];
/**
 * Menu trái của web (lvl: cấp tối thiểu để hiện; soon: màn của phiên/đợt sau — hiện mờ "Sắp có · 即将推出").
 * Excel: cấp 3 xuất danh mục bộ phận mình; Thư ký ISO, cấp 4 nhập/xuất toàn bộ.
 */
export const SIDE = [
  { key: 'home', label: 'nav.home', icon: 'home', path: '/', lvl: 1 },
  { key: 'catalog', label: 'nav.catalog', icon: 'library', path: '/catalog', lvl: 1 },
  { key: 'templates', label: 'nav.templates', icon: 'folder', path: '/templates', lvl: 1 },
  { key: 'ready', label: 'nav.ready', icon: 'check', path: '/ready', lvl: 2 },
  { key: 'versions', label: 'nav.versions', icon: 'edit', path: '/versions', lvl: 2 },
  { key: 'records', label: 'nav.records', icon: 'file', path: '/records', lvl: 2 },
  { key: 'coverage', label: 'nav.coverage', icon: 'checklist', path: '/coverage', lvl: 2 },
  { key: 'requests', label: 'nav.requests', icon: 'edit', path: '/requests', lvl: 2 },
  { key: 'dist', label: 'nav.dist', icon: 'archive', path: '/dist', lvl: 2 },
  { key: 'labels', label: 'nav.labels', icon: 'qr', path: '/labels', lvl: 2 },
  { key: 'excel', label: 'nav.excel', icon: 'excel', path: '/excel', lvl: 3 },
  { key: 'reports', label: 'nav.reports', icon: 'reports', path: '/reports', lvl: 1 },
  { key: 'capa', label: 'nav.capa', icon: 'repairs', path: '/capa', lvl: 2 },
  { key: 'ncr', label: 'nav.ncr', icon: 'alert', path: '/ncr', lvl: 2 },
  { key: 'audits', label: 'nav.audits', icon: 'inspections', path: '/audits', lvl: 2 },
  { key: 'mreview', label: 'nav.mreview', icon: 'trend', path: '/mreview', lvl: 3 },
  { key: 'account', label: 'nav.account', icon: 'user', path: '/account', lvl: 1 }
];

/** Nhóm chức năng (25/11/2026, người dùng thấy menu dài): menu trái mở / đóng theo nhóm, trang "Tất cả chức năng" xếp theo nhóm.
 *  Trang chủ, Tài khoản đứng ngoài nhóm. SIDE_SHORT: tên ngắn ở menu trái (tên đầy đủ vẫn là tiêu đề màn). */
export const SIDE_GROUPS = [
  { key: 'docs', label: 'side.grp.docs', items: ['catalog', 'templates', 'versions', 'requests', 'dist', 'labels'] },
  { key: 'rec', label: 'side.grp.rec', items: ['ready', 'records', 'coverage', 'capa', 'ncr', 'audits', 'mreview'] },
  { key: 'tools', label: 'side.grp.tools', items: ['reports', 'excel'] }
];
const SIDE_SHORT = { requests: 'side.short.requests', dist: 'side.short.dist', ncr: 'tile.ncr' };
// Kết nối M&E / Checksheet (chỉ cài một lần): từ d4.18 chỉ còn ở Tài khoản → Quản trị.
export const groupOf = (key) => (SIDE_GROUPS.find((g) => g.items.includes(key)) || {}).key || '';
// Mở / đóng nhóm (26/11/2026, người dùng: "mỗi lần vào các tab đều mở ra như này"): chỉ một nhóm mở — nhóm của màn đang xem;
// sang màn ở nhóm khác thì nhóm cũ tự gập; Trang chủ, Tài khoản: gập hết. Bấm tên nhóm để xem nhóm khác (nhóm đang mở gập lại). Không nhớ trên máy.

export const isWide = () => window.matchMedia('(min-width: 900px)').matches;

/** Menu trái: Trang chủ · 3 nhóm (bấm tên nhóm để mở / đóng) · Tài khoản */
function sideHtml(lvl, sec) {
  const shown = SIDE.filter((it) => modOn(it.key)).filter((it) => lvl >= it.lvl || (['excel', 'versions', 'records', 'coverage', 'ready', 'requests', 'dist', 'labels', 'capa', 'ncr', 'audits', 'mreview'].includes(it.key) && sec) || (it.key === 'audits' && session.user && session.user.auditor));
  const item = (it) => `<a class="side-item${it.soon ? ' soon' : ''}" href="#${it.path}" data-nav="${it.key}">${ICON[it.icon]}<span class="side-label">${bi(SIDE_SHORT[it.key] || it.label)}${it.soon ? `<span class="tag soon">${bi('soon.tag')}</span>` : ''}</span></a>`;
  const byKey = new Map(shown.map((it) => [it.key, it]));
  const groups = SIDE_GROUPS.map((g) => {
    const list = g.items.map((k) => byKey.get(k)).filter(Boolean);
    if (!list.length) return '';
    return `<div class="side-grp" data-grp="${g.key}"><button type="button" class="side-grp-h" aria-expanded="false"><span class="side-grp-label">${bi(g.label)}</span><span class="side-grp-badge" hidden></span>${ICON.chevron}</button>
      <div class="side-grp-items">${list.map(item).join('')}</div></div>`;
  }).join('');
  return `${byKey.has('home') ? item(byKey.get('home')) : ''}${groups}<hr>${byKey.has('account') ? item(byKey.get('account')) : ''}`;
}

/**
 * Nút lớn giữa nav iPhone và cuối menu web (d4.18): không dán tem QR (mục In tem QR đang ẩn) thì là Nộp hồ sơ — việc làm nhiều nhất;
 * cấp 1 không nộp hồ sơ → Kho tệp mẫu. Đang dùng tem → Quét như cũ.
 */
export function mainBtn(lvl, sec) {
  if (modOn('labels')) return { act: 'scan', icon: 'scan', label: 'nav.scan', wide: 'nav.scan_qr' };
  if (lvl >= 2 || sec) return { act: 'submit', icon: 'upload', label: 'nav.submit', wide: 'item.submit_record', path: '/record/new' };
  return { act: 'templates', icon: 'folder', label: 'nav.templates_short', wide: 'nav.templates', path: '/templates' };
}

/**
 * Dựng khung. opts: {env, onScan}. Trả API {view, setScreen, setActive, setSync, setBadge, setSessionWarn}
 */
export function mountShell(root, { env, onScan }) {
  const lvl = Number(session.user && session.user.role_level) || 0;
  const sec = !!(session.user && session.user.iso_secretary);
  const el = h(`<div class="app">
    <aside class="side" aria-label="${esc(biText('menu.title'))}">
      <div class="side-title">${bi('menu.title')}</div>
      <nav class="side-nav"></nav>
      <button type="button" class="scan-btn side-scan" id="side-scan"></button>
    </aside>
    <div class="frame">
      <header class="hdr">
        <button type="button" class="icon-btn hdr-back" id="hdr-back" aria-label="${esc(biText('btn.back'))}" hidden>${ICON.back}</button>
        <h1 class="hdr-title" id="hdr-title"></h1>
        ${env === 'THU' ? `<span class="tag env">${bi('tag.env_test')}</span>` : ''}
        <span class="hdr-space"></span>
        <div class="hdr-actions" id="hdr-actions"></div>
        <button type="button" class="hdr-status" id="hdr-status"></button>
      </header>
      <div class="strip offline" id="st-offline" hidden>${ICON.wifiOff}<span id="st-offline-text"></span></div>
      ${isIosSafariTab() ? `<div class="strip warn" id="st-safari"><span>${bi('sync.safari_tab')}</span></div>` : ''}
      <div class="strip warn" id="st-session" hidden></div>
      <main class="view" id="view"></main>
    </div>
    <nav class="bnav" aria-label="${esc(biText('menu.title'))}">
      ${NAV.map((n) => {
        if (n.key === 'scan') return `<button type="button" class="bnav-item bnav-scan" id="bnav-scan"></button>`;
        return `<button type="button" class="bnav-item" data-nav="${n.key}" data-path="${n.path}">${ICON[n.icon]}<span class="bnav-label">${bi(n.label)}</span></button>`;
      }).join('')}
    </nav>
  </div>`);
  root.replaceChildren(el);
  const view = $('#view', el);
  let backTarget = null, onBack = null, screenHash = null;

  el.addEventListener('click', (e) => {
    const nb = e.target.closest('.bnav-item[data-path]');
    if (nb) {
      e.preventDefault();
      // Bấm lại nút của màn đang mở: lên đầu trang
      if (location.hash === '#' + nb.dataset.path) { view.scrollTop = 0; window.scrollTo(0, 0); }
      import('./router.js').then((r) => r.navigate(nb.dataset.path));
    }
  });
  // Nhóm menu trái: chỉ một nhóm mở (grp rỗng = gập hết)
  const openOnly = (grp) => $$('.side-grp', el).forEach((g) => {
    const on = g.dataset.grp === grp;
    g.classList.toggle('open', on);
    $('.side-grp-h', g).setAttribute('aria-expanded', String(on));
  });
  $('.side-nav', el).addEventListener('click', (e) => {
    const b = e.target.closest('.side-grp-h');
    if (!b) return;
    const g = b.closest('.side-grp');
    openOnly(g.classList.contains('open') ? '' : g.dataset.grp);
  });
  let activeKey = null, modSig = null, mid = null;
  const badges = {};
  /** Số đỏ trên tên nhóm = tổng số đỏ của các mục trong nhóm (thấy cả khi nhóm đang đóng) */
  const groupBadges = () => $$('.side-grp', el).forEach((g) => {
    const n = $$('.side-item .nav-badge', g).reduce((a, x) => a + (parseInt(x.textContent, 10) || 0), 0);
    const b = $('.side-grp-badge', g);
    b.hidden = !n;
    b.textContent = n > 99 ? '99+' : String(n || '');
  });
  const onMid = () => {
    if (!mid.path) { if (onScan) onScan(); return; }
    if (location.hash === '#' + mid.path) { view.scrollTop = 0; window.scrollTo(0, 0); }
    import('./router.js').then((r) => r.navigate(mid.path));
  };
  $('#bnav-scan', el).addEventListener('click', onMid);
  $('#side-scan', el).addEventListener('click', onMid);
  $('#hdr-back', el).addEventListener('click', () => { if (onBack) onBack(backTarget); });
  $('#hdr-status', el).addEventListener('click', () => import('./router.js').then((r) => r.navigate('/account')));

  const api = {
    root: el,
    view,
    /** title: khóa từ điển hoặc cặp [vi, zh]; back: đường dẫn màn cha (null = không có nút); actions: [{icon, label, onClick, id, disabled}] */
    setScreen({ title, back = null, actions = [], home = false, wide = false }) {
      el.classList.toggle('is-home', !!home);
      el.classList.toggle('is-wide-page', !!wide);
      const pair = Array.isArray(title) ? title : (L[title] || [String(title), '']);
      $('#hdr-title', el).innerHTML = `<span class="vi">${esc(pair[0])}</span><span class="sep"> · </span><span class="zh">${esc(pair[1] || '')}</span>`;
      document.title = pair[0] ? `${pair[0]} · ${pair[1] || ''}` : 'ISO';
      backTarget = back;
      $('#hdr-back', el).hidden = back === null;
      const box = $('#hdr-actions', el);
      box.innerHTML = '';
      actions.slice(0, 2).forEach((a) => {
        const b = h(`<button type="button" class="icon-btn" ${a.id ? `id="${a.id}"` : ''} aria-label="${esc(a.label)}" title="${esc(a.label)}">${ICON[a.icon] || ''}</button>`);
        if (a.disabled) b.disabled = true;
        b.addEventListener('click', a.onClick);
        box.appendChild(b);
      });
      // Sang màn khác (đổi địa chỉ) thì lên đầu trang; vẽ lại cùng màn giữ chỗ đang xem
      const hash = location.hash || '#/';
      if (hash !== screenHash) { screenHash = hash; view.scrollTop = 0; window.scrollTo(0, 0); }
    },
    setBackHandler(fn) { onBack = fn; },
    /** Menu trái và nút giữa theo các chức năng đang hiện; Quản trị vừa đổi Ẩn / hiện chức năng thì vẽ lại, giữ nhóm đang mở và số đỏ */
    applyModules() {
      const sig = modulesOff().join(',');
      if (sig === modSig) return;
      modSig = sig;
      mid = mainBtn(lvl, sec);
      $('.side-nav', el).innerHTML = sideHtml(lvl, sec);
      $('#side-scan', el).innerHTML = `${ICON[mid.icon]}<span>${bi(mid.wide)}</span>`;
      $('#bnav-scan', el).innerHTML = `<span class="bnav-scan-box">${ICON[mid.icon]}</span><span class="bnav-label">${bi(mid.label)}</span>`;
      ['#side-scan', '#bnav-scan'].forEach((x) => { $(x, el).dataset.act = mid.act; });
      const act = activeKey;
      if (act !== null) { activeKey = null; api.setActive(act); }
      Object.keys(badges).forEach((k) => api.setBadge(k, badges[k]));
    },
    /** Số đỏ trên mục điều hướng (việc chờ xử lý — phiên 1b, 1c); 0 thì ẩn */
    setBadge(key, n) {
      badges[key] = n;
      $$(`[data-nav="${key}"]`, el).forEach((x) => {
        let b = x.querySelector('.nav-badge');
        if (!n) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; x.appendChild(b); }
        b.textContent = n > 99 ? '99+' : String(n);
        b.title = biText('pend.count', { N: n });
      });
      groupBadges();
    },
    setActive(key) {
      $$('[data-nav]', el).forEach((x) => x.classList.toggle('active', x.dataset.nav === key));
      // Sang màn khác: chỉ mở nhóm của màn đó (vẽ lại cùng màn thì giữ nguyên nhóm người dùng vừa bấm mở)
      if (key === activeKey) return;
      activeKey = key;
      openOnly(groupOf(key));
    },
    /** Trạng thái đồng bộ ở góc phải header (web) */
    setSync({ offline, maintenance = false, lastSync, queued = 0, problems = 0 }) {
      const u = session.user || {};
      const lv = Number(u.role_level) || 0;
      const off = offline || maintenance;
      const pill = maintenance ? 'sync.maintenance' : offline ? 'sync.offline' : 'sync.online';
      $('#hdr-status', el).innerHTML = `<span class="pill ${off ? 't-red' : 't-green'}">${off ? ICON.wifiOff : ICON.sync}<span>${bi(pill)}</span></span>
        <span class="hdr-sync muted">${bi('sync.last')}: ${esc(fmtDateTime(lastSync) || '—')}${queued ? ` · ${bi('sync.queued_count', { N: queued })}` : ''}${problems ? ` · <span class="t-red-text">${bi('sync.failed')} ${problems}</span>` : ''}</span>
        <span class="hdr-user"><strong>${esc(u.display_name || '')}</strong> ${lv ? badge('level.' + lv) : ''}</span>`;
      const strip = $('#st-offline', el);
      strip.hidden = !off;
      $('#st-offline-text', el).innerHTML = `${bi(maintenance ? 'sys.maintenance_strip' : 'sync.offline')} — ${bi('sync.last')}: ${esc(fmtDateTime(lastSync) || '—')}${queued ? ` · ${bi('sync.queued_count', { N: queued })}` : ''}`;
    },
    /** Dải "Phiên sắp hết hạn" từ session_warn_days ngày trước hạn */
    setSessionWarn(expiresAt, onRelogin) {
      const s = $('#st-session', el);
      const warnDays = Number(session.settings.session_warn_days || 3);
      const t = Date.parse(expiresAt || '');
      if (!t || t - Date.now() > warnDays * 86400000) { s.hidden = true; return; }
      s.hidden = false;
      s.innerHTML = `<span>${bi('auth.session_warn', { D: fmtDate(expiresAt) })}</span><button type="button" class="btn tiny" id="st-relogin">${bi('btn.relogin')}</button>`;
      $('#st-relogin', s).addEventListener('click', onRelogin);
    }
  };
  api.applyModules();
  return api;
}
