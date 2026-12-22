// d4.12 (Rà soát – phiên 4) phần app: C1–C3 lưu từ hộp thoại mà mất sóng / bỏ nhập PIN thì chữ đã gõ còn nguyên · C4 người khác vừa sửa cùng hồ
// sơ: màn sửa lên bản mới, ô mình vừa sửa còn nguyên, bấm Lưu là được · C5 màn tự vẽ lại không xóa chữ đang sửa trong phiếu đề nghị ·
// C6 đổi loại phiếu qua lại không mất chữ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, makeClient, addUser, OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';

const NOW = '2026-11-12T08:10:00+07:00';
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const FAST = () => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms > 900 ? ms / 25 : ms, ...a); };

function seeded() {
  const env = freshServer({ now: NOW });
  const c = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  addUser(env, 'TK', 4, '583922', { secretary: true });
  const o = makeClient(env); // người khác, sửa từ máy khác
  o.login('TK', '583922');
  o.pin('583922');
  return { env, c, o };
}
const rows = (env, sheet) => { env.g.dbReset_(); return JSON.parse(JSON.stringify(env.g.readRows_(sheet))); };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.home', { timeout: 20000 });
  await page.waitForTimeout(400);
}
const go = (page, h) => page.evaluate((x) => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, h);
/** lost(action) = mất sóng với action đó: gửi đi không tới máy chủ, hỏi lại trạng thái cũng không được */
const openWith = async (fn, { prep, ...opt } = {}) => {
  const s = seeded();
  if (prep) Object.assign(s, prep(s));
  const net = { lost: null };
  const app = await openApp({ env: s.env, now: NOW, ...WEB, fault: (req) => (net.lost && (req.action === net.lost || req.action === 'sync.getOperationStatus') ? 'AS_GET' : null), ...opt });
  try {
    await app.context.addInitScript(FAST);
    await app.page.reload();
    await login(app.page);
    await fn({ ...s, net, app, page: app.page });
  } finally { await app.close(); }
};
const confirm = (page) => page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
async function answerPin(page) {
  await page.waitForSelector('.modal .pin-input');
  await page.fill('.modal .pin-input', OWNER_PIN);
  await page.locator('.modal:has(.pin-input) .btn.primary').click();
}
/** Chờ lần ghi hỏng xong: hộp thoại đóng rồi mở lại, hoặc nút hết quay */
const settled = (page) => page.waitForFunction(() => !document.querySelector('.view .busy') || document.querySelector('.modal'), null, { timeout: 20000 });

const capaOf = ({ o }) => { const id = uuid(); ok(o.write('capa.save', { capa_id: id, source: 'EQUIPMENT', dept_code: 'CĐ', found_date: '2026-11-10', due_date: '2026-12-10', title_vi: 'Máy in 2 lệch màu', problem_vi: 'Lệch màu khi chạy nhanh', ref_text: 'SC-01' })); return { id }; };
const ncrOf = ({ o }) => { const id = uuid(); ok(o.write('ncr.save', { ncr_id: id, stage: 'PROCESS', dept_code: 'CĐ', found_date: '2026-11-12', product_text: 'Túi 200 g', qty_text: '500 tờ', problem_vi: 'Lệch màu' })); return { id }; };

test('C1 mất sóng khi lưu hành động khắc phục: hộp thoại còn nguyên chữ đã gõ, có sóng bấm Lưu là xong, chỉ một hành động', () => openWith(async ({ env, page, net, id }) => {
  await go(page, '#/capa/' + id);
  await page.click('#capa-act-add');
  await page.fill('#ca-vi', 'Thay trục mực số 3, chỉnh lại áp lực');
  await page.fill('#ca-assignee', 'Tổ in');
  net.lost = 'capa.action.save';
  await confirm(page);
  await page.waitForSelector('.modal #ca-vi', { state: 'detached' });
  await settled(page);
  if (!(await page.$('.modal #ca-vi'))) await page.click('#capa-act-add');
  assert.equal(await page.inputValue('#ca-vi'), 'Thay trục mực số 3, chỉnh lại áp lực');
  assert.equal(await page.inputValue('#ca-assignee'), 'Tổ in');
  net.lost = null;
  await confirm(page);
  await page.waitForSelector('.capa-act');
  assert.equal(rows(env, 'CapaActions').length, 1);
  // Đã lưu xong: thêm hành động khác thì hộp thoại trống
  await page.click('#capa-act-add');
  assert.equal(await page.inputValue('#ca-vi'), '');
}, { prep: capaOf }));

