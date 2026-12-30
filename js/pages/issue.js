// Ban hành thẳng biểu đã có mẫu (d4.18, 27/12/2026 — người dùng: app chỉ để lưu giữ giấy tờ đối ứng ISO): biểu có tệp trong Kho tệp mẫu,
// hoặc in từ app M&E / Checksheet, thì chọn hàng loạt rồi bấm Ban hành — không phải soạn phiên bản, tải PDF từng biểu. Từ ngày "Bắt đầu
// tính hồ sơ" app theo dõi đúng hạn / quá hạn. Sửa mẫu → Ban hành lần mới; bấm nhầm → Bỏ ban hành. Thư ký ISO / cấp 4, hỏi PIN.
// Nút hàng loạt ở Kho tệp mẫu và Kiểm tra ISO (issueCard), từng biểu ở chi tiết biểu (issueActions).
// Thay cả bộ mẫu → ban hành lần mới hàng loạt (d4.20, 30/12/2026 — người dùng thay 71 biểu cùng lúc): renewCard ở Kho tệp mẫu, gửi lần
// lượt từng biểu bằng item.issue next (máy chủ d4.18 trở lên), mỗi biểu kiểm phiên bản dòng nên không tăng hai lần.
import { bi, biText, esc, fmtDate, nameText, session } from '../core.js';
import { ICON, dialog, toast, $, $$ } from '../ui.js';
import { items, recs, can, isSecretary, today, groupText, VERSION_OPEN } from '../data.js';
import { writeWithPin, writeFail, canRetry, busy, dateInput, wireForm, readField } from '../form.js';
import { hasForm, canIssue, canRenew, needsRenew } from '../readyx.js';
import { itemIndex, matchSheet } from '../tplx.js';
import { afterCommit } from '../app.js';
import { tplMap } from './tpl.js';

const CHUNK = 100; // ISSUE_MAX_ITEMS_ của máy chủ

/** Biểu ban hành thẳng được, theo thứ tự danh mục (rỗng khi không phải Thư ký ISO / cấp 4 hoặc máy chủ chưa lên d4.18) */
export async function issuable() {
  if (!isSecretary() || !(await can('item.issue'))) return [];
  const { byItem } = await tplMap();
  const open = new Set((await recs('VERSION')).filter((v) => VERSION_OPEN.has(v.state) && !v.archived_at).map((v) => v.item_id));
  return (await items()).filter((it) => canIssue(it, hasForm(it, byItem), open.has(it.item_id)));
}

