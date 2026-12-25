// Lịch ngày nghỉ trên giao diện (d4.17): bảng kỳ và lịch tuần hiện ô xám ở Chủ nhật, lễ, Tết; Quản trị sửa lịch (PIN) thì bảng đổi ngay;
// iPhone đánh dấu cả khoảng, đổi năm, nhắc năm chưa nhập; bảng Cài đặt dẫn sang màn lịch; app mới chạy với máy chủ cũ như trước.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { openApp, SHOTS } from './harness.mjs';
import { freshServer, ownerClient, addUser, uuid, OWNER_CODE, OWNER_PIN } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const START = '2027-01-01';

function seeded(now) {
  const env = freshServer({ now });
  env.owner = ownerClient(env);
  const g = env.g;
  g.dbReset_();
  g.seedSample_('SYSTEM');
  g.dbReset_();
  for (const [code, patch] of [['BM-SX-02-01', { period_type: 'DAY', period_days: 1 }], ['BM-SX-01-01', { period_type: 'WEEK', period_days: 7 }], ['BM-CL-01-01', { period_type: 'MONTH', period_days: 31 }]]) {
    const it = g.readRows_('Items').find((x) => x.code === code);
    const row = { ...it, status: 'ISSUED', ...patch, records_from: START, record_version: (it.record_version || 0) + 1 };
    delete row.__row;
    g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]);
    g.dbReset_();
  }
  return env;
}
async function login(page, code, pin) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
}
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function noRawKeys(page) {
  const txt = await page.evaluate(() => document.body.innerText);
  return [...new Set(txt.match(/\b(?:nav|home|cat|item|rec|cell|od|off|admin|health|wd|weekday|btn|field)\.[a-zA-Z_0-9.]+\b/g) || [])];
}
/** {ngày: ô} của một biểu trong bảng kỳ */
const cells = (page, code) => page.evaluate((c) => {
  const row = [...document.querySelectorAll('.rg-row')].find((r) => r.querySelector('.code').textContent.trim() === c);
  return row ? Object.fromEntries([...row.querySelectorAll('.rg-cell')].map((b) => [b.getAttribute('aria-label').split(':')[0], b.className.replace(/.*c-/, '')])) : null;
}, code);
async function saveWithPin(page) {
  await page.click('#od-save');
  await page.waitForSelector('#od-reason');
  await page.fill('#od-reason', 'đổi lịch nghỉ');
  await page.locator('.modal .btn.primary').click();
  await page.waitForSelector('.modal .pin-input');
  await page.fill('.modal .pin-input', OWNER_PIN);
  await page.locator('.modal:has(.pin-input) .btn.primary').click();
  await page.waitForFunction(() => /Đã lưu/.test((document.querySelector('#toast.show') || {}).textContent || ''), null, { timeout: 15000 });
}

