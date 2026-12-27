// Phím Enter trong hộp thoại = bấm nút chính (d4.19, 27/12/2026 — người dùng: "ấn enter để xác nhận thay vì di chuột ấn ok").
// Làm trọn việc ban hành, ban hành lần mới, bỏ ban hành, sửa cài đặt, sửa người dùng chỉ bằng bàn phím; PIN chưa đủ 6 số, giữ phím, đang ghép
// chữ, Shift+Enter, hộp thoại xóa thì không xác nhận nhầm; iPhone: Enter trong ô nhiều dòng vẫn xuống dòng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-28T09:00:00+07:00';
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const CODE = 'BM-CĐ-08-01';

function realLike() {
  const env = freshServer({ now: NOW, scope: 'CĐ', modulesOff: null });
  const owner = ownerClient(env);
  const g = env.g;
  g.dbReset_();
  g.seedSample_('SYSTEM');
  g.dbReset_();
  addUser(env, 'NV', 2, '583924', { depts: 'CĐ' });
  const row = { ...g.readRows_('Items').find((x) => x.code === CODE), where: 'MANUAL' };
  delete row.__row;
  g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]);
  g.dbReset_();
  const r = owner.write('tpl.upload', { tpl_id: uuid(), document_id: uuid(), file_name: 'BM-CĐ-08.xlsx', mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    content_b64: Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(300, 1)]).toString('base64'), sheets: [{ n: CODE, p: 'A4', o: 'P' }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  return env;
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const item = (env, code = CODE) => env.rows('Items').find((x) => x.code === code);
const modals = (page) => page.locator('.modal').count();
const noModal = (page) => page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 });
const fire = (page, sel, init) => page.evaluate(([s, i]) => document.querySelector(s).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...i })), [sel, init]);

