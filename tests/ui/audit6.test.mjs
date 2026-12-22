// d4.14 (Rà soát – phiên 6) phần app: T1–T3 cấp PIN tạm · T4 người thuộc bộ phận đã ngừng dùng · T5, T6 đăng xuất lúc máy chủ bận / mất mạng vẫn thu
// hồi phiên · T7–T10 đổi PIN mất phản hồi, bị thu hồi phiên · T11, T12 máy dùng chung · T13 mở khóa sai tới lần cuối · T14 chữ gõ trong hộp thoại
// quản trị · T15 bộ lọc nhật ký · T16 chữ có mã HTML ở mọi màn
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';
import { world, routes, NOW as WNOW } from '../world.mjs';

const NOW = '2026-11-30T08:10:00+07:00';
const WEB = { viewport: { width: 1440, height: 900 }, mobile: false };
const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const FAST = () => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms > 900 ? ms / 25 : ms, ...a); };
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };
const has = (page, sel, s, timeout = 15000) => page.waitForFunction(([q, x]) => [...document.querySelectorAll(q)].some((e) => (e.textContent || '').includes(x)), [sel, s], { timeout });
async function until(fn, what, ms = 12000) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('hết giờ chờ: ' + what); await new Promise((r) => setTimeout(r, 60)); } }
const rows = (env, sheet) => { env.g.dbReset_(); return JSON.parse(JSON.stringify(env.g.readRows_(sheet))); };
const user = (env, id) => rows(env, 'Users').find((u) => u.user_id === id);
const active = (env, id) => rows(env, 'Sessions').filter((s) => s.user_id === id && !s.revoked_at).length;
const go = (page, h) => page.evaluate((x) => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, h);

async function login(page, code = OWNER_CODE, pin = OWNER_PIN, { shared = false, home = true } = {}) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  if (shared) await page.check('#shared');
  await page.click('#login-btn');
  if (!home) return;
  await page.waitForSelector('.home', { timeout: 20000 });
  await page.waitForTimeout(400);
}
const primary = (page) => page.locator('.modal').last().locator('.modal-actions .btn.primary').click();
async function enterPin(page, pin = OWNER_PIN) {
  await page.waitForSelector('.modal .pin-input');
  await page.fill('.modal .pin-input', pin);
  await primary(page);
}
async function logout(page) {
  await go(page, '#/account');
  await page.click('#ac-logout');
  await page.waitForSelector('#emp', { timeout: 15000 });
}
/** Máy chủ mới + app; fn({env, c, app, page, ids, lost}); lost: thao tác → số lần máy chủ làm xong mà phản hồi không về */
const withApp = (fn, { users = [], view = IPHONE, seed, fast = false } = {}) => async () => {
  const env = freshServer({ now: NOW });
  const c = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  c.pin(OWNER_PIN);
  const ids = {};
  users.forEach(([code, lvl, pin, extra]) => { ids[code] = addUser(env, code, lvl, pin, extra); });
  const x = seed ? seed(env, c, ids) : null;
  const lost = new Map();
  const app = await openApp({ env, now: NOW, ...view, fault: (req) => {
    const n = lost.get(req.action) || 0;
    if (!n || (/^user\./.test(req.action) && !req.reauth_token)) return null;
    lost.set(req.action, n - 1);
    return 'EXEC_THEN_AS_GET';
  } });
  try {
    if (fast) { await app.context.addInitScript(FAST); await app.page.reload(); }
    await fn({ env, c, app, page: app.page, ids, lost, x });
  } finally { await app.close(); }
};
const K1 = ['NV-101', 2, '583920', { depts: 'SX' }], K2 = ['NV-102', 2, '583921', { depts: 'CL' }], K3 = ['NV-103', 2, '583922', { depts: 'KV' }];
const act = (page, kind, id) => page.click(`[data-act="${kind}"][data-id="${id}"]`, { timeout: 6000 });