test('C2 quyết định xử lý hàng lỗi: bỏ nhập PIN thì các dòng cách xử lý, chỉ đạo còn nguyên', () => openWith(async ({ env, page, id }) => {
  await go(page, '#/ncr/' + id);
  await page.click('#ncr-decide');
  await page.locator('.ncr-line [data-k="d"]').selectOption('REWORK');
  await page.locator('.ncr-line [data-k="qty"]').fill('300 tờ');
  await page.click('#nd-add');
  await page.locator('.ncr-line [data-k="d"]').nth(1).selectOption('SCRAP');
  await page.locator('.ncr-line [data-k="qty"]').nth(1).fill('200 tờ');
  await page.click('[data-cap="NO"]');
  await page.fill('#nd-vi', 'In lại trên máy 1, hủy phần rách');
  await confirm(page);
  await page.waitForSelector('.modal .pin-input');
  await page.locator('.modal:has(.pin-input) .btn:not(.primary)').click();
  await page.waitForTimeout(500);
  if (!(await page.$('#nd-lines'))) await page.click('#ncr-decide');
  assert.equal(await page.locator('.ncr-line').count(), 2);
  assert.equal(await page.locator('.ncr-line [data-k="qty"]').nth(1).inputValue(), '200 tờ');
  assert.equal(await page.inputValue('#nd-vi'), 'In lại trên máy 1, hủy phần rách');
  await confirm(page);
  await answerPin(page);
  await page.waitForSelector('.ncr-lines-view');
  assert.equal(rows(env, 'Ncrs')[0].state, 'DECIDED');
}, { prep: ncrOf }));

test('C3 mất sóng khi hủy phiếu có ghi lý do: bấm lại nút, lý do vừa gõ còn đó; bấm Bỏ thì thôi', () => openWith(async ({ env, page, net, id }) => {
  await go(page, '#/ncr/' + id);
  await page.click('#ncr-cancel');
  await page.fill('#dlg-text', 'Lập nhầm, trùng với phiếu của ca đêm');
  net.lost = 'ncr.cancel';
  await confirm(page);
  await page.waitForSelector('.modal .pin-input, #ncr-cancel:not([disabled])', { timeout: 20000 });
  if (await page.$('.modal .pin-input')) { await answerPin(page); await page.waitForSelector('#ncr-cancel:not([disabled])', { timeout: 20000 }); }
  await page.click('#ncr-cancel');
  assert.equal(await page.inputValue('#dlg-text'), 'Lập nhầm, trùng với phiếu của ca đêm');
  assert.equal(await page.$('.modal .pin-input'), null);
  await page.locator('.modal-actions .btn:not(.primary)').click();
  await page.click('#ncr-cancel');
  assert.equal(await page.inputValue('#dlg-text'), '', 'đã bấm Bỏ');
  await page.fill('#dlg-text', 'Lập nhầm');
  net.lost = null;
  await confirm(page);
  await answerPin(page);
  await page.waitForFunction(() => /Lập nhầm/.test(document.querySelector('.item-head').innerText), null, { timeout: 15000 });
  assert.equal(rows(env, 'Ncrs')[0].cancel_reason, 'Lập nhầm');
}, { prep: ncrOf }));

/** Mở màn sửa → người khác sửa trường khác → mình sửa một ô, Lưu → màn lên bản mới, ô mình sửa còn nguyên → Lưu được, không đè phần của người kia */
const conflict = (name, { prep, open, field, value, save, other, sheet, key, mine, theirs, at }) => test('C4 ' + name, () => openWith(async (s) => {
  const { env, page, id } = s;
  await go(page, open(id));
  await page.waitForSelector(field);
  await page.fill(field, value);
  other(s);
  await page.click(save);
  await page.waitForFunction((x) => { const el = document.querySelector(x.at); return el && el.value === x.v; }, { at, v: theirs[1] }, { timeout: 15000 });
  assert.equal(await page.inputValue(field), value, 'ô mình vừa sửa còn nguyên');
  await page.waitForSelector(save + ':not([disabled])');
  await page.click(save);
  await page.waitForFunction((x) => !document.querySelector(x.field) || !document.querySelector(x.save) || !document.querySelector(x.save).classList.contains('busy'), { field, save }, { timeout: 15000 });
  await page.waitForTimeout(600);
  const r = rows(env, sheet).find((x) => x[key] === id);
  assert.equal(r[mine], value);
  assert.equal(r[theirs[0]], theirs[1], 'phần người kia vừa sửa còn nguyên');
}, { prep }));

