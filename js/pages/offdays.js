// Lịch ngày nghỉ công ty (d4.17, Quản trị → /admin/offdays; cần mạng, lưu hỏi PIN): nghỉ hằng tuần (mặc định Chủ nhật) + ngày lễ, nghỉ Tết
// theo năm. Kỳ hồ sơ mà mọi ngày đều nghỉ thì không báo quá hạn (ô xám), hạn chót rơi vào ngày nghỉ thì dời tới ngày làm việc kế tiếp.
// Lưu 2 cài đặt off_weekdays, off_dates_json (settings.edit). Màn chép từ app Checksheet; hai app giữ lịch riêng.
import { bi, biText, esc, fmtDate, session } from '../core.js';
import { $, $$, ICON, dialog, toast } from '../ui.js';
import { today } from '../data.js';
import { writeWithPin, writeFail, busy } from '../form.js';
import { offCal, offDayKind, addDays, isDate, offYearMissing } from '../periods.js';
import { afterCommit } from '../app.js';

const p2 = (n) => String(n).padStart(2, '0');
const wdOf = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay() || 7;
const snapOf = (wd, dates) => JSON.stringify([[...wd].sort(), [...dates.entries()].sort()]);
const MAX_RANGE = 60;

let odEdit = null; // chỗ đang sửa: giữ khi màn vẽ lại (đồng bộ), bỏ khi vào lại từ màn khác hoặc đã lưu