test('T1 cấp PIN tạm / thêm người mà mất phản hồi: nói rõ PIN không hiện lại được và phải cấp lại, không chỉ báo "đã lưu"', withApp(async ({ env, page, ids, lost }) => {
  await login(page);
  await go(page, '#/admin/users');
  await page.waitForSelector(`[data-act="reset"][data-id="${ids['NV-101']}"]`);
  lost.set('user.resetPin', 1);
  await act(page, 'reset', ids['NV-101']);
  await primary(page);
  await enterPin(page);
  await until(() => user(env, ids['NV-101']).must_change_pin, 'máy chủ đã cấp PIN');
  await has(page, '.modal', 'không hiện lại được');
  assert.match(await page.innerText('.modal'), /NV-101/);
  assert.equal(await page.locator('.modal .temp-pin').count(), 0);
  await primary(page);
  await page.waitForFunction(() => !document.querySelector('.modal'));
  // Cấp lại: PIN hiện như thường
  await page.waitForSelector(`[data-act="reset"][data-id="${ids['NV-101']}"]`);
  await act(page, 'reset', ids['NV-101']);
  await primary(page);
  await page.waitForSelector('.modal .temp-pin');
  await primary(page);
  await page.waitForFunction(() => !document.querySelector('.modal'));
  await page.click('#u-add');
  await page.fill('.modal #f-employee_code', 'MOI-1');
  await page.fill('.modal #f-display_name', 'Người mới');
  lost.set('user.create', 1);
  await page.click('.modal [data-x="save"]');
  await until(() => rows(env, 'Users').some((u) => u.employee_code === 'MOI-1'), 'đã thêm người');
  await has(page, '.modal', 'không hiện lại được');
  assert.match(await page.innerText('.modal'), /MOI-1/);
}, { users: [K1], view: WEB, fast: true }));

test('T2 PIN tạm: lời nhắc nói đúng số giờ đang đặt ở Cấu hình (24), không cố định 72', withApp(async ({ page, ids }) => {
  await login(page);
  await go(page, '#/admin/users');
  await page.waitForSelector(`[data-act="reset"][data-id="${ids['NV-101']}"]`);
  await act(page, 'reset', ids['NV-101']);
  await primary(page);
  await enterPin(page);
  await page.waitForSelector('.modal .temp-pin');
  assert.match(await page.innerText('.modal'), /hạn 24 giờ/);
}, { users: [K1], view: WEB, seed: (env, c) => ok(c.write('settings.edit', { changes: { temp_pin_hours: 24 }, reason: 'x' })) }));

test('T3 tài khoản đang bị khóa do nhập sai PIN: vẫn khóa hẳn được ngay (nghỉ việc), không phải mở khóa trước', withApp(async ({ env, page, ids }) => {
  const id = ids['NV-101'];
  await login(page);
  await go(page, '#/admin/users');
  await page.waitForSelector(`[data-act="unlock"][data-id="${id}"]`);
  await act(page, 'lock', id);
  await page.fill('#ask-text', 'Nghỉ việc');
  await primary(page);
  await enterPin(page);
  await until(() => user(env, id).active === false, 'đã khóa');
}, { users: [K1], view: WEB, seed: (env, c, ids) => {
  env.g.dbReset_();
  env.g.withWriteLock_(() => env.g.writeCells_('Users', env.g.findRowNums_('Users', 'user_id', ids['NV-101'])[0], { locked_until: '2026-11-30T09:00:00+07:00' }));
} }));

test('T4 sửa tên người phụ trách bộ phận đã ngừng dùng: giữ nguyên bộ phận (không thành mọi bộ phận); bỏ dấu tick mới bỏ', withApp(async ({ env, page, ids }) => {
  await login(page);
  await go(page, '#/admin/users');
  const open = async (id) => { await page.waitForSelector(`[data-act="role"][data-id="${id}"]`); await act(page, 'role', id); await page.waitForSelector('.modal [data-x="save"]'); };
  await open(ids['NV-103']);
  await page.fill('.modal #f-display_name', 'Tên mới');
  await page.click('.modal [data-x="save"]');
  await enterPin(page);
  await until(() => user(env, ids['NV-103']).display_name === 'Tên mới', 'đã lưu');
  assert.equal(user(env, ids['NV-103']).dept_codes, 'KV');
  await page.waitForFunction(() => !document.querySelector('.modal'));
  // Thêm người mới: không mời chọn bộ phận đã ngừng
  await page.click('#u-add');
  await page.waitForSelector('.modal [data-dept="SX"]');
  assert.equal(await page.locator('.modal [data-dept="KV"]').count(), 0);
}, { users: [K3], view: WEB, seed: (env, c) => { const d = rows(env, 'Depts').find((r) => r.dept_code === 'KV'); ok(c.write('dept.edit', { dept_code: 'KV', name_vi: d.name_vi, name_zh: d.name_zh, active: false }, { expected_version: d.record_version })); } }));

