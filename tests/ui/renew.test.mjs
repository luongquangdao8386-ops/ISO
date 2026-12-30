// Ban hành lần mới hàng loạt (d4.20, 30/12/2026 — người dùng thay cả bộ mẫu, 71 biểu đã ban hành lần 01): Kho tệp mẫu → tải tệp mới thay tệp
// cũ → thẻ "N biểu đã đổi mẫu sau lần ban hành" → chọn, ngày, nội dung → gửi lần lượt → 02, ngày bắt đầu tính hồ sơ giữ nguyên, bấm lại không
// lên 03. Dừng giữa chừng / lỗi mạng rồi làm nốt; biểu vừa bị người khác đổi thì bỏ qua; thay mẫu cùng ngày ban hành; iPhone; quyền.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, addUser, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const DAY1 = '2026-12-28T09:00:00+07:00', DAY2 = '2026-12-31T09:00:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ZIP = () => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(300, 1)]).toString('base64');

/** n biểu bộ BM-CĐ-20 đã ban hành lần 01 từ mẫu cũ (28/12), rồi tải mẫu mới thay (lúc later); bộ 21: một biểu không đổi mẫu */
function world(n, later = DAY2) {
  const env = freshServer({ now: DAY1, scope: 'CĐ', modulesOff: null });
  const owner = ownerClient(env);
  const g = env.g;
  g.dbReset_(); g.seedSample_('SYSTEM'); g.dbReset_();
  const src = { ...g.readRows_('Items').find((x) => x.code === 'BM-CĐ-03-03'), where: 'MANUAL' };
  delete src.__row;
  const codes = Array.from({ length: n }, (_, i) => `BM-CĐ-20-${String(i + 1).padStart(2, '0')}`);
  g.systemWrite_([...codes, 'BM-CĐ-21-01'].map((code) => ({ sheet: 'Items', mode: 'insert', row: { ...src, item_id: uuid(), code, qr_key: 'q' + uuid(), name_vi: 'Biểu ' + code, group_key: code.slice(3, 8), status: 'DRAFTING' } })));
  g.dbReset_();
  const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  const up = (name, list) => ok(owner.write('tpl.upload', { tpl_id: uuid(), document_id: uuid(), file_name: name, mime_type: XL, content_b64: ZIP(), sheets: list.map((c) => ({ n: c, p: 'A4', o: 'P' })) }));
  const item = (c) => env.rows('Items').find((x) => x.code === c);
  up('BM-CĐ-20.xlsx', codes); up('BM-CĐ-21.xlsx', ['BM-CĐ-21-01']);
  ok(owner.pin(OWNER_PIN));
  ok(owner.write('item.issue', { item_ids: [...codes, 'BM-CĐ-21-01'].map((c) => item(c).item_id), issued_at: '2026-12-28', records_from: '2027-01-01' }));
  env.clock.offset = Date.parse(later) - Date.now();
  up('BM-CĐ-20 mới.xlsx', codes);
  return { env, owner, codes, item, up, ok };
}
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code); await page.fill('#pin', pin); await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function maybePin(page) {
  const el = await page.waitForSelector('.modal .pin-input', { timeout: 2500 }).catch(() => null);
  if (!el) return;
  await page.fill('.modal .pin-input', OWNER_PIN);
  await page.locator('.modal:has(.pin-input) .btn.primary').click();
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const revs = (w) => w.codes.map((c) => w.item(c).current_rev);
const count = (list, x) => list.filter((r) => r === x).length;
async function openBulk(page) {
  await go(page, '#/templates');
  await page.waitForSelector('#iss-renew');
  await page.click('#iss-renew');
  await page.waitForSelector('.iss-list');
}
async function send(page, note = 'Thay bộ biểu mới') {
  await page.fill('#iss-note', note);
  await page.locator('.modal .btn.primary').click();
}
const toastText = (page, re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#toast.show') ? document.querySelector('#toast').innerText : ''), re.source, { timeout: 40000 });

test('web: đổi mẫu 71 biểu → thẻ báo đúng số → kiểm ngày, nội dung → lần 02, hỏi PIN một lần, ngày bắt đầu tính giữ nguyên; bấm lại không lên 03', async () => {
  const w = world(71);
  const app = await openApp({ env: w.env, now: DAY2, ...WEB });
  try {
    const { page } = app;
    await login(page);
    await go(page, '#/templates');
    await page.waitForSelector('.iss-card #iss-renew');
    assert.match(await page.innerText('.iss-card'), /71 biểu đã đổi mẫu sau lần ban hành[\s\S]*Ban hành lần mới \(71\)/);
    await page.screenshot({ path: path.join(SHOTS, 'renew-kho-web.png') });
    await page.click('#iss-renew');
    await page.waitForSelector('.iss-list');
    assert.match(await page.innerText('#iss-n'), /71 \/ 72/, 'biểu không đổi mẫu có trong danh sách nhưng không tích sẵn');
    assert.equal(await page.locator('.iss-row', { hasText: 'BM-CĐ-21-01' }).locator('input').isChecked(), false);
    assert.match(await page.locator('.iss-row', { hasText: 'BM-CĐ-20-05' }).innerText(), /01 → 02 · 28\/12\/2026/);
    assert.equal(await page.inputValue('#f-issued_at'), '31/12/2026');
    // Thiếu nội dung thay đổi → hỏi lại, giữ phần đã chọn
    await page.locator('.iss-row', { hasText: 'BM-CĐ-20-07' }).locator('input').uncheck();
    await page.locator('.modal .btn.primary').click();
    await toastText(page, /lý do|bắt buộc|Nhập/);
    await page.waitForSelector('.iss-list');
    assert.match(await page.innerText('#iss-n'), /70 \/ 72/);
    // Ngày trước ngày tải mẫu mới → không nhận
    await page.fill('#f-issued_at', '30/12/2026');
    await send(page);
    await toastText(page, /Mẫu mới tải lên ngày 31\/12\/2026/);
    await page.waitForSelector('.iss-list');
    assert.equal(await page.inputValue('#iss-note'), 'Thay bộ biểu mới', 'giữ chữ đã gõ');
    await page.screenshot({ path: path.join(SHOTS, 'renew-dialog-web.png') });
    await page.fill('#f-issued_at', '31/12/2026');
    await page.locator('.iss-row', { hasText: 'BM-CĐ-20-07' }).locator('input').check();
    await page.locator('.modal .btn.primary').click();
    await maybePin(page);
    await page.waitForSelector('.iss-prog progress');
    await page.screenshot({ path: path.join(SHOTS, 'renew-progress-web.png') });
    await toastText(page, /Đã ban hành lần mới 71 biểu/);
    assert.equal(count(revs(w), '02'), 71);
    const x = w.item('BM-CĐ-20-01');
    assert.deepEqual([x.status, x.issued_at, x.records_from, x.review_due], ['ISSUED', '2026-12-31', '2027-01-01', '2027-12-31']);
    assert.equal(w.item('BM-CĐ-21-01').current_rev, '01');
    assert.equal(app.calls.filter((a) => a === 'auth.reauth').length, 1, 'hỏi PIN một lần');
    assert.equal(w.env.rows('AuditLogs').filter((a) => a.action === 'item.issue' && /Thay bộ biểu mới/.test(a.reason || '')).length, 71, 'nhật ký từng biểu');
    // Không còn thẻ, chỉ còn nút nhỏ; mở lại không biểu nào tích sẵn
    await page.waitForFunction(() => !document.querySelector('.iss-card #iss-renew') && document.querySelector('#iss-renew'), null, { timeout: 15000 });
    await page.click('#iss-renew');
    await page.waitForSelector('.iss-list');
    assert.match(await page.innerText('#iss-n'), /0 \/ 72/);
    await send(page, 'x');
    await toastText(page, /Chưa chọn biểu nào/);
    assert.equal(count(revs(w), '03'), 0);
    // Danh mục thấy lần 02
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('dừng giữa chừng, lỗi mạng, hết hạn PIN, người khác vừa đổi: không biểu nào tăng hai lần, bấm lại làm nốt', async () => {
  const w = world(24);
  let mode = '', n = 0;
  const app = await openApp({ env: w.env, now: DAY2, ...WEB, delays: { 'item.issue': 60 }, fault: (req) => {
    if (req.action !== 'item.issue') return null;
    n++;
    if (mode === 'lost' && n === 3) return 'EXEC_THEN_AS_GET'; // máy chủ ghi rồi nhưng trả lời bị mất
    if (mode === 'pin' && n === 3) w.env.clock.advance(6 * 60000); // quá 5 phút: phải hỏi lại PIN
    if (mode === 'down' && n > 4) return 'AS_GET';
    return null;
  } });
  try {
    const { page } = app;
    await login(page);
    // Dừng
    await openBulk(page);
    await send(page);
    await maybePin(page);
    await page.waitForFunction(() => /Đã xong [3-9]/.test((document.querySelector('#iss-prog-n') || {}).innerText || ''), null, { timeout: 15000 });
    await page.keyboard.press('Enter'); // Enter không bấm nhầm nút Dừng
    assert.equal(await page.locator('#iss-stop').isDisabled(), false);
    await page.click('#iss-stop');
    await toastText(page, /còn \d+ biểu, bấm lại để làm nốt/);
    const a = count(revs(w), '02');
    assert.ok(a >= 3 && a < 24, 'dừng ở ' + a);
    // Trả lời bị mất: app hỏi lại máy chủ, tính là xong, không gửi lần hai
    mode = 'lost'; n = 0;
    await page.waitForFunction((t) => new RegExp('\\(' + t + '\\)').test((document.querySelector('#iss-renew') || {}).innerText || ''), 24 - a, { timeout: 15000 });
    await openBulk(page);
    // Người khác vừa ban hành lần mới một biểu trong danh sách đang mở
    const other = w.codes.slice().reverse().find((c) => w.item(c).current_rev === '01');
    w.ok(w.owner.pin(OWNER_PIN));
    w.ok(w.owner.write('item.issue', { item_ids: [w.item(other).item_id], next: true, issued_at: '2026-12-31', note: 'Máy khác' }, { expected_version: w.item(other).record_version }));
    await page.locator('.iss-row', { hasText: w.codes[a] }).locator('input').uncheck();
    await page.locator('.iss-row', { hasText: w.codes[a + 1] }).locator('input').uncheck();
    await send(page);
    await maybePin(page);
    await toastText(page, /bỏ qua 1 biểu/);
    assert.equal(w.item(other).current_rev, '02', 'không lên 03');
    assert.deepEqual([count(revs(w), '02'), count(revs(w), '01'), count(revs(w), '03')], [22, 2, 0]);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
  // Hết hạn PIN giữa chừng, rồi mất kết nối
  const w2 = world(12);
  mode = 'pin'; n = 0;
  const app2 = await openApp({ env: w2.env, now: DAY2, ...WEB, fault: (req) => {
    if (req.action !== 'item.issue') return null;
    n++;
    if (mode === 'pin' && n === 4) w2.env.clock.advance(6 * 60000);
    return null;
  } });
  try {
    const { page } = app2;
    await login(page);
    await openBulk(page);
    await send(page);
    await maybePin(page);
    await page.waitForSelector('.modal .pin-input', { timeout: 15000 });
    await maybePin(page);
    await toastText(page, /Đã ban hành lần mới 12 biểu/);
    assert.equal(count(revs(w2), '02'), 12);
    assert.equal(app2.calls.filter((x) => x === 'auth.reauth').length, 2);
  } finally { await app2.close(); }
});

test('mất mạng giữa chừng: có mạng lại trong lúc app tự thử thì chạy tiếp; mất hẳn thì báo còn bao nhiêu, mở lại app bấm tiếp thì xong', async () => {
  const w = world(8);
  let n = 0, blip = true;
  const fast = (p, src) => src.replace('[1500, 4000, 8000]', '[150, 150, 150]').replace('[2000, 5000, 10000]', '[60, 60, 60]'); // rút thời gian chờ thử lại
  const app = await openApp({ env: w.env, now: DAY2, ...WEB, transform: fast, fault: (req) => {
    if (req.action !== 'item.issue') return null;
    n++;
    if (blip && n === 3) { blip = false; app.serverDown(true); setTimeout(() => app.serverDown(false), 200); }
    else if (n === 6) app.serverDown(true);
    return null;
  } });
  try {
    const { page } = app;
    await login(page);
    await openBulk(page);
    await send(page);
    await maybePin(page);
    await page.waitForFunction(() => /Đã xong [4-7]/.test((document.querySelector('#iss-prog-n') || {}).innerText || ''), null, { timeout: 15000 });
    await toastText(page, /Đã ban hành lần mới \d biểu[\s\S]*còn \d biểu/);
    app.serverDown(false);
    const left = count(revs(w), '01');
    assert.ok(left > 0 && left < 5, 'qua được lần mất mạng ngắn, dừng ở lần sau: còn ' + left);
    await page.reload();
    await page.waitForSelector('.tpl-set', { timeout: 20000 });
    await openBulk(page);
    await send(page);
    await maybePin(page);
    await page.waitForFunction(() => document.querySelector('#iss-renew') && !document.querySelector('.iss-card #iss-renew') && !document.querySelector('.modal'), null, { timeout: 20000 });
    assert.deepEqual([count(revs(w), '02'), count(revs(w), '03')], [8, 0]);
  } finally { await app.close(); }
});

test('iPhone: thay mẫu ngay trong ngày ban hành vẫn nhận ra; vừa khung; cấp 2 không thấy nút', async () => {
  const w = world(6, '2026-12-28T15:00:00+07:00');
  addUser(w.env, 'NV', 2, '583924', { depts: 'CĐ' });
  const now = '2026-12-28T15:05:00+07:00';
  const app = await openApp({ env: w.env, now, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    await go(page, '#/templates');
    await page.waitForSelector('.iss-card #iss-renew');
    assert.match(await page.innerText('.iss-card'), /6 biểu đã đổi mẫu/);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'renew-kho-iphone.png'), fullPage: true });
    await page.tap('#iss-renew');
    await page.waitForSelector('.iss-list');
    assert.ok(await noOverflow(page));
    const raw = (await page.evaluate(() => document.body.innerText)).match(/\b(?:iss|tpl|field)\.[a-z_]+/g);
    assert.deepEqual(raw || [], []);
    await page.screenshot({ path: path.join(SHOTS, 'renew-dialog-iphone.png') });
    await send(page);
    await maybePin(page);
    await toastText(page, /Đã ban hành lần mới 6 biểu/);
    assert.equal(count(revs(w), '02'), 6);
    await page.waitForFunction(() => document.querySelector('.tpl-set') && !document.querySelector('.iss-card #iss-renew'), null, { timeout: 15000 });
  } finally { await app.close(); }
  const nv = await openApp({ env: w.env, now, ...IPHONE });
  try {
    await login(nv.page, 'NV', '583924');
    await go(nv.page, '#/templates');
    await nv.page.waitForSelector('.tpl-set');
    assert.equal(await nv.page.locator('#iss-renew').count(), 0);
  } finally { await nv.close(); }
});