const ver = (env, sheet, key, id) => ({ expected_version: rows(env, sheet).find((x) => x[key] === id).record_version });
conflict('phiếu khắc phục', { prep: capaOf, open: (id) => '#/capa/' + id + '/edit', field: '#f-title_vi', value: 'Máy in 2 lệch màu ca đêm', save: '#capa-save',
  other: ({ o, env, id }) => ok(o.write('capa.save', { capa_id: id, ref_text: 'SC-2611-007' }, ver(env, 'Capas', 'capa_id', id))),
  sheet: 'Capas', key: 'capa_id', mine: 'title_vi', theirs: ['ref_text', 'SC-2611-007'], at: '#f-ref_text' });
conflict('phiếu sản phẩm không phù hợp', { prep: ncrOf, open: (id) => '#/ncr/' + id + '/edit', field: '#f-hold_place', value: 'Khu cách ly số 2', save: '#ncr-save',
  other: ({ o, env, id }) => ok(o.write('ncr.save', { ncr_id: id, qty_text: '620 tờ' }, ver(env, 'Ncrs', 'ncr_id', id))),
  sheet: 'Ncrs', key: 'ncr_id', mine: 'hold_place', theirs: ['qty_text', '620 tờ'], at: '#f-qty_text' });
const reqOf = ({ c, env }) => { const id = uuid(); ok(c.write('docreq.save', { request_id: id, req_type: 'REVISE', item_id: rows(env, 'Items').find((x) => x.code === 'BM-SX-02-01').item_id, reason_vi: 'Thiếu cột ca', content_vi: 'Thêm cột ca' })); return { id }; };
conflict('phiếu đề nghị tài liệu', { prep: reqOf, open: (id) => '#/request/' + id, field: '#f-content_vi', value: 'Thêm cột ca, cột máy', save: '#dr-save',
  other: ({ o, env, id }) => ok(o.write('docreq.save', { request_id: id, reason_vi: 'Thiếu cột ca và cột máy' }, ver(env, 'DocRequests', 'request_id', id))),
  sheet: 'DocRequests', key: 'request_id', mine: 'content_vi', theirs: ['reason_vi', 'Thiếu cột ca và cột máy'], at: '#f-reason_vi' });
conflict('thông tin biểu', { prep: ({ env }) => ({ id: rows(env, 'Items').find((x) => x.code === 'BM-SX-02-01').item_id }), open: (id) => '#/item/' + id + '/edit', field: '#f-note', value: 'Dùng cho cả hai xưởng', save: '#it-save',
  other: ({ o, env, id }) => ok(o.write('item.edit', { item_id: id, purpose_vi: 'Ghi sản lượng từng ca' }, ver(env, 'Items', 'item_id', id))),
  sheet: 'Items', key: 'item_id', mine: 'note', theirs: ['purpose_vi', 'Ghi sản lượng từng ca'], at: '#f-purpose_vi' });

test('C5 phiếu đề nghị đang sửa dở, đồng bộ về làm màn vẽ lại: chữ đang sửa còn nguyên; chưa sửa gì thì vẫn vẽ lại', () => openWith(async ({ page, id }) => {
  await go(page, '#/request/' + id);
  await page.waitForSelector('#dr-save');
  const redraw = () => page.evaluate(async () => { document.activeElement.blur(); document.querySelector('.item.dr').dataset.old = '1'; const A = await import('./js/app.js'); A.refreshAfterSend({ applied: 1 }); await new Promise((r) => setTimeout(r, 600)); return !!document.querySelector('.item.dr[data-old]'); });
  assert.equal(await redraw(), false, 'chưa sửa gì: vẽ lại');
  await page.fill('#f-content_vi', 'Thêm cột ca, cột máy, cột người ghi');
  await redraw();
  assert.equal(await page.inputValue('#f-content_vi'), 'Thêm cột ca, cột máy, cột người ghi');
}, { prep: reqOf }));