test('T5 đăng xuất đúng lúc máy chủ bận → phiên trên máy chủ vẫn bị thu hồi ở lần vào app sau', withApp(async ({ env, page, ids }) => {
  await login(page, 'NV-101', '583920');
  const real = env.g.HANDLERS_['auth.logout'];
  let n = 0;
  env.g.HANDLERS_['auth.logout'] = () => { n++; throw env.g.apiError_('SERVER_BUSY'); };
  await logout(page);
  assert.ok(n >= 1);
  env.g.HANDLERS_['auth.logout'] = real;
  assert.equal(active(env, ids['NV-101']), 1);
  await login(page, 'NV-102', '583921');
  await until(() => active(env, ids['NV-101']) === 0, 'phiên NV-101 bị thu hồi');
}, { users: [K1, K2] }));

test('T6 hai người lần lượt đăng xuất khi máy chủ không trả lời → có mạng lại thì thu hồi đủ cả hai phiên', withApp(async ({ env, page, ids }) => {
  const real = env.g.HANDLERS_['auth.logout'];
  for (const [code, pin] of [['NV-101', '583920'], ['NV-102', '583921']]) {
    await login(page, code, pin);
    await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); });
    await logout(page);
    await page.evaluate(() => { delete navigator.onLine; });
    env.g.HANDLERS_['auth.logout'] = () => { throw env.g.apiError_('SERVER_BUSY'); }; // lần đăng nhập kế tiếp cũng chưa thu hồi được
  }
  env.g.HANDLERS_['auth.logout'] = real;
  assert.deepEqual([active(env, ids['NV-101']), active(env, ids['NV-102'])], [1, 1]);
  await login(page, 'NV-103', '583922');
  await until(() => active(env, ids['NV-101']) + active(env, ids['NV-102']) === 0, 'cả hai phiên bị thu hồi');
  assert.equal(active(env, ids['NV-103']), 1);
}, { users: [K1, K2, K3] }));

async function changePinTo(page, cur, pin) {
  await go(page, '#/account');
  await page.click('#ac-pin');
  await page.waitForSelector('#cp-btn');
  await page.fill('#cur', cur); await page.fill('#new1', pin); await page.fill('#new2', pin);
  await page.click('#cp-btn');
}
const backInApp = (page) => page.waitForFunction(() => !document.querySelector('#cp-btn') && !document.querySelector('#emp') && document.querySelector('.view-page'), null, { timeout: 25000 });
const badTries = (env, id) => rows(env, 'AuthAttempts').filter((a) => a.user_id === id && a.outcome !== 'SUCCESS').length;

test('T7 đổi PIN mà phản hồi mất một lần: tự gửi lại rồi vào app bằng PIN mới, không bị đá ra màn Đăng nhập', withApp(async ({ env, page, lost, ids }) => {
  await login(page, 'NV-101', '583920');
  lost.set('pin.change', 1);
  await changePinTo(page, '583920', '716253');
  await backInApp(page);
  assert.equal(lost.get('pin.change'), 0);
  assert.equal(badTries(env, ids['NV-101']), 0);
  await logout(page);
  await login(page, 'NV-101', '716253');
}, { users: [K1], fast: true }));

test('T8 đổi PIN mà máy chủ không trả lời cả ba lần: báo chưa chắc đã đổi và cách làm tiếp; bấm Lưu lại là xong', withApp(async ({ env, page, lost, ids }) => {
  await login(page, 'NV-101', '583920');
  lost.set('pin.change', 3);
  await changePinTo(page, '583920', '716253');
  await page.waitForFunction(() => document.querySelector('#cp-err')?.textContent, null, { timeout: 20000 });
  assert.match(await page.innerText('#cp-err'), /thử PIN mới trước/);
  await page.click('#cp-btn');
  await backInApp(page);
  assert.equal(badTries(env, ids['NV-101']), 0);
}, { users: [K1], fast: true }));