test('máy tính, thứ Hai 11/01/2027: Chủ nhật và 01/01 là ô nghỉ; bấm ô nghỉ có giải thích; Quản trị sửa lịch → bảng đổi ngay', async () => {
  const now = '2027-01-11T08:10:00+07:00';
  const env = seeded(now);
  const app = await openApp({ env, now, ...WEB });
  try {
    const { page } = app;
    await login(page, OWNER_CODE, OWNER_PIN);
    // Lịch tuần ở trang chủ: tuần này Chủ nhật 17/01 là ô nghỉ
    await page.waitForSelector('#home-week .wk-daily .rg-cell');
    const wk = await page.$$eval('#home-week .wk-daily .wk-grid:not(.wk-head)', (rs) => rs.map((r) => [...r.querySelectorAll('.rg-cell')].map((b) => b.className.replace(/.*c-(\w+).*/, '$1')).join(' ')));
    assert.ok(wk.length >= 1);
    for (const w of wk) assert.match(w, /^DUE DUE DUE DUE DUE DUE OFF$/);
    await page.click('#home-week [data-wk="-1"]'); // tuần 04–10/01
    await page.waitForFunction(() => /04\/01 – 10\/01/.test(document.querySelector('.wk-title').textContent));
    await page.screenshot({ path: path.join(SHOTS, 'offdays-home-web.png') });

    await go(page, '#/records');
    await page.waitForSelector('.rg .rg-row');
    let m = await cells(page, 'BM-SX-02-01');
    assert.deepEqual([m['2026-12-31'], m['2027-01-01'], m['2027-01-02'], m['2027-01-03'], m['2027-01-04'], m['2027-01-07'], m['2027-01-10'], m['2027-01-11']], ['NA', 'OFF', 'LATE', 'OFF', 'LATE', 'DUE', 'OFF', 'DUE']);
    assert.match(await page.textContent('.rg-legend'), /Ngày nghỉ/);
    assert.match(await page.textContent('.rg-off'), /không báo quá hạn/);
    assert.equal(await page.locator('.rg .banner.warn').count(), 0, 'năm 2027 đã có lịch');
    await page.screenshot({ path: path.join(SHOTS, 'offdays-records-web.png') });
    // Bấm ô nghỉ: giải thích, vẫn nộp được nếu có làm
    await page.locator('.rg-row', { hasText: 'BM-SX-02-01' }).locator('.rg-cell[aria-label^="2027-01-03"]').click();
    await page.waitForSelector('.modal');
    assert.match(await page.textContent('.modal'), /Ngày nghỉ theo lịch công ty: không phải nộp/);
    assert.match(await page.textContent('.modal'), /Nộp hồ sơ kỳ này/);
    await page.locator('.modal .btn', { hasText: 'Đóng' }).click();

    // Từ bảng kỳ sang màn Lịch ngày nghỉ
    await page.click('.rg-off a[href="#/admin/offdays"]');
    await page.waitForSelector('.oc-months .oc-m');
    assert.equal(await page.textContent('.od-year'), '2027');
    assert.equal(await page.locator('.oc-m').count(), 12);
    assert.equal(await page.locator('.oc-d.k-tet').count(), 14);
    assert.equal(await page.locator('.oc-d.k-holiday').count(), 7);
    assert.match(await page.textContent('.od-list'), /Nghỉ Tết · 春节休假: 01\/02 – 14\/02/);
    assert.equal(await page.isDisabled('#od-save'), true, 'chưa đổi gì thì chưa lưu được');
    assert.deepEqual(await noRawKeys(page), []);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'offdays-web.png'), fullPage: true });
    // Nghỉ thêm thứ Bảy, đánh dấu lễ 05/01, bỏ 01/01
    await page.check('[data-wd="6"]');
    await page.click('[data-d="2027-01-05"]');
    await page.click('[data-d="2027-01-01"]');
    assert.match(await page.textContent('.form-actions'), /Có thay đổi chưa lưu/);
    await saveWithPin(page);
    await page.waitForFunction(() => document.querySelector('#od-save').disabled);
    assert.equal(env.g.setting_('off_weekdays'), '6,7');
    await go(page, '#/records');
    await page.waitForSelector('.rg .rg-row');
    m = await cells(page, 'BM-SX-02-01');
    assert.deepEqual([m['2027-01-01'], m['2027-01-02'], m['2027-01-04'], m['2027-01-05'], m['2027-01-09']], ['LATE', 'OFF', 'LATE', 'OFF', 'OFF']);

    // Bảng Cài đặt: hai dòng lịch nghỉ hiện chữ dễ đọc, nút Sửa dẫn sang màn lịch
    await go(page, '#/admin/status');
    await page.waitForSelector('table.settings');
    const row = page.locator('table.settings tr', { hasText: 'off_dates_json' });
    assert.match(await row.textContent(), /21 ngày/);
    assert.match(await page.locator('table.settings tr', { hasText: 'off_weekdays' }).textContent(), /Thứ Bảy.*Chủ nhật/);
    assert.match(await page.textContent('.view, main'), /Lịch ngày nghỉ/);
    await row.locator('a.btn').click();
    await page.waitForSelector('.oc-months');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('iPhone, trong Tết 10/02/2027: mọi ô là ngày nghỉ, không biểu nào quá hạn; Quản trị nhập lịch 2028 bằng Đánh dấu cả khoảng', async () => {
  const now = '2027-02-10T08:10:00+07:00';
  const env = seeded(now);
  for (const code of ['BM-SX-02-01', 'BM-SX-01-01']) {
    const it = env.g.readRows_('Items').find((x) => x.code === code);
    const r = env.owner.write('record.submit', { record_id: uuid(), item_id: it.item_id, period_from: '2027-01-02', period_to: '2027-01-29', pages: 1 });
    assert.equal(r.ok, true, JSON.stringify(r));
    env.g.dbReset_();
  }
  const app = await openApp({ env, now, ...IPHONE });
  try {
    const { page } = app;
    await login(page, OWNER_CODE, OWNER_PIN);
    await go(page, '#/records');
    await page.waitForSelector('.rg .rg-row');
    const d = await cells(page, 'BM-SX-02-01');
    assert.deepEqual(Object.keys(d).filter((k) => k >= '2027-02-01').map((k) => d[k]), Array(10).fill('OFF'));
    assert.equal(d['2027-01-30'], 'DUE', 'hạn chót đã dời qua Tết');
    assert.equal((await cells(page, 'BM-CL-01-01'))['2027-01'], 'DUE', 'hồ sơ tháng 1 chưa quá hạn trong Tết');
    // Biểu mẫu khác thiếu hồ sơ từ năm 2026 thì vẫn đỏ; ba biểu bắt đầu tính 01/01/2027 thì không
    const late = await page.$$eval('.rg-row.late', (rs) => rs.map((r) => r.querySelector('.code').textContent.trim() + ' ' + [...r.querySelectorAll('.rg-cell')].map((b) => b.getAttribute('aria-label').split(':')[0] + '=' + b.className.replace(/.*c-/, '')).filter((x) => /LATE/.test(x)).join(' ')));
    for (const code of ['BM-SX-02-01', 'BM-SX-01-01', 'BM-CL-01-01']) assert.equal(late.some((x) => x.startsWith(code)), false, late.join('\n'));
    for (const x of late) assert.match(x, /=LATE/, 'dòng đỏ phải có ô !: ' + x);
    if (process.env.SHOW) console.log(late.join('\n'));
    assert.ok(await noOverflow(page));
    assert.deepEqual(await noRawKeys(page), []);
    await page.screenshot({ path: path.join(SHOTS, 'offdays-records-iphone.png'), fullPage: true });
    // Tài khoản → Quản trị → Lịch ngày nghỉ
    await go(page, '#/account');
    await page.waitForSelector('a[href="#/admin/offdays"]');
    await page.click('a[href="#/admin/offdays"]');
    await page.waitForSelector('.oc-months .oc-m');
    assert.ok(await noOverflow(page));
    await page.click('#od-next');
    assert.equal(await page.textContent('.od-year'), '2028');
    assert.match(await page.textContent('.od-list'), /Năm 2028 chưa nhập ngày lễ, Tết/);
    await page.click('[data-mode="TET"]');
    await page.fill('#od-from', '2028-01-24');
    await page.fill('#od-to', '2028-02-02');
    await page.click('#od-range');
    assert.match(await page.textContent('.od-list'), /24\/01 – 02\/02/);
    // Khoảng quá dài / ngược → báo lỗi, không đổi gì
    await page.fill('#od-from', '2028-03-01');
    await page.fill('#od-to', '2028-08-01');
    await page.click('#od-range');
    await page.waitForFunction(() => /Khoảng ngày không hợp lệ/.test((document.querySelector('#toast.show') || {}).textContent || ''));
    assert.equal(await page.locator('.oc-d.k-tet').count(), 10);
    // Chạm lại một ngày thì bỏ dấu; Bỏ đánh dấu cả khoảng
    await page.click('[data-d="2028-02-02"]');
    assert.equal(await page.locator('.oc-d.k-tet').count(), 9);
    await page.waitForTimeout(100);
    assert.ok(await noOverflow(page));
    await page.screenshot({ path: path.join(SHOTS, 'offdays-iphone.png') });
    await saveWithPin(page);
    env.g.dbReset_();
    const saved = env.g.setting_('off_dates_json');
    assert.equal(saved.filter((x) => x.d.startsWith('2028')).length, 9);
    assert.equal(saved.filter((x) => x.d.startsWith('2027')).length, 21, 'lịch 2027 giữ nguyên');
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});

test('nhắc nhập lịch: tháng 12/2027 chưa có ngày lễ 2028 → Quản trị thấy dòng vàng ở Hồ sơ, nhân viên thì không', async () => {
  const now = '2027-12-06T08:10:00+07:00';
  const env = seeded(now);
  addUser(env, 'SX2', 2, '583920', { depts: 'SX' });
  for (const [code, pin, n] of [[OWNER_CODE, OWNER_PIN, 1], ['SX2', '583920', 0]]) {
    const app = await openApp({ env, now, ...IPHONE });
    try {
      await login(app.page, code, pin);
      await go(app.page, '#/records');
      await app.page.waitForSelector('.rg .rg-row');
      assert.equal(await app.page.locator('.rg .banner.warn').count(), n, code);
      if (n) assert.match(await app.page.textContent('.rg .banner.warn'), /Năm 2028 chưa nhập ngày lễ, Tết/);
      assert.equal(await app.page.locator('.rg-off a').count(), n);
      assert.match(await app.page.textContent('.rg-off'), /Ngày nghỉ/);
    } finally { await app.close(); }
  }
});

test('app 4.17 + máy chủ 4.16 (chưa dán Code.gs): bảng kỳ như cũ, màn Lịch ngày nghỉ báo cập nhật máy chủ và không cho lưu', async () => {
  const now = '2027-01-11T08:10:00+07:00';
  const env = seeded(now);
  // Máy chủ cũ không có hai cài đặt này
  const defs = env.g.SETTINGS_DEFAULTS;
  for (let i = defs.length - 1; i >= 0; i--) if (/^off_/.test(defs[i][0])) defs.splice(i, 1);
  env.g.withWriteLock_(() => env.g.resetRewrite_('Settings', env.g.readRows_('Settings').filter((r) => !/^off_/.test(r.setting_key))));
  env.g.cache_().removeAll(['sys:state', 'cfg:settings']);
  env.g.dbReset_();
  const app = await openApp({ env, now, ...WEB });
  try {
    const { page } = app;
    await login(page, OWNER_CODE, OWNER_PIN);
    await go(page, '#/records');
    await page.waitForSelector('.rg .rg-row');
    const m = await cells(page, 'BM-SX-02-01');
    assert.equal(m['2027-01-03'], 'LATE');
    assert.equal(Object.values(m).includes('OFF'), false);
    assert.equal(await page.locator('.rg-off').count(), 0);
    await go(page, '#/admin/offdays');
    await page.waitForSelector('.banner.warn');
    assert.match(await page.textContent('.banner.warn'), /Máy chủ chưa có lịch ngày nghỉ/);
    await page.click('[data-d="2027-01-05"]');
    assert.equal(await page.isDisabled('#od-save'), true);
    assert.deepEqual(app.consoleErrors, []);
  } finally { await app.close(); }
});