test('C6 lập phiếu đề nghị: bấm nhầm loại phiếu khác rồi quay lại, chữ đã gõ và bộ phận đã chọn còn nguyên', () => openWith(async ({ page }) => {
  await go(page, '#/request/new?type=NEW');
  await page.waitForSelector('#f-title_vi');
  await page.selectOption('#f-dept_code', 'SX');
  await page.selectOption('#f-new_kind', 'WI');
  await page.fill('#f-new_code', 'HD-SX-01');
  await page.fill('#f-title_vi', 'Hướng dẫn chỉnh màu');
  await page.fill('#f-content_vi', 'Các bước chỉnh màu máy in 2');
  await page.click('[data-type="CANCEL"]');
  await page.waitForFunction(() => !document.querySelector('#f-title_vi'));
  await page.click('[data-type="NEW"]');
  await page.waitForSelector('#f-title_vi');
  assert.deepEqual(await page.evaluate(() => ['dept_code', 'new_kind', 'new_code', 'title_vi', 'content_vi'].map((k) => document.getElementById('f-' + k).value)),
    ['SX', 'WI', 'HD-SX-01', 'Hướng dẫn chỉnh màu', 'Các bước chỉnh màu máy in 2']);
}));

test('C7 người khác vừa sửa phiếu trong lúc mình gõ nguyên nhân: màn tự lên bản mới, mở lại hộp thoại còn chữ; cả hai cùng sửa một ô thì giữ của họ, ghi chữ của mình bên dưới', () => openWith(async ({ env, o, page, id }) => {
  const other = (p) => ok(o.write('capa.save', { capa_id: id, ...p }, { expected_version: rows(env, 'Capas')[0].record_version }));
  const seen = (re) => page.waitForFunction((x) => new RegExp(x).test(document.querySelector('.view').innerText) && document.querySelector('#capa-cause-btn:not([disabled])'), re, { timeout: 15000 });
  await go(page, '#/capa/' + id);
  await page.click('#capa-cause-btn');
  await page.fill('#cc-vi', 'Trục mực mòn');
  other({ ref_text: 'SC-2611-007' });
  await confirm(page);
  await seen('SC-2611-007');
  await page.click('#capa-cause-btn');
  assert.equal(await page.inputValue('#cc-vi'), 'Trục mực mòn');
  other({ cause_vi: 'Dao gạt mực mòn' });
  await confirm(page);
  await seen('Dao gạt mực mòn');
  await page.click('#capa-cause-btn');
  assert.equal(await page.inputValue('#cc-vi'), 'Dao gạt mực mòn', 'không tự đè phần người kia vừa sửa');
  assert.match(await page.locator('.modal .my-value').first().innerText(), /Trục mực mòn/);
  await page.fill('#cc-vi', 'Dao gạt mực và trục mực mòn');
  await confirm(page);
  await seen('Dao gạt mực và trục mực mòn');
  const r = rows(env, 'Capas')[0];
  assert.deepEqual([r.cause_vi, r.ref_text], ['Dao gạt mực và trục mực mòn', 'SC-2611-007']);
}, { prep: capaOf }));

test('C8 lý do gõ dở cho hành động này không hiện sang hành động khác; lưu xong thì hộp thoại sau trống', () => openWith(async ({ env, page, net, id }) => {
  await go(page, '#/capa/' + id);
  const reason = (n) => page.locator('[data-acancel]').nth(n).click();
  await reason(0);
  await page.fill('#dlg-text', 'Trùng với hành động 2');
  net.lost = 'capa.action.cancel';
  await confirm(page);
  await page.waitForFunction(() => !document.querySelector('.modal') && !document.querySelector('.view .busy'), null, { timeout: 20000 });
  await reason(1);
  assert.equal(await page.inputValue('#dlg-text'), '');
  await page.locator('.modal-actions .btn:not(.primary)').click();
  await reason(0);
  assert.equal(await page.inputValue('#dlg-text'), 'Trùng với hành động 2');
  net.lost = null;
  await confirm(page);
  await page.waitForFunction(() => document.querySelectorAll('[data-acancel]').length === 1, null, { timeout: 15000 });
  assert.equal(rows(env, 'CapaActions').filter((x) => x.state === 'CANCELLED').length, 1);
}, { prep: (s) => {
  const r = capaOf(s);
  ['Thay trục', 'Dặn tổ in'].forEach((t) => ok(s.o.write('capa.action.save', { action_id: uuid(), capa_id: r.id, content_vi: t, due_date: '2026-11-30' }, { expected_version: 0 })));
  return r;
} }));
