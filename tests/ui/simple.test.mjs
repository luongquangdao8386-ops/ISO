// App chỉ để lưu giấy tờ đối ứng ISO (d4.18, 27/12/2026) — đúng cài đặt sẽ chạy thật: 8 mục ẩn, menu 9 mục, nút giữa iPhone là Nộp hồ sơ.
// iPhone: Trang chủ → "N biểu đã có mẫu, chưa ban hành" → Kho tệp mẫu → Ban hành các biểu có mẫu (ngày bắt đầu tính 01/01/2027) → PIN →
// biểu ●, hết việc chờ → nút Nộp hồ sơ → nộp. Chi tiết biểu: ban hành lần mới, bỏ ban hành. Web: Ẩn / hiện chức năng: bật Tem QR →
// nút thành Quét, menu thêm mục; bật NC tự bật Khắc phục; mở đường dẫn của mục ẩn. Cấp 1, 2: không thấy nút ban hành.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, userClient, addUser, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-12-28T09:00:00+07:00';
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ZIP = () => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(300, 1)]).toString('base64');
const CODES = ['BM-CĐ-02-05', 'BM-CĐ-03-03', 'BM-CĐ-04-03', 'BM-CĐ-08-01'];

/** Như máy chủ thật: phạm vi Cơ điện, 8 mục ẩn theo mặc định sản phẩm, 4 biểu ◐ có mẫu trong Kho, ngày bắt đầu tính 01/01/2027 */
function realLike({ modulesOff = null } = {}) {
  const env = freshServer({ now: NOW, scope: 'CĐ', modulesOff });
  const owner = ownerClient(env);
  const g = env.g;
  g.dbReset_();
  g.seedSample_('SYSTEM');
  g.dbReset_();
  const row = { ...g.readRows_('Items').find((x) => x.code === 'BM-CĐ-08-01'), where: 'MANUAL' };
  delete row.__row;
  g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]);
  g.dbReset_();
  g.withWriteLock_(() => g.writeSetting_('records_start_date', '2027-01-01', 'TEST'));
  g.dbReset_();
  addUser(env, 'TC', 1, '583923', { depts: 'CĐ' });
  addUser(env, 'NV', 2, '583924', { depts: 'CĐ' });
  const r = owner.write('tpl.upload', { tpl_id: uuid(), document_id: uuid(), file_name: 'BM-CĐ-08.xlsx', mime_type: XL, content_b64: ZIP(), sheets: [{ n: 'BM-CĐ-08-01', p: 'A4', o: 'P' }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  return env;
}
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
async function maybePin(page, pin = OWNER_PIN) {
  const el = await page.waitForSelector('.modal .pin-input', { timeout: 2500 }).catch(() => null);
  if (!el) return;
  await page.fill('.modal .pin-input', pin);
  await page.locator('.modal:has(.pin-input) .btn.primary').click();
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const hrefs = (page, sel) => page.locator(sel).evaluateAll((els) => els.map((e) => e.getAttribute('href')));
const sideKeys = (page) => page.locator('.side .side-item').evaluateAll((els) => els.map((e) => e.dataset.nav));
const item = (env, code) => env.rows('Items').find((x) => x.code === code);
async function noRawKeys(page) {
  const txt = await page.evaluate(() => document.body.innerText);
  const raw = txt.match(/\b(?:iss|mod|nav|tile|item|home|rec|admin|rd|tpl)\.[a-z_]+[A-Za-z_0-9.]*\b/g);
  assert.deepEqual(raw ? [...new Set(raw)] : [], [], 'nhãn chưa dịch');
}
const NINE = ['home', 'catalog', 'templates', 'ready', 'records', 'coverage', 'reports', 'excel', 'account'];
const TILES = ['#/ready', '#/catalog', '#/templates', '#/records', '#/coverage', '#/reports', '#/excel'];

test('iPhone: Trang chủ gọn → ban hành các biểu có mẫu → nút giữa Nộp hồ sơ → nộp; chi tiết biểu: lần mới, bỏ ban hành', async () => {
  const env = realLike();
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    assert.deepEqual(await hrefs(page, '.grid9 .tile'), TILES, 'không còn ô của 8 mục ẩn, không cần Tất cả chức năng');
    assert.match(await page.innerText('#bnav-scan'), /Nộp hồ sơ[\s\S]*提交记录/);
    assert.equal(await page.getAttribute('#bnav-scan', 'data-act'), 'submit');
    // Nhãn nút giữa vừa khung, không đè nút bên cạnh
    const fit = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const m = r('#bnav-scan .bnav-label'), l = r('.bnav [data-nav="catalog"] .bnav-label'), n = r('.bnav [data-nav="records"] .bnav-label');
      return m.left >= l.right - 1 && m.right <= n.left + 1;
    });
    assert.ok(fit, 'nhãn Nộp hồ sơ đè nhãn bên cạnh');
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'simple-home-iphone.png'), fullPage: true });
    // Chờ bạn xử lý → Kho tệp mẫu
    const pend = page.locator('.pend-row[href="#/templates"]');
    assert.match(await pend.innerText(), /4 biểu đã có mẫu, chưa ban hành/);
    assert.equal(await page.locator('.bnav [data-nav="home"] .nav-badge').count(), 0, 'chỉ nhắc, không tính số đỏ');
    await pend.click();
    await page.waitForSelector('#iss-bulk');
    await noRawKeys(page);
    await page.screenshot({ path: path.join(SHOTS, 'simple-tpl-iphone.png'), fullPage: true });
    await page.click('#iss-bulk');
    await page.waitForSelector('.iss-list');
    assert.equal(await page.inputValue('#f-issued_at'), '2026-12-28');
    assert.equal(await page.inputValue('#f-records_from'), '2027-01-01', 'gợi ý theo ngày bắt đầu tính trong Cài đặt');
    assert.match(await page.innerText('#iss-n'), /4 \/ 4/);
    assert.ok(await noOverflow(page));
    await noRawKeys(page);
    await page.screenshot({ path: path.join(SHOTS, 'simple-issue-iphone.png') });
    // Bỏ một biểu, sai ngày → báo, mở lại với phần đã chọn
    await page.locator('.iss-row', { hasText: 'BM-CĐ-02-05' }).locator('input').uncheck();
    assert.match(await page.innerText('#iss-n'), /3 \/ 4/);
    await page.fill('#f-records_from', '2026-12-01');
    await page.click('.modal .btn.primary');
    await page.waitForSelector('#toast.show');
    await page.waitForSelector('.iss-list');
    assert.match(await page.innerText('#iss-n'), /3 \/ 4/, 'giữ các biểu đã bỏ tích');
    await page.fill('#f-records_from', '2027-01-01');
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForFunction(() => { const b = document.querySelector('#iss-bulk'); return b && /\(1\)/.test(b.innerText); }, null, { timeout: 15000 });
    CODES.forEach((c) => {
      const it = item(env, c);
      if (c === 'BM-CĐ-02-05') assert.equal(it.status, 'DRAFTING', c);
      else assert.deepEqual([it.status, it.current_rev, it.records_from, it.issued_source], ['ISSUED', '01', '2027-01-01', 'TPL'], c);
    });
    // Kiểm tra ISO cũng có nút; ban hành nốt biểu cuối: chọn một → đúng biểu đó
    await go(page, '#/ready');
    await page.waitForSelector('.rd #iss-bulk');
    await page.click('#iss-bulk');
    await page.waitForSelector('.iss-list');
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForFunction(() => document.querySelector('.rd') && !document.querySelector('#iss-bulk'), null, { timeout: 15000 });
    assert.equal(item(env, 'BM-CĐ-02-05').status, 'ISSUED');
    // Nút giữa → Nộp hồ sơ; không có nút Quét tem
    await page.click('#bnav-scan');
    await page.waitForFunction(() => location.hash === '#/record/new');
    await page.waitForSelector('text=BM-CĐ-08-01');
    assert.equal(await page.locator('#rp-scan').count(), 0);
    await noRawKeys(page);
    await page.screenshot({ path: path.join(SHOTS, 'simple-submit-iphone.png') });
    // Chi tiết biểu
    await go(page, '#/item/' + item(env, 'BM-CĐ-08-01').item_id);
    await page.waitForSelector('#iss-next');
    assert.equal(await page.locator('#iss-one').count(), 0);
    assert.equal(await page.locator('.ver-card').count(), 0, 'không có phiên bản nào thì không hiện thẻ Phiên bản');
    assert.equal(await page.locator('a[href^="#/labels"], a[href^="#/version/new"], a[href^="#/dist"], a[href^="#/request"], a[href^="#/capa"]').count(), 0, 'không còn nút của mục ẩn');
    assert.match(await page.innerText('.item, #view, main'), /01\/01\/2027/);
    assert.equal(await page.locator('a[href^="#/record/new?item="]').count(), 1, 'một nút Nộp hồ sơ, không lặp');
    await noRawKeys(page);
    await page.screenshot({ path: path.join(SHOTS, 'simple-item-iphone.png'), fullPage: true });
    await page.click('#iss-next');
    await page.waitForSelector('#iss-note');
    await page.click('.modal .btn.primary');
    await page.waitForSelector('#toast.show');
    await page.waitForSelector('#iss-note');
    assert.equal(item(env, 'BM-CĐ-08-01').current_rev, '01', 'thiếu nội dung thay đổi thì chưa gửi');
    await page.fill('#iss-note', 'Thêm cột ca');
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 15000 });
    await page.waitForFunction(() => /02/.test(document.body.innerText));
    assert.equal(item(env, 'BM-CĐ-08-01').current_rev, '02');
    await page.waitForSelector('#iss-undo');
    await page.click('#iss-undo');
    await page.fill('#iss-note', 'Bấm nhầm');
    await page.locator('.modal .btn.danger').click();
    await maybePin(page);
    await page.waitForSelector('#iss-one', { timeout: 15000 });
    assert.equal(item(env, 'BM-CĐ-08-01').status, 'DRAFTING');
    // Ban hành lại từng biểu
    await page.click('#iss-one');
    await page.waitForSelector('#f-records_from');
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForSelector('#iss-next', { timeout: 15000 });
    assert.equal(item(env, 'BM-CĐ-08-01').status, 'ISSUED');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('web: menu 9 mục; Ẩn / hiện chức năng: bật Tem QR → nút Quét + mục menu ngay; NC tự bật Khắc phục; tắt Khắc phục thì NC tắt theo; đường dẫn mục ẩn báo đang ẩn', async () => {
  const env = realLike();
  const app = await openApp({ env, now: NOW, ...WEB });
  try {
    const { page } = app;
    await login(page);
    assert.deepEqual(await sideKeys(page), NINE);
    assert.match(await page.innerText('#side-scan'), /Nộp hồ sơ/);
    await page.screenshot({ path: path.join(SHOTS, 'simple-home-web.png') });
    // Mục ẩn mở bằng đường dẫn cũ
    await go(page, '#/capa');
    await page.waitForSelector('.mod-hidden');
    assert.match(await page.innerText('.mod-hidden'), /Chức năng này đang ẩn[\s\S]*Dữ liệu vẫn còn nguyên/);
    await noRawKeys(page);
    await page.click('.mod-hidden a[href="#/admin/modules"]');
    await page.waitForSelector('.mod-list');
    assert.equal(await page.locator('.mod-row').count(), 8);
    assert.equal(await page.locator('.mod-row input:checked').count(), 0);
    assert.ok(await page.locator('#mod-save').isDisabled());
    const box = (k) => page.locator(`.mod-row input[value="${k}"]`);
    await box('ncr').check();
    assert.ok(await box('capa').isChecked(), 'NC cần Khắc phục');
    await box('capa').uncheck();
    assert.equal(await box('ncr').isChecked(), false);
    await box('labels').check();
    await noRawKeys(page);
    await page.screenshot({ path: path.join(SHOTS, 'simple-modules-web.png'), fullPage: true });
    await page.click('#mod-save');
    await maybePin(page);
    await page.waitForSelector('.side-item[data-nav="labels"]', { state: 'attached', timeout: 15000 });
    assert.match(await page.innerText('#side-scan'), /Quét/);
    assert.equal(env.rows('Settings').find((r) => r.setting_key === 'modules_off').value, 'versions,requests,dist,capa,ncr,audits,mreview');
    // Tắt lại
    await page.waitForFunction(() => { const x = document.querySelector('.mod-row input[value="labels"]'); return x && x.checked && document.querySelector('#mod-save').disabled; });
    await box('labels').uncheck();
    await page.click('#mod-save');
    await maybePin(page);
    await page.waitForFunction(() => !document.querySelector('.side-item[data-nav="labels"]'), null, { timeout: 15000 });
    assert.deepEqual(await sideKeys(page), NINE);
    // Kết nối M&E / Checksheet còn ở Tài khoản
    await go(page, '#/account');
    await page.waitForSelector('a[href="#/links"]');
    assert.equal(await page.locator('.acc-links a[href="#/capa"], .acc-links a[href="#/versions"], .acc-links a[href="#/labels"]').count(), 0);
    // Báo cáo: chỉ còn loại của mục đang hiện
    await go(page, '#/reports');
    await page.waitForSelector('[data-kind], select, .rp');
    await noRawKeys(page);
    assert.equal(await page.locator('[data-kind="CAPA"], [data-kind="VERSIONS"], [data-kind="DIST"], [data-kind="MREVIEW"]').count(), 0);
    await page.screenshot({ path: path.join(SHOTS, 'simple-reports-web.png'), fullPage: true });
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('ẩn mục đang có phiếu mở: hỏi lại trước khi lưu; phiếu và số liệu không mất, hiện lại là thấy', async () => {
  const env = realLike({ modulesOff: '' });
  const nv = userClient(env, 'NV3', 3, '583935', { depts: 'CĐ' });
  const it = item(env, 'BM-CĐ-08-01');
  const v = nv.write('version.save', { version_id: uuid(), item_id: it.item_id, change_summary_vi: 'Bản đầu' });
  assert.equal(v.ok, true, JSON.stringify(v));
  const app = await openApp({ env, now: NOW, ...IPHONE });
  try {
    const { page } = app;
    await login(page);
    await go(page, '#/admin/modules');
    await page.waitForSelector('.mod-list');
    assert.equal(await page.locator('.mod-row input:checked').count(), 8);
    assert.match(await page.locator('.mod-row:has(input[value="versions"])').innerText(), /Đang có 1[\s\S]*1 đang mở/);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'simple-modules-iphone.png'), fullPage: true });
    await page.locator('.mod-row input[value="versions"]').uncheck();
    assert.equal(await page.locator('.mod-row input[value="requests"]').isChecked(), false, 'Đề nghị tài liệu cần Phiên bản');
    await page.click('#mod-save');
    await page.waitForSelector('.modal');
    assert.match(await page.innerText('.modal'), /còn việc đang mở/);
    await page.click('.modal .btn:not(.primary)');
    assert.equal(env.rows('Settings').find((r) => r.setting_key === 'modules_off').value, '', 'Hủy thì chưa lưu');
    await page.click('#mod-save');
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#toast.show') ? document.querySelector('#toast').innerText : ''), null, { timeout: 15000 });
    assert.equal(env.rows('Settings').find((r) => r.setting_key === 'modules_off').value, 'versions,requests');
    assert.equal(env.rows('Versions').length, 1);
    // Chi tiết biểu vẫn thấy phiên bản đang soạn
    await go(page, '#/item/' + it.item_id);
    await page.waitForSelector('.ver-card');
    assert.equal(await page.locator('#iss-one').count(), 0, 'đang có bản soạn thì không ban hành thẳng');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('Tra cứu cấp 1, Nhân viên cấp 2: nút giữa Kho mẫu / Nộp hồ sơ, không có nút ban hành và Ẩn / hiện chức năng', async () => {
  const env = realLike();
  for (const [code, pin, act, tiles] of [['TC', '583923', 'templates', ['#/catalog', '#/templates', '#/reports']], ['NV', '583924', 'submit', TILES.filter((x) => x !== '#/excel')]]) {
    const app = await openApp({ env, now: NOW, ...IPHONE });
    try {
      const { page } = app;
      await login(page, code, pin);
      assert.equal(await page.getAttribute('#bnav-scan', 'data-act'), act, code);
      assert.deepEqual(await hrefs(page, '.grid9 .tile'), tiles, code);
      assert.equal(await page.locator('.pend-row[href="#/templates"]').count(), 0);
      await go(page, '#/templates');
      await page.waitForSelector('.tpl-set');
      assert.equal(await page.locator('#iss-bulk').count(), 0);
      await go(page, '#/item/' + item(env, 'BM-CĐ-08-01').item_id);
      await page.waitForSelector('.item-name');
      assert.equal(await page.locator('#iss-one, #iss-next, #iss-undo').count(), 0);
      await go(page, '#/admin/modules');
      await page.waitForFunction(() => /quyền|权/.test(document.querySelector('.empty-state') ? document.querySelector('.empty-state').innerText : ''));
      await go(page, '#/capa');
      await page.waitForSelector('.mod-hidden');
      assert.match(await page.innerText('.mod-hidden'), /báo Quản trị/);
      assert.equal(await page.locator('.mod-hidden a[href="#/admin/modules"]').count(), 0);
      assert.deepEqual(app.consoleErrors, [], code);
    } finally { await app.close(); }
  }
});

test('trên 100 biểu (danh mục thật có 106 biểu cơ điện): gửi hai lượt, hỏi PIN một lần, ban hành đủ; lượt sau lỗi mạng thì báo số đã xong, bấm lại làm nốt', async () => {
  const env = realLike();
  const g = env.g;
  g.dbReset_();
  const src = { ...g.readRows_('Items').find((x) => x.code === 'BM-CĐ-03-03') };
  delete src.__row;
  const rows = Array.from({ length: 101 }, (_, i) => ({ ...src, item_id: uuid(), code: `BM-CĐ-2${Math.floor(i / 50)}-${String((i % 50) + 1).padStart(2, '0')}`, qr_key: 'q' + uuid(), name_vi: 'Biểu ' + (i + 1) }));
  g.systemWrite_(rows.map((row) => ({ sheet: 'Items', mode: 'insert', row })));
  g.dbReset_();
  let block = true;
  const app = await openApp({ env, now: NOW, ...WEB, fault: (req) => (block && req.action === 'item.issue' && req.payload.item_ids.length < 100 ? 'AS_GET' : null) });
  try {
    const { page } = app;
    await login(page);
    await go(page, '#/templates');
    await page.waitForSelector('#iss-bulk');
    assert.match(await page.innerText('#iss-bulk'), /\(105\)/);
    await page.click('#iss-bulk');
    await page.waitForSelector('.iss-list');
    await page.screenshot({ path: path.join(SHOTS, 'simple-issue-web.png') });
    await page.click('.modal .btn.primary');
    await maybePin(page);
    await page.waitForFunction(() => { const b = document.querySelector('#iss-bulk'); return b && /\(5\)/.test(b.innerText); }, null, { timeout: 25000 });
    assert.equal(env.rows('Items').filter((x) => x.issued_source === 'TPL').length, 100);
    block = false;
    await page.click('#iss-bulk');
    await page.waitForSelector('.iss-list');
    await page.click('.modal .btn.primary');
    await page.waitForFunction(() => document.querySelector('.tpl') && !document.querySelector('#iss-bulk'), null, { timeout: 30000 });
    assert.equal(env.rows('Items').filter((x) => x.issued_source === 'TPL').length, 105);
  } finally { await app.close(); }
});