/** Mặc định bắt đầu tính hồ sơ: cài đặt records_start_date nếu còn ở phía trước, không thì đầu tháng tới (kỳ đầu tiên trọn vẹn) */
export function defaultFrom(t, start = '') {
  if (start && start > t) return start;
  if (t.slice(8) === '01') return t;
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

const datesHtml = (v, from) => `<div class="form-grid">${dateInput('issued_at', 'iss.date', v.issued_at, { required: true })}
  ${from ? dateInput('records_from', 'iss.from', v.records_from, { required: true, hint: biText('iss.from_hint') }) : ''}</div>`;
const noteHtml = (v, req) => `<label class="fld"><span>${bi(req)} <span class="req">*</span></span><textarea class="inp" rows="2" maxlength="300" id="iss-note">${esc(v.note || '')}</textarea></label>`;

/** Kiểm hai ngày trên máy (máy chủ kiểm lại): khóa nhãn lỗi hoặc '' */
function dateError(v, from) {
  if (!v.issued_at || v.issued_at > today()) return 'iss.err_date';
  if (from && (!v.records_from || v.records_from < v.issued_at)) return 'iss.err_from';
  return '';
}

/** Danh sách chọn trong hộp thoại: đếm số đã chọn, Chọn hết / Bỏ chọn hết */
function wirePick(w, total) {
  wireForm(w);
  const count = () => { $('#iss-n', w).innerHTML = bi('iss.picked', { N: $$('.iss-row input', w).filter((x) => x.checked).length, T: total }); };
  $$('.iss-row input', w).forEach((x) => x.addEventListener('change', count));
  $$('[data-all]', w).forEach((b) => b.addEventListener('click', () => { $$('.iss-row input', w).forEach((x) => { x.checked = !!b.dataset.all; }); count(); }));
  count();
}

/** Hộp thoại chọn biểu + ngày. Trả {ids, issued_at, records_from} hoặc null */
async function askBulk(list, v) {
  const grp = new Map((await recs('GROUP')).map((g) => [g.group_key, g]));
  let last = null;
  const rows = list.map((it) => {
    const g = it.group_key || '';
    const head = g !== last ? `<li class="iss-g">${esc(groupText(grp.get(g), g) || '—')}</li>` : '';
    last = g;
    return `${head}<li><label class="iss-row"><input type="checkbox" value="${esc(it.item_id)}"${v.off.has(it.item_id) ? '' : ' checked'}><span><span class="code">${esc(it.code)}</span> ${esc(it.name_vi || it.name_zh || '')}</span></label></li>`;
  }).join('');
  return dialog({
    wide: true,
    title: bi('iss.bulk_title'),
    body: `<p>${bi('iss.what')}</p>${datesHtml(v, true)}
      <div class="row iss-tools"><strong id="iss-n"></strong><button type="button" class="btn tiny" data-all="1">${bi('iss.all')}</button><button type="button" class="btn tiny" data-all="">${bi('iss.none')}</button></div>
      <ul class="iss-list">${rows}</ul>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('iss.btn'), kind: 'primary', read: (w) => ({
      ids: $$('.iss-row input', w).filter((x) => x.checked).map((x) => x.value), issued_at: readField(w, 'issued_at'), records_from: readField(w, 'records_from') }) }],
    onOpen: (w) => wirePick(w, list.length)
  });
}

/** Ban hành hàng loạt: hỏi biểu + ngày, gửi từng lượt ≤ 100 biểu. Trả số biểu đã ban hành (0 = bỏ) */
export async function issueBulk(view, btn) {
  if (!navigator.onLine) { toast(bi('sync.need_network'), 'err'); return 0; }
  const list = await issuable();
  if (!list.length) { toast(bi('iss.none_left')); return 0; }
  const byId = new Map(list.map((x) => [x.item_id, x]));
  const v = { issued_at: today(), records_from: defaultFrom(today(), String((session.settings || {}).records_start_date || '')), off: new Set() };
  for (;;) {
    const p = await askBulk(list, v);
    if (!p) return 0;
    v.issued_at = p.issued_at; v.records_from = p.records_from;
    v.off = new Set(list.map((x) => x.item_id).filter((id) => !p.ids.includes(id)));
    const err = p.ids.length ? dateError(p, true) : 'iss.err_none';
    if (err) { toast(bi(err), 'err'); continue; }
    if (btn) busy(btn, true);
    let done = 0, res = null;
    const skipped = [];
    for (let i = 0; i < p.ids.length; i += CHUNK) {
      const ids = p.ids.slice(i, i + CHUNK);
      res = await writeWithPin('item.issue', { item_ids: ids, issued_at: p.issued_at, records_from: p.records_from }, ids.length === 1 ? { expected_version: byId.get(ids[0]).record_version } : {});
      if (!res.ok) break;
      done += res.data.issued;
      skipped.push(...res.data.skipped);
    }
    if (btn) busy(btn, false);
    if (done) await afterCommit();
    if (!res.ok) {
      writeFail(res);
      if (done) { toast(bi('iss.done_n', { N: done }), 'ok'); return done; }
      if (canRetry(res, view)) continue;
      return 0;
    }
    toast(bi('iss.done_n', { N: done }) + (skipped.length ? ' · ' + bi('iss.skipped_n', { N: skipped.length }) + ': ' + esc(skipped.slice(0, 5).map((x) => x.code).join(', ')) : ''), 'ok');
    return done;
  }
}

/** Thẻ "N biểu đã có mẫu, chưa ban hành" + nút ban hành hàng loạt ('' khi không còn biểu nào) */
export async function issueCard() {
  const n = (await issuable()).length;
  if (!n) return '';
  return `<section class="card iss-card"><div><strong>${bi('iss.card', { N: n })}</strong><div class="muted small">${bi('iss.card_note')}</div></div>
    <button type="button" class="btn primary" id="iss-bulk">${ICON.check}<span>${bi('iss.bulk_btn', { N: n })}</span></button></section>`;
}
/** after: vẽ lại màn khi đã ban hành */
export function wireIssueCard(view, after) {
  const b = $('#iss-bulk', view);
  if (b) b.addEventListener('click', async () => { if (await issueBulk(view, b)) after(); });
}

/* ---------------- Ban hành lần mới hàng loạt (thay cả bộ mẫu) ---------------- */

/** Biểu ban hành lần mới được, theo thứ tự danh mục: [{it, day: ngày tải tệp đang dùng, due: mẫu đã đổi sau lần ban hành đang dùng}] */
export async function renewable() {
  if (!isSecretary() || !(await can('item.issue'))) return [];
  const all = await items();
  const { byItem } = await tplMap();
  const open = new Set((await recs('VERSION')).filter((v) => VERSION_OPEN.has(v.state) && !v.archived_at).map((v) => v.item_id));
  const idx = itemIndex(all), had = new Set();
  (await recs('TPL')).filter((t) => t.state === 'REPLACED' && !t.archived_at).forEach((t) => (Array.isArray(t.sheets_json) ? t.sheets_json : []).forEach((s) => {
    const m = matchSheet(idx, s.n);
    if (m) had.add(m.it.item_id);
  }));
  return all.filter((it) => canRenew(it, byItem.has(it.item_id), open.has(it.item_id))).map((it) => {
    const up = byItem.get(it.item_id).map((x) => String(x.t.uploaded_at || '')).sort().pop();
    return { it, day: up.slice(0, 10), due: needsRenew(it, up, had.has(it.item_id)) };
  });
}

/** Hộp thoại chọn biểu, ngày, nội dung thay đổi. Trả {ids, issued_at, note} hoặc null */
async function askRenew(list, v) {
  const grp = new Map((await recs('GROUP')).map((g) => [g.group_key, g]));
  let last = null;
  const rows = list.map(({ it }) => {
    const g = it.group_key || '';
    const head = g !== last ? `<li class="iss-g">${esc(groupText(grp.get(g), g) || '—')}</li>` : '';
    last = g;
    return `${head}<li><label class="iss-row"><input type="checkbox" value="${esc(it.item_id)}"${v.on.has(it.item_id) ? ' checked' : ''}><span><span class="code">${esc(it.code)}</span> ${esc(it.name_vi || it.name_zh || '')}
      <span class="muted small iss-rev">${esc(it.current_rev || '01')} → ${revNext(it)} · ${esc(fmtDate(it.issued_at) || '—')}</span></span></label></li>`;
  }).join('');
  return dialog({
    wide: true,
    title: bi('iss.renew_title'),
    body: `<p>${bi('iss.renew_what')}</p>${datesHtml(v, false)}${noteHtml(v, 'iss.change')}
      <div class="row iss-tools"><strong id="iss-n"></strong><button type="button" class="btn tiny" data-all="1">${bi('iss.all')}</button><button type="button" class="btn tiny" data-all="">${bi('iss.none')}</button></div>
      <ul class="iss-list">${rows}</ul>`,
    actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('iss.next'), kind: 'primary', read: (w) => ({
      ids: $$('.iss-row input', w).filter((x) => x.checked).map((x) => x.value), issued_at: readField(w, 'issued_at'), note: $('#iss-note', w).value.trim() }) }],
    onOpen: (w) => wirePick(w, list.length)
  });
}

/** Khung tiến độ che màn khi đang gửi; nút Dừng (không nằm ở .modal-actions để phím Enter không bấm nhầm): gửi xong biểu đang gửi thì thôi */
function progressBox(total) {
  const box = document.createElement('div');
  box.className = 'modal iss-prog';
  box.setAttribute('role', 'dialog');
  box.innerHTML = `<div class="modal-card"><h2>${bi('iss.renew_title')}</h2><div class="modal-body"><p id="iss-prog-n" aria-live="polite"></p><progress max="${total}" value="0"></progress><p class="muted small">${bi('iss.renew_wait')}</p></div>
    <div class="row"><button type="button" class="btn" id="iss-stop">${bi('iss.stop')}</button></div></div>`;
  document.body.appendChild(box);
  const st = { stop: false, set: (n) => { $('#iss-prog-n', box).innerHTML = bi('iss.renew_n', { N: n, T: total }); $('progress', box).value = n; }, close: () => box.remove() };
  $('#iss-stop', box).addEventListener('click', (e) => { st.stop = true; e.currentTarget.disabled = true; });
  st.set(0);
  return st;
}

/** Hỏi rồi gửi lần lượt. Trả số biểu đã ban hành lần mới (0 = bỏ). Dừng giữa chừng: biểu đã xong giữ nguyên, bấm lại làm nốt */
export async function renewBulk(view) {
  if (!navigator.onLine) { toast(bi('sync.need_network'), 'err'); return 0; }
  const list = await renewable();
  if (!list.length) return 0;
  const byId = new Map(list.map((x) => [x.it.item_id, x]));
  const v = { issued_at: today(), note: '', on: new Set(list.filter((x) => x.due).map((x) => x.it.item_id)) };
  for (;;) {
    const p = await askRenew(list, v);
    if (!p) return 0;
    v.issued_at = p.issued_at; v.note = p.note; v.on = new Set(p.ids);
    const newest = p.ids.map((id) => byId.get(id).day).sort().pop() || '';
    const err = !p.ids.length ? 'iss.err_none' : dateError(p, false) || (p.issued_at < newest ? 'iss.err_before' : '') || (p.note ? '' : 'field.reason_required');
    if (err) { toast(bi(err, { D: esc(fmtDate(newest)) }), 'err'); continue; }
    const box = progressBox(p.ids.length);
    let done = 0, bad = null;
    const skipped = [];
    try {
      for (const id of p.ids) {
        if (box.stop) break;
        const { it } = byId.get(id);
        const r = await writeWithPin('item.issue', { item_ids: [id], next: true, issued_at: p.issued_at, note: p.note }, { expected_version: it.record_version, target: id });
        if (r.ok) done++;
        else if (r.code === 'VERSION_CONFLICT' || (r.code === 'VALIDATION_ERROR' && (r.errors || []).some((e) => e.field === 'item_ids'))) skipped.push(it.code); // vừa bị người khác đổi
        else { bad = r; break; }
        box.set(done + skipped.length);
        if (done && done % 10 === 0) await afterCommit();
      }
    } finally { box.close(); }
    if (bad && !done) { writeFail(bad); if (canRetry(bad, view)) continue; return 0; }
    const left = p.ids.length - done - skipped.length;
    if (!bad) await afterCommit(); // đang mất mạng thì báo trước, đồng bộ sau
    toast(bi('iss.renew_done', { N: done }) + (left ? ' · ' + bi('iss.renew_left', { N: left }) : '')
      + (skipped.length ? ' · ' + bi('iss.skipped_n', { N: skipped.length }) + ': ' + esc(skipped.slice(0, 5).join(', ')) : ''), left || skipped.length ? 'err' : 'ok');
    if (bad) await afterCommit();
    return done || skipped.length;
  }
}

/** Kho tệp mẫu: thẻ "N biểu đã đổi mẫu sau lần ban hành" + nút; không biểu nào cần mà đã từng thay tệp thì chỉ một nút nhỏ (small) */
export async function renewCard() {
  const list = await renewable();
  const n = list.filter((x) => x.due).length;
  if (n) {
    return { due: `<section class="card iss-card"><div><strong>${bi('iss.renew_card', { N: n })}</strong><div class="muted small">${bi('iss.renew_note')}</div></div>
      <button type="button" class="btn primary" id="iss-renew">${ICON.up}<span>${bi('iss.renew_btn', { N: n })}</span></button></section>`, small: '' };
  }
  return { due: '', small: list.length ? `<div class="row"><button type="button" class="btn small" id="iss-renew">${ICON.up}<span>${bi('iss.renew_title')}</span></button></div>` : '' };
}
export function wireRenewCard(view, after) {
  const b = $('#iss-renew', view);
  if (b) b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true; try { if (await renewBulk(view)) after(); } finally { b.disabled = false; } });
}

/* ---------------- Từng biểu (chi tiết biểu) ---------------- */

/** Nút cho một biểu: {main: nút chính ở hàng thao tác, manage: các nút trong Quản lý biểu} — '' khi không áp dụng */
export async function issueActions(it, openV) {
  const out = { main: '', manage: '' };
  if (!isSecretary() || !(await can('item.issue')) || openV || it.current_version_id) return out;
  const { byItem } = await tplMap();
  const have = hasForm(it, byItem);
  if (canIssue(it, have, false)) {
    out.main = `<button type="button" class="btn primary" id="iss-one">${ICON.check}<span>${bi(it.status === 'ISSUED' ? 'iss.attach' : 'iss.btn')}</span></button>`;
  } else if (it.status === 'ISSUED' && have) {
    out.manage += `<button type="button" class="btn small" id="iss-next">${ICON.up}<span>${bi('iss.next')}</span></button>`;
  }
  if (it.status === 'ISSUED' && it.issued_source === 'TPL') out.manage += `<button type="button" class="btn small" id="iss-undo">${ICON.back}<span>${bi('iss.undo')}</span></button>`;
  return out;
}

const revNext = (it) => String((Number(it.current_rev) || 1) + 1).padStart(2, '0');

/** Hỏi rồi gửi một thao tác cho một biểu; lỗi làm lại được thì mở lại hộp thoại với chữ đã gõ. ask(v) → {payload}|null */
async function one(it, view, v, ask) {
  for (;;) {
    const p = await ask(v);
    if (!p) return false;
    Object.assign(v, p);
    const err = v.undo ? '' : dateError(v, v.records_from !== undefined);
    if (err || ((v.undo || v.next) && !v.note)) { toast(bi(err || 'field.reason_required'), 'err'); continue; }
    const r = await writeWithPin('item.issue', { item_ids: [it.item_id], ...v }, { expected_version: it.record_version });
    if (r.ok) return true;
    writeFail(r);
    if (!canRetry(r, view)) return false;
  }
}

/** Gắn việc cho các nút của issueActions. on(id, fn): gắn nút có khóa bấm; done(khóa nhãn): đồng bộ, báo, vẽ lại */
export function wireIssueActions(view, it, on, done) {
  on('iss-one', async () => {
    const attach = it.status === 'ISSUED'; // ● nhập từ Excel chưa có tệp: dùng mẫu trong Kho, giữ lần và ngày
    const v = attach ? {} : { issued_at: today(), records_from: defaultFrom(today(), String((session.settings || {}).records_start_date || '')) };
    if (attach) {
      const r = await writeWithPin('item.issue', { item_ids: [it.item_id] }, { expected_version: it.record_version });
      if (r.ok) return done('iss.attached');
      return writeFail(r);
    }
    const ok = await one(it, view, v, (x) => dialog({
      title: bi('iss.btn'), body: `<p><span class="code">${esc(it.code)}</span> ${esc(nameText(it))}</p>${datesHtml(x, true)}`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('iss.btn'), kind: 'primary', read: (w) => ({ issued_at: readField(w, 'issued_at'), records_from: readField(w, 'records_from') }) }],
      onOpen: wireForm
    }));
    if (ok) return done('iss.done_one');
  });
  on('iss-next', async () => {
    const ok = await one(it, view, { next: true, issued_at: today(), note: '' }, (x) => dialog({
      title: bi('iss.next_n', { N: revNext(it) }),
      body: `<p class="muted small">${bi('iss.next_note', { C: esc(it.current_rev || '01'), D: esc(fmtDate(it.issued_at) || '—') })}</p>${datesHtml(x, false)}${noteHtml(x, 'iss.change')}`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('iss.next'), kind: 'primary', read: (w) => ({ issued_at: readField(w, 'issued_at'), note: $('#iss-note', w).value.trim() }) }],
      onOpen: wireForm
    }));
    if (ok) return done('iss.next_done');
  });
  on('iss-undo', async () => {
    const ok = await one(it, view, { undo: true, note: '' }, (x) => dialog({
      title: bi('iss.undo'), body: `<p class="muted small">${bi('iss.undo_note')}</p>${noteHtml(x, 'field.reason')}`,
      actions: [{ label: bi('btn.cancel'), value: null }, { label: bi('iss.undo'), kind: 'danger', read: (w) => ({ note: $('#iss-note', w).value.trim() }) }]
    }));
    if (ok) return done('iss.undo_done');
  });
}
