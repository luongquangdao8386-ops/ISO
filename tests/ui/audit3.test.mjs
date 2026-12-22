// d4.11 (Rà soát – phiên 3) phần app: B1 app để mở qua nửa đêm: bảng kỳ, trang chủ sang ngày mới · B2 xoay máy / kéo cửa sổ không mất hồ sơ
// đang ghi · B3 nộp lại hồ sơ khi phát sinh giữ đúng ngày cũ · B4 lưu kết nối app này không xóa ô đang gõ của app kia · B5 chọn ảnh hai
// lượt liền nhau không mất trang
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, makeClient, addUser, OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';
import { ME_URL, CS_URL, ME_KEY, CS_KEY, fakeApps } from '../feed-mock.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const NOW = '2026-11-11T22:10:00+07:00';

function seeded() {
  const env = freshServer({ now: NOW });
  const c = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'SX2', 2, '583920', { depts: 'SX' });
  return { env, c };
}
const itemOf = (env, code) => { env.g.dbReset_(); return env.rows('Items').find((x) => x.code === code); };
async function login(page, code = 'SX2', pin = '583920') {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.home', { timeout: 20000 });
  await page.waitForTimeout(400);
}
const openWith = async (fn, { user, prep, ...opt } = {}) => {
  const s = seeded();
  if (prep) prep(s);
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE, ...opt });
  try {
    await login(app.page, ...(user || []));
    await fn({ ...s, app, page: app.page });
  } finally { await app.close(); }
};
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
/** Ngày sang ngày mới trên cả máy chủ giả lẫn trình duyệt */
async function nextDay(app, env, iso) {
  env.clock.offset += Date.parse(iso) - env.g.now_().getTime();
  await app.context.clock.setFixedTime(new Date(iso));
}
/** [mã kỳ của ô cuối, chữ cột cuối] của biểu hằng ngày */
const lastCell = (page, code) => page.evaluate((c) => {
  const row = [...document.querySelectorAll('.rg-row')].find((r) => r.querySelector('.code').textContent.trim() === c);
  if (!row) return null;
  const cells = [...row.querySelectorAll('.rg-cell')], ticks = [...row.closest('.rg-sec').querySelectorAll('.rg-ticks b')];
  return [cells[cells.length - 1].title.slice(0, 10), ticks[ticks.length - 1].textContent];
}, code);

test('B1 mất mạng, app để mở qua nửa đêm: bảng kỳ sang ngày mới, đầu cột khớp ô; trang chủ đếm quá hạn theo ngày mới', () => openWith(async ({ app, env, page }) => {
  await go(page, '#/records');
  await page.waitForSelector('.rg-row');
  const before = await lastCell(page, 'BM-SX-02-01');
  assert.equal(before[0], '2026-11-11');
  await app.offline(true);
  await nextDay(app, env, '2026-11-12T06:00:00+07:00');
  await go(page, '#/');
  await page.waitForSelector('.home');
  await go(page, '#/records');
  await page.waitForSelector('.rg-row');
  const after = await lastCell(page, 'BM-SX-02-01');
  assert.equal(after[0], '2026-11-12', 'ô cuối là hôm nay');
  assert.notEqual(after[1], before[1], 'đầu cột cũng sang ngày mới');
}));

test('B1b sáng hôm sau mở lại app đang nằm ở bảng Hồ sơ: màn tự sang ngày mới dù máy chủ không có gì đổi', () => openWith(async ({ app, env, page }) => {
  await go(page, '#/records');
  await page.waitForSelector('.rg-row');
  await nextDay(app, env, '2026-11-12T06:00:00+07:00');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => [...document.querySelectorAll('.rg-row .rg-cell')].some((b) => b.title.startsWith('2026-11-12')), null, { timeout: 8000 });
}));

