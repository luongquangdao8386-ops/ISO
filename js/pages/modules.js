// Ẩn / hiện chức năng (d4.18, 27/12/2026 — người dùng: app chỉ là nơi lưu giữ giấy tờ để đối ứng với ISO): Quản trị → /admin/modules. Mặc
// định ẩn 8 mục vận hành (soạn phiên bản, đề nghị, phân phối, tem QR, khắc phục, NC, đánh giá nội bộ, xem xét lãnh đạo). Chỉ ẩn khỏi
// menu, ô, chi tiết biểu, việc chờ xử lý, báo cáo, Gmail nhắc; dữ liệu còn nguyên, tích lại là hiện. Lưu một cài đặt modules_off
// (settings.edit, hỏi PIN). renderHidden: màn thay cho màn của mục đang ẩn khi mở bằng đường dẫn cũ.
import { bi, session } from '../core.js';
import { $, $$, ICON, dialog, toast } from '../ui.js';
import { recs, can, MODULES, MODULE_NEEDS, modulesOff, VERSION_OPEN } from '../data.js';
import { writeWithPin, writeFail, busy } from '../form.js';

const ICONS = { versions: 'edit', requests: 'edit', dist: 'archive', labels: 'qr', capa: 'repairs', ncr: 'alert', audits: 'inspections', mreview: 'trend' };
/** Mục → [loại dữ liệu, trạng thái còn đang làm dở] */
const DATA = {
  versions: ['VERSION', (r) => VERSION_OPEN.has(r.state)],
  requests: ['DOCREQ', (r) => r.state === 'SUBMITTED' || r.state === 'APPROVED'],
  dist: ['DIST', (r) => r.state === 'ACTIVE'],
  capa: ['CAPA', (r) => r.state === 'OPEN' || r.state === 'VERIFYING'],
  ncr: ['NCR', (r) => r.state === 'OPEN' || r.state === 'DECIDED'],
  audits: ['AUDIT', (r) => r.state !== 'CLOSED' && r.state !== 'CANCELLED'],
  mreview: ['MREVIEW', (r) => r.state === 'DRAFT']
};

let edit = null; // Set các mục đang tích Hiện mà chưa lưu: giữ khi màn vẽ lại (đồng bộ)

export async function renderModules(view, ctx) {
  const { shell, entered = true } = ctx;
  shell.setScreen({ title: 'admin.modules', back: '/account' });
  if (!(await can('settings.edit'))) { view.innerHTML = `<div class="card empty-state"><p class="muted">${bi('err.forbidden')}</p></div>`; return; }
  if (!navigator.onLine) { view.innerHTML = `<div class="card empty-state">${ICON.sync}<p class="muted">${bi('sync.need_network')}</p></div>`; return; }
  const oldServer = (session.settings || {}).modules_off === undefined;
  const saved = new Set(MODULES.filter((k) => !modulesOff().includes(k)));
  if (entered || !edit) edit = new Set(saved);
  const count = {};
  for (const k of MODULES) {
    if (!DATA[k]) continue;
    const list = (await recs(DATA[k][0])).filter((r) => !r.archived_at);
    count[k] = { n: list.length, open: list.filter(DATA[k][1]).length };
  }
  const draw = () => {
    const changed = MODULES.some((k) => edit.has(k) !== saved.has(k));
    view.innerHTML = `<div class="mods"><section class="card"><p>${bi('mod.what')}</p>${oldServer ? `<p class="banner warn small">${bi('mod.old_server')}</p>` : ''}
      <ul class="mod-list">${MODULES.map((k) => `<li><label class="mod-row${edit.has(k) ? ' on' : ''}"><input type="checkbox" value="${k}"${edit.has(k) ? ' checked' : ''}>
        <span class="mod-ic">${ICON[ICONS[k]]}</span><span class="mod-txt"><strong>${bi('nav.' + k)}</strong><span class="muted small">${bi('mod.d.' + k)}</span>
        ${count[k] && count[k].n ? `<span class="small">${bi('mod.has', { N: count[k].n })}${count[k].open ? ` · <span class="t-amber-text">${bi('mod.open', { N: count[k].open })}</span>` : ''}</span>` : ''}</span></label></li>`).join('')}</ul>
      <div class="row"><button type="button" class="btn primary" id="mod-save"${changed && !oldServer ? '' : ' disabled'}>${ICON.check}<span>${bi('btn.save')}</span></button>
        <span class="muted small">${bi(changed ? 'od.unsaved' : 'mod.keep')}</span></div></section></div>`;
    $$('.mod-row input', view).forEach((x) => x.addEventListener('change', () => {
      const k = x.value;
      if (x.checked) { edit.add(k); if (MODULE_NEEDS[k]) edit.add(MODULE_NEEDS[k]); }
      else { edit.delete(k); Object.keys(MODULE_NEEDS).forEach((m) => { if (MODULE_NEEDS[m] === k) edit.delete(m); }); }
      draw();
    }));
    $('#mod-save', view).addEventListener('click', (e) => save(e.currentTarget));
  };
  const save = async (btn) => {
    // Ẩn mục còn phiếu đang làm dở: nói rõ trước khi lưu (phiếu không mất, chỉ không ai được nhắc nữa)
    const busyMods = MODULES.filter((k) => saved.has(k) && !edit.has(k) && count[k] && count[k].open);
    if (busyMods.length && !await dialog({
      title: bi('admin.modules'),
      body: `<p>${bi('mod.confirm_open')}</p><ul class="plain">${busyMods.map((k) => `<li>${bi('nav.' + k)}: ${bi('mod.open', { N: count[k].open })}</li>`).join('')}</ul>`,
      actions: [{ label: bi('btn.cancel'), value: false }, { label: bi('btn.save'), kind: 'primary', value: true }]
    })) return;
    busy(btn, true);
    const r = await writeWithPin('settings.edit', { changes: { modules_off: MODULES.filter((k) => !edit.has(k)).join(',') }, reason: 'Ẩn / hiện chức năng' });
    busy(btn, false);
    if (!r.ok) { writeFail(r); return; }
    edit = null;
    // Cài đặt đổi → tải lại cài đặt; menu và nút giữa vẽ lại trong updateSyncStatus (shell.applyModules)
    const { syncNow } = await import('../app.js');
    await syncNow({ quiet: true });
    toast(bi('form.saved'), 'ok');
    if (view.isConnected) renderModules(view, { ...ctx, entered: true });
  };
  draw();
}

/** Mở màn của mục đang ẩn (đường dẫn cũ, thư cũ, tem cũ) */
export async function renderHidden(view, { shell }, key) {
  shell.setScreen({ title: 'nav.' + key, back: '/' });
  const admin = await can('settings.edit');
  view.innerHTML = `<div class="card empty-state mod-hidden">${ICON[ICONS[key]]}<p><strong>${bi('mod.hidden')}</strong></p><p class="muted small">${bi(admin ? 'mod.hidden_admin' : 'mod.hidden_note')}</p>
    <div class="row">${admin ? `<a class="btn primary" href="#/admin/modules">${bi('admin.modules')}</a>` : ''}<a class="btn" href="#/">${ICON.home}<span>${bi('nav.home')}</span></a></div></div>`;
}