test('T9 đang ở màn đổi PIN thì bị thu hồi phiên (Quản trị khóa): về màn Đăng nhập có lời báo, không kẹt', withApp(async ({ env, page, c, ids }) => {
  await login(page, 'NV-101', '583920');
  await go(page, '#/account');
  await page.click('#ac-pin');
  await page.waitForSelector('#cp-btn');
  ok(c.write('user.lock', { user_id: ids['NV-101'], reason: 'thử' }, { expected_version: user(env, ids['NV-101']).record_version }));
  await page.fill('#cur', '583920'); await page.fill('#new1', '716253'); await page.fill('#new2', '716253');
  await page.click('#cp-btn');
  await page.waitForSelector('#emp', { timeout: 15000 });
}, { users: [K1] }));

test('T10 đổi PIN tạm lần đầu mà mất phản hồi: vào được app, không báo "PIN tạm không còn dùng được"', withApp(async ({ page, lost, x }) => {
  await login(page, 'MOI-1', x, { home: false });
  await page.waitForSelector('#cp-btn', { timeout: 15000 });
  await page.fill('#new1', '716253'); await page.fill('#new2', '716253');
  lost.set('pin.change', 1);
  await page.click('#cp-btn');
  await page.waitForSelector('.home', { timeout: 25000 });
}, { fast: true, seed: (env, c) => ok(c.write('user.create', { user_id: uuid(), employee_code: 'MOI-1', display_name: 'Mới', role_level: 2, dept_codes: [] })).data.temp_pin }));

const store = (page, kind, name) => page.evaluate(([k, s]) => new Promise((res) => {
  indexedDB.databases().then((l) => {
    const n = l.map((d) => d.name).find((x) => x.endsWith(k)); const o = indexedDB.open(n);
    o.onsuccess = () => { const q = o.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { o.result.close(); res(JSON.stringify(q.result)); }; };
  });
}), [kind, name]);
/** Phiên trên máy chủ hết hạn → bấm Đồng bộ thì về màn Đăng nhập */
async function expire(env, page) {
  const real = env.g.HANDLERS_['sync.changes'];
  env.g.HANDLERS_['sync.changes'] = () => { throw env.g.apiError_('SESSION_EXPIRED'); };
  await go(page, '#/account');
  await page.click('#ac-sync');
  await page.waitForSelector('#emp', { timeout: 15000 });
  env.g.HANDLERS_['sync.changes'] = real;
}

test('T11 chuyển máy sang "Máy dùng chung": PIN mở khóa ngoại tuyến đã lưu trước đó bị xóa', withApp(async ({ env, page }) => {
  await login(page, 'NV-101', '583920');
  assert.match(await store(page, '_auth', 'kv'), /verifier/);
  await expire(env, page);
  await login(page, 'NV-101', '583920', { shared: true });
  assert.doesNotMatch(await store(page, '_auth', 'kv'), /verifier/);
}, { users: [K1] }));

test('T12 máy dùng chung: phiên người trước hết hạn, người khác đăng nhập trong cùng tab lúc máy chủ bận → không còn dữ liệu, quyền của người trước', withApp(async ({ env, page }) => {
  await login(page, 'TBP', '583924', { shared: true });
  assert.match(await store(page, '_data', 'records'), /BM-SX-02-01/);
  await expire(env, page);
  const boot = env.g.HANDLERS_['sync.bootstrap'];
  env.g.HANDLERS_['sync.bootstrap'] = () => { throw env.g.apiError_('SERVER_BUSY'); };
  await login(page, 'NV-103', '583922', { shared: true, home: false });
  await page.waitForSelector('.view-page', { timeout: 20000 });
  await page.waitForTimeout(800);
  assert.doesNotMatch(await store(page, '_data', 'records'), /BM-SX-02-01/);
  env.g.HANDLERS_['sync.bootstrap'] = boot;
}, { users: [['TBP', 3, '583924', { depts: 'SX' }], K3] }));

test('T13 mở khóa ngoại tuyến sai tới lần khóa cuối: xóa luôn dữ liệu đã tải trên máy (nháp giữ lại)', withApp(async ({ page }) => {
  await login(page, 'NV-101', '583920');
  assert.match(await store(page, '_data', 'records'), /BM-SX-02-01/);
  const r = await page.evaluate(async () => {
    const a = await import('./js/auth.js'), real = Date.now;
    let last;
    for (let k = 0, t = 0; k < 15; k++) { t += 20 * 60000; Date.now = () => real() + t; last = await a.offlineUnlock('000001'); }
    Date.now = real;
    return last;
  });
  assert.equal(r.wiped, true);
  assert.doesNotMatch(await store(page, '_data', 'records'), /BM-SX-02-01/);
}, { users: [K1] }));