export async function renderOffDays(view, ctx) {
  const { shell, entered = true } = ctx;
  shell.setScreen({ title: 'admin.offdays', back: '/account' });
  if (!navigator.onLine) {
    view.innerHTML = `<div class="card empty-state">${ICON.sync}<p class="muted">${bi('sync.need_network')}</p></div>`;
    return;
  }
  const st = session.settings || {};
  const oldServer = st.off_weekdays === undefined && st.off_dates_json === undefined;
  if (entered || !odEdit) {
    const cal = offCal(st);
    const wd0 = new Set(Object.keys(cal.wd).map(Number));
    const dates0 = new Map(Object.entries(cal.dates));
    // Mở ở năm nay; năm nay chưa có ngày nào mà năm sau đã có, hoặc năm sau đang thiếu (tháng 12) thì mở năm đó
    const y = Number(today().slice(0, 4));
    const has = (yy) => [...dates0.keys()].some((d) => d.startsWith(yy + '-'));
    odEdit = { wd: wd0, dates: dates0, orig: snapOf(wd0, dates0), year: offYearMissing(cal, today()) || (!has(y) && has(y + 1) ? y + 1 : y), mode: 'HOLIDAY' };
  }
  const E = odEdit;
  const { wd, dates } = E;

  const monthHtml = (m) => {
    const first = `${E.year}-${p2(m)}-01`;
    const n = new Date(Date.UTC(E.year, m, 0)).getUTCDate();
    const cal = { wd: Object.fromEntries([...wd].map((x) => [x, true])), dates: Object.fromEntries(dates) };
    const cells = Array.from({ length: wdOf(first) - 1 }, () => '<span class="oc-d blank"></span>');
    for (let d = 1; d <= n; d++) {
      const iso = `${E.year}-${p2(m)}-${p2(d)}`;
      const k = offDayKind(iso, cal);
      const name = `${fmtDate(iso)}${k ? ' · ' + biText('off.' + k) : ''}`;
      cells.push(`<button type="button" class="oc-d${k ? ' k-' + k.toLowerCase() : ''}" data-d="${iso}" title="${esc(name)}" aria-label="${esc(name)}">${d}</button>`);
    }
    return `<div class="oc-m"><div class="oc-mt">${bi('od.month_n', { M: m })}</div>
      <div class="oc-g oc-h">${[1, 2, 3, 4, 5, 6, 7].map((w) => `<span>${esc(biText('wd.' + w).split(' · ')[0])}</span>`).join('')}</div>
      <div class="oc-g">${cells.join('')}</div></div>`;
  };

  /** Ngày nghỉ của năm, gộp ngày liền nhau cùng loại: "Nghỉ Tết: 01/02 – 14/02" */
  const yearList = () => {
    const runs = [];
    for (const [d, t] of [...dates.entries()].filter(([x]) => x.startsWith(E.year + '-')).sort()) {
      const last = runs[runs.length - 1];
      if (last && last.t === t && addDays(last.to, 1) === d) last.to = d;
      else runs.push({ from: d, to: d, t });
    }
    const dm = (d) => fmtDate(d).slice(0, 5);
    if (!runs.length) return `<span class="t-amber-text">${bi('od.none_year', { Y: E.year })}</span>`;
    return runs.map((r) => `<span class="off-chip k-${r.t.toLowerCase()}">${bi('off.' + r.t)}: ${esc(dm(r.from))}${r.to !== r.from ? ' – ' + esc(dm(r.to)) : ''}</span>`).join('');
  };

  const draw = () => {
    const changed = snapOf(wd, dates) !== E.orig;
    view.innerHTML = `${oldServer ? `<p class="banner warn">${bi('od.old_server')}</p>` : ''}
    <section class="card"><h2>${bi('od.weekly')}</h2>
      <div class="row od-wd">${[1, 2, 3, 4, 5, 6, 7].map((w) => `<label class="check"><input type="checkbox" data-wd="${w}"${wd.has(w) ? ' checked' : ''}><span>${bi('weekday.' + w)}</span></label>`).join('')}</div>
      <p class="muted small">${bi('od.hint')}</p></section>
    <section class="card"><div class="od-head"><h2>${bi('od.dates')}</h2>
        <div class="od-nav"><button type="button" class="icon-btn" id="od-prev" aria-label="${esc(biText('od.prev_year'))}">${ICON.back}</button><strong class="od-year">${E.year}</strong><button type="button" class="icon-btn" id="od-next" aria-label="${esc(biText('od.next_year'))}">${ICON.chevron}</button></div></div>
      <div class="row od-mode"><span class="small">${bi('od.mode')}</span>${['HOLIDAY', 'TET', ''].map((k) => `<button type="button" class="chip${E.mode === k ? ' on' : ''}" data-mode="${k}">${bi(k ? 'off.' + k : 'od.mode_clear')}</button>`).join('')}</div>
      <div class="row od-range"><input class="inp" type="date" id="od-from" aria-label="${esc(biText('rec.from'))}" min="${E.year}-01-01" max="${E.year}-12-31"><span>–</span><input class="inp" type="date" id="od-to" aria-label="${esc(biText('rec.to'))}" min="${E.year}-01-01" max="${E.year}-12-31">
        <button type="button" class="btn small" id="od-range">${bi('od.range_apply')}</button></div>
      <div class="od-list">${yearList()}</div>
      <div class="oc-months">${Array.from({ length: 12 }, (_, i) => monthHtml(i + 1)).join('')}</div>
      <div class="oc-legend small">${['HOLIDAY', 'TET', 'WEEKLY'].map((k) => `<span><i class="oc-dot k-${k.toLowerCase()}"></i>${bi('off.' + k)}</span>`).join('')}</div>
    </section>
    <div class="row form-actions"><button type="button" class="btn primary" id="od-save"${oldServer || !changed ? ' disabled' : ''}>${bi('btn.save')}</button>
      ${changed ? `<span class="t-amber-text small">${bi('od.unsaved')}</span>` : ''}</div>
    <p class="muted small">${bi('od.note')}</p>`;
    $$('[data-wd]', view).forEach((c) => c.addEventListener('change', () => {
      const w = Number(c.dataset.wd);
      if (c.checked) wd.add(w); else wd.delete(w);
      draw();
    }));
    $('#od-prev', view).addEventListener('click', () => { E.year--; draw(); });
    $('#od-next', view).addEventListener('click', () => { E.year++; draw(); });
    $$('[data-mode]', view).forEach((b) => b.addEventListener('click', () => { E.mode = b.dataset.mode; draw(); }));
    $$('[data-d]', view).forEach((b) => b.addEventListener('click', () => {
      const d = b.dataset.d;
      if (!E.mode || dates.get(d) === E.mode) dates.delete(d); else dates.set(d, E.mode);
      draw();
    }));
    $('#od-range', view).addEventListener('click', () => {
      const a = $('#od-from', view).value, z = $('#od-to', view).value || a;
      if (!isDate(a) || !isDate(z) || z < a || addDays(a, MAX_RANGE) < z) { toast(bi('od.range_bad'), 'err'); return; }
      for (let d = a; d <= z; d = addDays(d, 1)) { if (E.mode) dates.set(d, E.mode); else dates.delete(d); }
      draw();
    });
    $('#od-save', view).addEventListener('click', (ev) => save(ev.currentTarget));
  };

  const save = async (btn) => {
    if (wd.size > 6) { toast(bi('od.all_week'), 'err'); return; }
    const reason = await dialog({
      title: bi('admin.offdays'),
      body: `<label class="lbl" for="od-reason">${bi('field.reason')}</label><input class="inp" id="od-reason" maxlength="300" autocomplete="off">`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('btn.save'), kind: 'primary', read: (w) => $('#od-reason', w).value.trim() }]
    });
    if (typeof reason !== 'string') return;
    busy(btn, true);
    const changes = { off_weekdays: [...wd].sort().join(','), off_dates_json: [...dates.entries()].sort().map(([d, t]) => ({ d, t })) };
    const res = await writeWithPin('settings.edit', { changes, reason });
    busy(btn, false);
    if (!res.ok) { writeFail(res); return; }
    toast(bi('form.saved'), 'ok');
    odEdit = null;
    await afterCommit();
    if (view.isConnected) renderOffDays(view, { ...ctx, entered: true });
  };
  draw();
}

/** Giá trị hai cài đặt lịch nghỉ trong bảng cài đặt: "Chủ nhật" · "21 ngày" */
export function offSettingText(s) {
  if (s.key === 'off_weekdays') return String(s.value || '').split(',').filter(Boolean).map((w) => bi('weekday.' + w)).join(', ') || '—';
  return bi('od.n_dates', { N: Array.isArray(s.value) ? s.value.length : 0 });
}