test('B1c máy tính bật sẵn màn Hồ sơ qua đêm, không ai chạm: vẫn sang ngày mới', () => openWith(async ({ app, env, page }) => {
  await go(page, '#/records');
  await page.waitForSelector('.rg-row');
  await nextDay(app, env, '2026-11-12T06:00:00+07:00');
  // Bộ hẹn mỗi phút của app (không chờ thật 60 giây)
  await page.evaluate(async () => { const A = await import('./js/app.js'); if (A.onNewDay) await A.onNewDay(); });
  await page.waitForFunction(() => [...document.querySelectorAll('.rg-row .rg-cell')].some((b) => b.title.startsWith('2026-11-12')), null, { timeout: 5000 });
}, WEB));

test('B2 xoay iPad / kéo cửa sổ qua mức đổi bố cục khi đang ghi hồ sơ: ghi chú, ngày, ảnh còn nguyên; màn xem vẫn vẽ lại', () => openWith(async ({ env, page }) => {
  await go(page, '#/record/new?item=' + itemOf(env, 'BM-SX-02-01').item_id);
  await page.waitForSelector('#f-note');
  await page.fill('#f-note', 'Sổ tháng 11 ở tủ số 3');
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 80; c.height = 60; c.getContext('2d').fillRect(0, 0, 40, 40);
    const dt = new DataTransfer(); dt.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'trang.png', { type: 'image/png' }));
    const el = document.querySelector('#rf-pick'); el.files = dt.files; el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForSelector('.rec-pages .rec-page');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.setViewportSize({ width: 600, height: 900 });
  await page.waitForTimeout(500);
  assert.equal(await page.inputValue('#f-note'), 'Sổ tháng 11 ở tủ số 3');
  assert.equal(await page.locator('.rec-pages .rec-page').count(), 1);
  await go(page, '#/records');
  await page.waitForSelector('.rg-row');
  await page.evaluate(() => { document.querySelector('.rg-row').dataset.old = '1'; });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(() => document.querySelector('.rg-row') && !document.querySelector('.rg-row').dataset.old, null, { timeout: 5000 });
}, WEB));

test('B3 nộp lại hồ sơ khi phát sinh bị trả lại: ô ngày là ngày của hồ sơ cũ, không phải hôm nay', () => openWith(async ({ env, page }) => {
  const it = itemOf(env, 'BM-SX-03-01') || env.rows('Items').find((x) => x.period_type === 'EVENT' && x.dept_code === 'SX' && x.status === 'ISSUED');
  const rec = env.rows('Records').find((r) => r.note === 'thử trả lại');
  await go(page, '#/record/' + rec.record_id);
  await page.waitForSelector(`a[href*="/record/new?item=${it.item_id}"]`);
  await page.click(`a[href*="/record/new?item=${it.item_id}"]`);
  await page.waitForSelector('#f-event_date');
  assert.equal(await page.inputValue('#f-event_date'), '2026-11-03');
}, {
  prep: ({ env, c }) => {
    const it = env.rows('Items').find((x) => x.dept_code === 'SX' && x.status === 'ISSUED');
    const row = { ...env.g.clone_(env.g.findOne_('Items', 'item_id', it.item_id)), period_type: 'EVENT', period_days: null }; delete row.__row;
    env.g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]);
    env.g.dbReset_();
    const sx = makeClient(env); sx.login('SX2', '583920');
    const id = uuid();
    const r = sx.write('record.submit', { record_id: id, item_id: it.item_id, period_from: '2026-11-03', period_to: '2026-11-03', record_date: '2026-11-03', pages: 1, note: 'thử trả lại' });
    assert.equal(r.ok, true, JSON.stringify(r));
    c.pin(OWNER_PIN);
    const b = c.write('record.return', { record_id: id, reason_vi: 'mờ, chụp lại', reason: 'mờ, chụp lại' }, { expected_version: r.record_version });
    assert.equal(b.ok, true, JSON.stringify(b));
  }
}));