test('T14 hộp thoại quản trị: mất sóng lúc lưu người dùng / bộ phận, gõ sai email nhận nhắc hạn → chữ đã gõ còn nguyên', withApp(async ({ env, page, lost }) => {
  await login(page);
  await go(page, '#/admin/users');
  await page.click('#u-add');
  await page.fill('.modal #f-employee_code', 'MOI-7');
  await page.fill('.modal #f-display_name', 'Nguyễn Thử');
  await page.click('.modal [data-x="save"]');
  await page.waitForSelector('.modal .pin-input');
  const real = env.g.HANDLERS_['user.create'];
  env.g.HANDLERS_['user.create'] = () => { throw env.g.apiError_('SERVER_BUSY'); };
  await page.fill('.modal .pin-input', OWNER_PIN);
  await primary(page);
  await has(page, '.toast, .modal .form-err', 'bận', 20000);
  assert.equal(await page.inputValue('.modal #f-display_name'), 'Nguyễn Thử');
  env.g.HANDLERS_['user.create'] = real;
  await page.click('.modal [data-x="save"]');
  await page.waitForSelector('.modal .temp-pin', { timeout: 20000 });
  await primary(page);
  // Gmail nhắc hạn: email thiếu đuôi
  await go(page, '#/admin/mail');
  await page.waitForSelector('[data-email]');
  await page.locator('[data-email]').first().click();
  await page.fill('#ml-email-in', 'nguyen.thu@congty');
  await primary(page);
  await page.waitForFunction(() => !document.querySelector('.modal'));
  await page.locator('[data-email]').first().click();
  assert.equal(await page.inputValue('#ml-email-in'), 'nguyen.thu@congty');
}, { view: WEB, fast: true }));

test('T14b người khác vừa sửa người dùng / bộ phận: báo xung đột một lần rồi màn lên bản mới, bấm lại là lưu được', withApp(async ({ env, c, page, ids }) => {
  const id = ids['NV-101'];
  await login(page);
  await go(page, '#/admin/users');
  await page.waitForSelector(`[data-act="lock"][data-id="${id}"]`);
  ok(c.write('user.setRole', { user_id: id, display_name: 'Tên khác', role_level: 2, dept_codes: ['SX'], iso_secretary: false, auditor: false }, { expected_version: user(env, id).record_version }));
  const lock = async (pin) => { await act(page, 'lock', id); await page.fill('#ask-text', 'Nghỉ việc'); await primary(page); if (pin) await enterPin(page); };
  await lock(true);
  await has(page, '.view', 'Tên khác');
  await lock(false);
  await until(() => user(env, id).active === false, 'đã khóa');
  await go(page, '#/admin/depts');
  await page.waitForSelector('.view button[data-dept="KV"]');
  const d = rows(env, 'Depts').find((r) => r.dept_code === 'KV');
  ok(c.write('dept.edit', { dept_code: 'KV', name_vi: 'Kho vận 2', name_zh: d.name_zh, active: true }, { expected_version: d.record_version }));
  const edit = async () => { await page.click('.view button[data-dept="KV"]'); await page.fill('.modal #f-name_zh', '仓储'); await page.click('.modal [data-x="save"]'); };
  await edit();
  await has(page, '.view', 'Kho vận 2');
  await edit();
  await until(() => { const x = rows(env, 'Depts').find((r) => r.dept_code === 'KV'); return x.name_zh === '仓储' && x.name_vi === 'Kho vận 2'; }, 'đã lưu bộ phận');
}, { users: [K1], view: WEB }));

test('T15 nhật ký thao tác: mỗi loại việc đã ghi đều có trong ô lọc, lọc ra đúng dòng', async () => {
  const w = world();
  const app = await openApp({ env: w.env, now: WNOW, ...WEB });
  const { page } = app;
  try {
    await login(page);
    await go(page, '#/admin/audit');
    await page.waitForSelector('#a-act');
    const opts = await page.$$eval('#a-act option', (l) => l.map((o) => o.value).filter(Boolean));
    const acts = [...new Set(rows(w.env, 'AuditLogs').map((a) => a.action))].filter((a) => !/^(auth|session|pin|sample|admin|sync)\./.test(a));
    assert.deepEqual(acts.filter((a) => !opts.some((o) => a.startsWith(o))), []);
    await page.selectOption('#a-act', 'record.');
    await page.waitForFunction(() => { const l = [...document.querySelectorAll('.audit .rec-name code')]; return l.length && l.every((x) => x.textContent.startsWith('record.')); }, null, { timeout: 8000 });
  } finally { await app.close(); }
});

