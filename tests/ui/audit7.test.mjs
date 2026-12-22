// d4.15 (Rà soát – phiên 7) phần app: V1, V2 khôi phục bản sao lưu khi máy đang mở app · V3 xóa sạch mà mất phản hồi · V4 xóa sạch dừng vì sao lưu
// hỏng · V5, V6 màn Sao lưu trong lúc chờ bản sao lưu chạy (chỉ trên máy chủ giả lập)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';
import { world, WHO, NOW } from '../world.mjs';

const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const FAST = () => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms > 900 ? ms / 25 : ms, ...a); };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };
const has = (page, sel, s, timeout = 15000) => page.waitForFunction(([q, x]) => [...document.querySelectorAll(q)].some((e) => (e.textContent || '').includes(x)), [sel, s], { timeout });
async function until(fn, what, ms = 15000) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('hết giờ chờ: ' + what); await new Promise((r) => setTimeout(r, 60)); } }
const rows = (env, sheet) => { env.g.dbReset_(); return JSON.parse(JSON.stringify(env.g.readRows_(sheet))); };
const go = (page, h) => page.evaluate((x) => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, h);
const primary = (page) => page.locator('.modal').last().locator('.modal-actions .btn.primary').click();

async function login(page, code, pin = WHO[code].pin) {
  await page.waitForSelector('#emp', { timeout: 20000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.home', { timeout: 20000 });
  await page.waitForTimeout(400);
}
async function enterPin(page) {
  await page.waitForSelector('.modal .pin-input');
  await page.fill('.modal .pin-input', OWNER_PIN);
  await primary(page);
}
const withWorld = (fn, { view = {}, fast = false, fault = null } = {}) => async () => {
  const w = world();
  const app = await openApp({ env: w.env, now: NOW, ...view, fault });
  try {
    if (fast) { await app.context.addInitScript(FAST); await app.page.reload(); }
    await fn({ w, env: w.env, c: w.c, app, page: app.page });
  } finally { await app.close(); }
};
function backup(env) {
  const m = env.g.backupData();
  assert.equal(m.status, 'VERIFIED');
  env.clock.offset += 5 * 60000;
  env.g.dbReset_();
  return m;
}
function restore(env, m) {
  env.props.setProperty('RESTORE_REF', m.folder);
  env.g.adminRestoreBackup();
  env.g.dbReset_();
}
const wake = (page) => page.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {});
/** Điền Nộp hồ sơ dạng hồ sơ giấy (không ảnh, có ghi chú) rồi Lưu */
async function submitPaper(page, item, day, note) {
  await go(page, '#/record/new?item=' + item.item_id);
  await page.waitForSelector('form.rec-form');
  await page.fill('#f-from', day); await page.fill('#f-to', day);
  await page.dispatchEvent('#f-to', 'change');
  await page.fill('form.rec-form textarea', note);
  await page.click('#rf-save');
  await page.waitForFunction(() => !document.querySelector('form.rec-form'), null, { timeout: 15000 });
}

test('V1 khôi phục lúc điện thoại đang mở app và có hồ sơ chưa gửi: báo dữ liệu đã đặt lại, đăng nhập lại thấy đúng dữ liệu bản sao lưu; hồ sơ chưa gửi nằm ở Nháp thế hệ dữ liệu cũ, không tự gửi', withWorld(async ({ w, env, c, app, page }) => {
  const m = backup(env);
  const it = w.item('BM-SX-02-01');
  ok(c.SX2.write('record.submit', { record_id: uuid(), item_id: it.item_id, period_from: '2026-11-08', period_to: '2026-11-08', pages: 0, note: 'sau sao lưu' }));
  const had = rows(env, 'Records').length;
  await login(page, 'SX2');
  await go(page, '#/record/new?item=' + it.item_id);
  await page.waitForSelector('form.rec-form');
  await go(page, '#/records');
  await app.offline(true);
  await submitPaper(page, it, '2026-11-09', 'chưa gửi');
  restore(env, m);
  assert.equal(rows(env, 'Records').length, had - 1);
  await app.offline(false);
  await wake(page);
  await page.waitForSelector('#emp', { timeout: 20000 });
  await has(page, '#app', 'Dữ liệu đã được đặt lại');
  await login(page, 'SX2');
  await page.waitForTimeout(1200);
  assert.equal(rows(env, 'Records').length, had - 1, 'không tự gửi hồ sơ của dữ liệu cũ');
  await go(page, '#/account/drafts');
  await has(page, '.view', 'Nháp thế hệ dữ liệu cũ');
  await page.click('[data-tab="old"]');
  await has(page, '.view .rec-card', 'BM-SX-02-01');
  // Ghi tiếp bình thường
  await submitPaper(page, it, '2026-11-10', 'sau khôi phục');
  await until(() => rows(env, 'Records').some((r) => /sau khôi phục/.test(JSON.stringify(r))), 'gửi hồ sơ mới');
  assert.ok(!rows(env, 'Records').some((r) => /chưa gửi|sau sao lưu/.test(JSON.stringify(r))));
}));

test('V2 người đăng nhập sau lúc sao lưu: khôi phục xong app vẫn báo dữ liệu đã đặt lại (không báo hết phiên khó hiểu), đăng nhập lại được', withWorld(async ({ env, page }) => {
  const m = backup(env);
  await login(page, 'SX3');
  restore(env, m);
  await go(page, '#/account');
  await page.waitForSelector('#emp, #ac-sync');
  if (await page.locator('#ac-sync').count()) await page.click('#ac-sync', { timeout: 3000 }).catch(() => {});
  await page.waitForSelector('#emp', { timeout: 20000 });
  await has(page, '#app', 'Dữ liệu đã được đặt lại');
  await login(page, 'SX3');
}));

const openReset = async (page, mode = 'KEEP_CATALOG') => {
  await login(page, OWNER_CODE);
  await go(page, '#/admin/reset');
  await page.waitForSelector('#rs-mode');
  await page.click(`[data-mode="${mode}"]`);
  await page.fill('#rs-text', 'XÓA TOÀN BỘ');
  await page.click('#rs-go');
  await page.waitForSelector('.modal');
  await primary(page);
  await enterPin(page);
};

test('V3 xóa sạch xong mà phản hồi không về: app không báo lỗi như chưa xóa, đưa về đăng nhập kèm lời báo dữ liệu đã đặt lại; đăng nhập lại thấy đã xóa đúng một lần', () => {
  let lost = 0;
  return withWorld(async ({ env, page }) => {
    const items = rows(env, 'Items').length;
    await openReset(page);
    await page.waitForSelector('#emp', { timeout: 30000 });
    await has(page, '#app', 'Dữ liệu đã được đặt lại');
    assert.equal(lost, 1);
    assert.equal(rows(env, 'Records').length, 0);
    assert.equal(rows(env, 'Items').length, items);
    assert.equal(rows(env, 'AuditLogs').filter((a) => a.action === 'system.reset').length, 1);
    await login(page, OWNER_CODE);
    await go(page, '#/admin/reset');
    await has(page, '.xs-card', 'giữ danh mục');
  }, { fast: true, fault: (req) => (req.action === 'system.reset' && req.reauth_token && !lost++ ? 'EXEC_THEN_AS_GET' : null) })();
});

test('V4 xóa sạch mà bản sao lưu trước khi xóa hỏng: báo rõ lý do, chưa xóa gì, app dùng tiếp được, chữ xác nhận còn đó', withWorld(async ({ env, page }) => {
  const n = rows(env, 'Records').length;
  const real = env.g.backupDataRun_;
  env.g.backupDataRun_ = () => ({ status: 'FAILED', error: 'Drive bận' });
  await openReset(page);
  await page.waitForSelector('#toast.show.err', { timeout: 20000 });
  assert.match(await page.textContent('#toast'), /sao lưu/i);
  assert.equal(rows(env, 'Records').length, n);
  assert.equal(await page.inputValue('#rs-text'), 'XÓA TOÀN BỘ');
  assert.equal(await page.isDisabled('#rs-go'), false);
  env.g.backupDataRun_ = real;
  await go(page, '#/records');
  await page.waitForSelector('.view table, .view .rec-grid, .view .card', { timeout: 15000 });
}));

test('V5 đang chờ bản sao lưu chạy: màn tự cập nhật mà email tài khoản thứ hai đang gõ không mất', withWorld(async ({ env, page }) => {
  await login(page, OWNER_CODE);
  await go(page, '#/admin/backup');
  await page.click('#bk-run');
  await enterPin(page);
  await page.waitForSelector('#bk-queued');
  await page.fill('#mi-email', 'ban-sao@vi-du.vn');
  await page.waitForTimeout(6500);
  assert.equal(await page.inputValue('#mi-email'), 'ban-sao@vi-du.vn');
  env.g.backupData();
  await page.waitForSelector('#bk-run', { timeout: 12000 });
  assert.equal(await page.inputValue('#mi-email'), 'ban-sao@vi-du.vn');
  assert.match(await page.textContent('.bk'), /Đã kiểm chứng/);
}, { view: WEB }));

test('V6 đang chờ bản sao lưu mà máy chủ bận lâu: màn giữ nguyên rồi tự cập nhật tiếp, không kẹt ở dòng báo lỗi, không mất chữ đang gõ', withWorld(async ({ env, page }) => {
  await login(page, OWNER_CODE);
  await go(page, '#/admin/backup');
  await page.click('#bk-run');
  await enterPin(page);
  await page.waitForSelector('#bk-queued');
  await page.fill('#mi-email', 'ban-sao@vi-du.vn');
  const real = env.g.HANDLERS_['backup.view']; let n = 0;
  env.g.HANDLERS_['backup.view'] = () => { n++; throw env.g.apiError_('SERVER_BUSY'); };
  await until(() => n >= 8, 'app hỏi lại nhiều lần khi máy chủ bận', 30000);
  assert.equal(await page.locator('.bk').count(), 1, 'màn sao lưu còn nguyên');
  env.g.backupData();
  env.g.HANDLERS_['backup.view'] = real;
  await page.waitForSelector('#bk-run', { timeout: 20000 });
  assert.equal(await page.inputValue('#mi-email'), 'ban-sao@vi-du.vn');
}, { view: WEB, fast: true }));