test('B4 Kết nối: đang gõ link và mã của Checksheet, bấm Lưu M&E — ô của Checksheet còn nguyên', () => openWith(async ({ page }) => {
  await go(page, '#/links');
  await page.waitForSelector('#lk-url-ME');
  await page.fill('#lk-url-CS', CS_URL);
  await page.fill('#lk-key-CS', CS_KEY);
  await page.fill('#lk-url-ME', ME_URL);
  await page.fill('#lk-key-ME', ME_KEY);
  await page.click('[data-save="ME"]');
  await page.waitForSelector('.modal .pin-input');
  await page.fill('.modal .pin-input', OWNER_PIN);
  await page.locator('.modal:has(.pin-input) .btn.primary').click();
  await page.waitForSelector('[data-sync="ME"]', { timeout: 15000 });
  assert.equal(await page.inputValue('#lk-url-CS'), CS_URL);
  assert.equal(await page.inputValue('#lk-key-CS'), CS_KEY);
  assert.equal(await page.inputValue('#lk-key-ME'), '', 'mã vừa lưu không để lại trên màn');
}, { ...WEB, user: [OWNER_CODE, OWNER_PIN], prep: ({ env }) => fakeApps(env, { ME: [{ form_code: 'BM-CĐ-04-03', date: '2026-11-10', count: 1 }], CS: [] }) }));

test('B5 chọn 6 tệp rồi chụp thêm ngay khi app còn đang xử lý: chưa xong hết thì chưa cho Lưu, đủ trang, đúng thứ tự', () => openWith(async ({ env, page }) => {
  await go(page, '#/record/new?item=' + itemOf(env, 'BM-SX-02-01').item_id);
  await page.waitForSelector('#f-note');
  const early = await page.evaluate(async () => {
    const img = async (w, h, name) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${i},80%,50%)`; x.fillRect((i * 97) % w, (i * 57) % h, 300, 200); } return new File([await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95))], name, { type: 'image/jpeg' }); };
    const big = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => img(4000, 3000, `lon${n}.jpg`)));
    const small = await img(60, 40, 'nho.jpg');
    const put = (sel, files) => { const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f)); const el = document.querySelector(sel); el.files = dt.files; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const save = document.querySelector('#rf-save'), n = () => document.querySelectorAll('.rec-pages .rec-page').length;
    put('#rf-pick', big);
    put('#rf-cam', [small]);
    let bad = 0;
    for (let t = 0; t < 600 && n() < 7; t++) { await new Promise((r) => requestAnimationFrame(r)); if (!save.disabled && n() < 7 && t > 2) bad++; }
    return { bad, n: n(), save: save.disabled };
  });
  assert.equal(early.n, 7);
  assert.equal(early.bad, 0, 'nút Lưu bật khi còn ảnh đang xử lý');
}));

test('B6 gợi ý khoảng ngày: tính cả hồ sơ đang chờ gửi; đã nộp tới hôm nay thì chỉ gợi ý hôm nay, không quay về đầu tháng', () => openWith(async ({ app, env, page }) => {
  const id = itemOf(env, 'BM-SX-02-01').item_id;
  const range = async () => {
    await go(page, '#/');
    await page.waitForSelector('.home');
    await go(page, '#/record/new?item=' + id);
    await page.waitForSelector('#f-from');
    return [await page.inputValue('#f-from'), await page.inputValue('#f-to')];
  };
  const queue = (from, to) => page.evaluate(async ({ id, from, to }) => {
    const S = await import('./js/sync.js');
    const r = crypto.randomUUID();
    await S.enqueue('record.submit', { record_id: r, item_id: id, period_from: from, period_to: to, record_date: '', pages: 1, note: 'thử' }, { entity_type: 'RECORD', entity_id: r });
    (await import('./js/data.js')).invalidateRecordStatus();
  }, { id, from, to });
  await range(); // tải mã màn trước khi mất mạng
  await app.offline(true);
  await queue('2026-11-01', '2026-11-08');
  assert.deepEqual(await range(), ['2026-11-09', '2026-11-11']);
  await queue('2026-11-09', '2026-11-11');
  assert.deepEqual(await range(), ['2026-11-11', '2026-11-11']);
}));