/* Chữ người dùng nhập có mã HTML: mọi màn, bản xem trước báo cáo và tem đều hiện thành chữ, không chạy, không thành thẻ */
const EVIL = '<img src=x onerror="window.__xss=1"><b id="xss">x</b>\'">&lt;';
const TEXT = /_(vi|zh)$|_text$|_name$|^(name|title|note|remark|reason|holder|flow|keep|law|cls|where_note|display_name|file_name|location|serial|return_reason|cancel_reason|void_reason|error_code|chair_name)$/;
const ENUM = /^(set|sheet)_name$/;
/** Đặt mã HTML vào mọi ô chữ của mọi bảng (và mọi chuỗi chữ trong ô JSON nghiệp vụ); trả số ô */
function poison(env) {
  env.g.dbReset_();
  let n = 0;
  const deep = (v, k) => (typeof v === 'string' ? (TEXT.test(k) || /^(vi|zh|note|t|r|q|qty)$/.test(k) ? EVIL : v) : Array.isArray(v) ? v.map((x) => deep(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, deep(b, a)])) : v);
  env.g.withWriteLock_(() => {
    Object.keys(env.g.SHEETS).forEach((sh) => {
      if (['Settings', 'SystemState', 'Operations', 'AuthAttempts', 'Sessions'].includes(sh)) return;
      env.rows(sh).forEach((r) => {
        const upd = {};
        Object.keys(r).forEach((k) => {
          if (/^__/.test(k)) return;
          if (TEXT.test(k) && !ENUM.test(k) && typeof r[k] === 'string' && r[k]) upd[k] = EVIL;
          else if (/_json$/.test(k) && !/^(snapshot|stats|layout|sheets|rows|raw)_json$/.test(k) && r[k] && typeof r[k] === 'object') { const d = deep(r[k], k); if (JSON.stringify(d) !== JSON.stringify(r[k])) upd[k] = d; }
        });
        if (Object.keys(upd).length) { env.g.writeCells_(sh, r.__row, upd); n += Object.keys(upd).length; }
      });
    });
  });
  env.g.dbReset_();
  env.g.cache_().remove('users:dir');
  return n;
}
for (const [name, view] of [['iPhone', IPHONE], ['web', WEB]]) {
  test(`T16 chữ có mã HTML: mọi màn hiện thành chữ, không tạo thẻ, không chạy mã (${name})`, async () => {
    const w = world();
    const n = poison(w.env);
    assert.ok(n > 200, 'số ô đã đặt mã HTML: ' + n);
    const app = await openApp({ env: w.env, now: WNOW, ...view });
    const { page } = app;
    const seen = {};
    try {
      await login(page);
      const list = [...routes(w), ...['CATALOG', 'RECORDS', 'COVERAGE', 'CAPA', 'NCR', 'DIST'].map((k) => '/reports?kind=' + k)];
      for (const r of list) {
        if (r.startsWith('/reports?')) { await go(page, '#/account'); await page.waitForSelector('#ac-pin'); }
        await go(page, '#' + r);
        await page.waitForTimeout(250);
        await page.waitForFunction(() => { const v = document.querySelector('.view-page:last-child'); return v && !v.querySelector('.spinner'); }, null, { timeout: 8000 }).catch(() => {});
        if (r.startsWith('/reports?')) { const b = page.locator('#rp-run'); if (await b.count()) { await b.first().click(); await page.waitForSelector('.paper-meta', { timeout: 8000 }).catch(() => {}); } }
        const bad = await page.evaluate(() => ({ xss: window.__xss || 0, tags: document.querySelectorAll('#xss, img[src="x"]').length, shown: (document.body.textContent.match(/onerror=/g) || []).length }));
        seen[r] = bad.shown;
        assert.deepEqual([bad.xss, bad.tags], [0, 0], `màn ${r}: ${JSON.stringify(bad)}`);
      }
      if (process.env.SHOW) console.log(JSON.stringify(seen));
      assert.ok(Object.values(seen).filter(Boolean).length > 40, JSON.stringify(seen));
    } finally { await app.close(); }
  });
}