test('web: ban hành, PIN, lần mới, bỏ ban hành chỉ bằng bàn phím; Shift+Enter xuống dòng; PIN thiếu số, giữ phím, đang ghép chữ thì chưa gửi', async () => {
  const env = realLike();
  const app = await openApp({ env, now: NOW, ...WEB });
  try {
    const { page } = app;
    await login(page);
    await go(page, '#/item/' + item(env).item_id);
    await page.click('#iss-one');
    await page.waitForSelector('#f-issued_at');
    await page.keyboard.press('Enter'); // con trỏ đang ở ô Ngày ban hành
    await page.waitForSelector('.modal .pin-input');
    // Bấm Enter thừa khi chưa gõ PIN, PIN thiếu số: hộp thoại vẫn đó
    await page.keyboard.press('Enter');
    await page.keyboard.type('6048');
    await page.keyboard.press('Enter');
    assert.equal(await modals(page), 1);
    assert.equal(await page.inputValue('.modal .pin-input'), '6048');
    await page.keyboard.type('17');
    await fire(page, '.modal .pin-input', { repeat: true });
    await fire(page, '.modal .pin-input', { isComposing: true });
    assert.equal(await modals(page), 1, 'giữ phím / đang ghép chữ: chưa xác nhận');
    assert.equal(app.calls.includes('auth.reauth'), false);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#iss-next', { timeout: 15000 });
    assert.equal(item(env).status, 'ISSUED');
    // Ban hành lần mới: gõ hai dòng bằng Shift+Enter rồi Enter
    await page.click('#iss-next');
    await page.click('#iss-note');
    await page.keyboard.type('Thêm cột ca');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('Bỏ cột ghi chú');
    assert.equal(await page.inputValue('#iss-note'), 'Thêm cột ca\nBỏ cột ghi chú');
    await page.keyboard.press('Enter');
    await noModal(page);
    await page.waitForFunction(() => /Đã ban hành lần mới/.test(document.querySelector('#toast').innerText), null, { timeout: 15000 });
    assert.equal(item(env).current_rev, '02');
    // Bỏ ban hành (nút đỏ): gõ lý do rồi Enter
    await page.click('#iss-undo');
    await page.waitForSelector('#iss-note');
    await page.keyboard.type('Bấm nhầm');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#iss-one', { timeout: 15000 });
    assert.equal(item(env).status, 'DRAFTING');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('web: hộp thoại hỏi có / không: Enter = nút chính, kể cả khi vừa bấm vào chỗ trống; hộp thoại đăng xuất mọi thiết bị (nút đỏ): Enter không xác nhận; sửa cài đặt, sửa người dùng', async () => {
  const env = realLike();
  const app = await openApp({ env, now: NOW, ...WEB });
  try {
    const { page } = app;
    await login(page);
    // Sửa cài đặt: ô chữ
    await go(page, '#/admin/status');
    await page.waitForSelector('text=record_grace_days');
    await page.locator('tr, li, .kv, .row', { hasText: 'record_grace_days' }).last().locator('button').first().click();
    await page.waitForSelector('#f-v');
    await page.fill('#f-v', '4');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.modal .pin-input');
    await page.keyboard.type(OWNER_PIN);
    await page.keyboard.press('Enter');
    await noModal(page);
    await page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#toast').innerText), null, { timeout: 15000 });
    assert.equal(Number(env.rows('Settings').find((r) => r.setting_key === 'record_grace_days').value), 4);
    // Người dùng: hộp thoại dựng riêng (không qua dialog()), rồi hỏi có / không
    await go(page, '#/admin/users');
    const nv = env.rows('Users').find((x) => x.employee_code === 'NV');
    await page.click(`[data-act="role"][data-id="${nv.user_id}"]`);
    await page.fill('#f-display_name', 'Nhân viên cơ điện');
    await page.keyboard.press('Enter');
    await noModal(page); // PIN vừa nhập trong 5 phút nên không hỏi lại
    await page.waitForSelector('text=Nhân viên cơ điện');
    assert.equal(env.rows('Users').find((x) => x.employee_code === 'NV').display_name, 'Nhân viên cơ điện');
    assert.deepEqual(await page.evaluate(async () => {
      const { dialog } = await import('./js/ui.js');
      const out = [];
      const press = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const yesNo = (kind) => dialog({ title: 't', body: '<p>?</p>', actions: [{ label: 'Hủy', value: false }, { label: 'Xóa', kind, value: true }] });
      let p = yesNo('primary');
      out.push(document.activeElement.textContent); // nút chính có sẵn con trỏ
      document.activeElement.blur(); press(document.body);
      out.push(await p);
      for (const kind of ['danger', 'primary danger']) {
        p = yesNo(kind);
        out.push(document.activeElement.textContent);
        document.activeElement.blur(); press(document.body);
        out.push(document.querySelectorAll('.modal').length);
        document.querySelector('.modal .btn').click();
        out.push(await p);
      }
      return out;
    }), ['Xóa', true, 'Hủy', 1, false, 'Hủy', 1, false]);
    // Nút chính có sẵn con trỏ: phím Enter thật bấm đúng nút đó, một lần
    await page.evaluate(async () => {
      const { dialog } = await import('./js/ui.js');
      window.__n = [];
      dialog({ title: 't', body: '<p>?</p>', actions: [{ label: 'Hủy', value: false }, { label: 'OK', kind: 'primary', value: true }] }).then((v) => window.__n.push(v));
    });
    await page.keyboard.press('Enter');
    await noModal(page);
    assert.deepEqual(await page.evaluate(() => window.__n), [true]);
    // Hai ô nhiều dòng: Enter xuống dòng, Ctrl+Enter xác nhận
    await page.evaluate(async () => {
      const { dialog } = await import('./js/ui.js');
      window.__v = null;
      dialog({ title: 'x', body: '<textarea id="ta1"></textarea><textarea id="ta2"></textarea>', actions: [{ label: 'Hủy', value: null }, { label: 'Lưu', kind: 'primary', read: (w) => w.querySelector('#ta1').value }] }).then((v) => { window.__v = v; });
    });
    await page.keyboard.type('a');
    await page.keyboard.press('Enter');
    await page.keyboard.type('b');
    assert.equal(await modals(page), 1);
    await page.keyboard.press('Control+Enter');
    await noModal(page);
    assert.equal(await page.evaluate(() => window.__v), 'a\nb');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone: Enter trong ô lý do vẫn xuống dòng, bấm nút như cũ', async () => {
  const env = realLike();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    await page.evaluate(async () => {
      const { dialog } = await import('./js/ui.js');
      dialog({ title: 'x', body: '<textarea id="ta1"></textarea>', actions: [{ label: 'Hủy', value: null }, { label: 'Lưu', kind: 'primary', read: (w) => w.querySelector('#ta1').value }] }).then((v) => { window.__v = v; });
    });
    await page.keyboard.type('a');
    await page.keyboard.press('Enter');
    await page.keyboard.type('b');
    assert.equal(await modals(page), 1);
    await page.click('.modal .btn.primary');
    await noModal(page);
    assert.equal(await page.evaluate(() => window.__v), 'a\nb');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
