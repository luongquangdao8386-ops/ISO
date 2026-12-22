// d4.9 (Rà soát – phiên 1) phần app: B1 một hồ sơ lỗi không chặn hồ sơ khác · B2 đọc bộ nhớ máy lỗi không mất dữ liệu · B3 tải lại đứt
// giữa chừng · B4 mở bằng PIN lúc máy chủ chậm rồi tự nối lại, tự gửi lại · B5 đổi quyền thì màn đang mở vẽ lại · B6 máy hết chỗ lúc lưu hồ sơ
// nhiều trang · B7 đồng hồ chỉnh lùi, qua nửa đêm · B8 mất phản hồi rồi bấm Lưu lại: không ghi trùng · B9 đổi người dùng giữa lượt gửi
// · B10 hai lượt lấy thay đổi chồng nhau · B11 xóa nháp hồ sơ thì trang ảnh đi theo · B12 sang màn khác lúc đang lưu: không kéo về, không mất chữ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, userClient, addUser, fakeJpegB64, OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';

const IPHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const NOW = '2026-11-11T08:10:00+07:00';

function seeded() {
  const env = freshServer({ now: NOW });
  const c = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  addUser(env, 'SX2', 2, '583920', { depts: 'SX' });
  return { env, c };
}
const itemOf = (env, code) => env.rows('Items').find((x) => x.code === code);
async function login(page, code = 'SX2', pin = '583920') {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.grid9', { timeout: 20000 });
  await page.waitForTimeout(400);
}
async function until(page, fn, arg, timeout = 15000) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn, arg)) return;
    if (Date.now() - t0 > timeout) throw new Error('until: hết giờ chờ');
    await page.waitForTimeout(150);
  }
}
/** Mọi chờ dài của app (thử lại 1,5–8 giây, hết giờ 30–55 giây) rút còn 1/25 để thử mất mạng lâu */
const FAST = () => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms > 900 ? ms / 25 : ms, ...a); };
const openWith = async (fn, { user, fast, ...opt } = {}) => {
  const s = seeded();
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE, ...opt });
  try {
    if (fast) { await app.context.addInitScript(FAST); await app.page.reload(); }
    await login(app.page, ...(user || []));
    await fn({ ...s, app, page: app.page });
  } finally { await app.close(); }
};
/** Hồ sơ + các trang vào hàng chờ như màn Nộp hồ sơ (từng mục, để thử riêng lượt gửi) */
const queueRecord = (page, item, day, pages = 0) => page.evaluate(async ({ item, day, pages, b64 }) => {
  const S = await import('./js/sync.js');
  const id = crypto.randomUUID();
  await S.enqueue('record.submit', { record_id: id, item_id: item, period_from: day, period_to: day, record_date: '', pages: Math.max(1, pages), note: 'thử' }, { entity_type: 'RECORD', entity_id: id });
  for (let i = 0; i < pages; i++) {
    await S.enqueue('doc.upload', { document_id: crypto.randomUUID(), entity_type: 'RECORD', entity_id: id, kind: 'PHOTO', mime_type: 'image/jpeg', file_name: `a${i}.jpg`, content_b64: b64, page_no: i + 1 }, { entity_type: 'DOCUMENT', parent_id: id });
  }
  return id;
}, { item, day, pages, b64: fakeJpegB64() });
const sync = (page) => page.evaluate(async () => { const r = await (await import('./js/app.js')).syncNow({ quiet: true }); return { ok: r.ok, code: r.code }; });
const queued = (page) => page.evaluate(async () => (await (await import('./js/sync.js')).queueItems()).map((o) => [o.action, o.state]));
const count = (page, type) => page.evaluate(async (t) => (await (await import('./js/sync.js')).getRecords(t)).length, type);
const nameOf = (page, id) => page.evaluate(async (x) => ((await (await import('./js/sync.js')).getRecords('ITEM')).find((i) => i.item_id === x) || {}).name_vi, id);
const go = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const setHidden = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const edit = (c, it, v, name) => { const r = c.write('item.edit', { item_id: it.item_id, name_vi: name }, { expected_version: v }); assert.equal(r.ok, true, JSON.stringify(r)); return r.record_version; };
/** Máy chủ đã ghi nhưng mọi phản hồi mất tới khi st.down tắt */
const lossy = (st, acts) => (req) => (!st.down ? null : acts.includes(req.action) ? 'EXEC_THEN_AS_GET' : 'AS_GET');

test('B1 một hồ sơ bị lỗi máy chủ lặp lại: hồ sơ sau vẫn được gửi; ảnh của hồ sơ lỗi chờ hồ sơ', () => openWith(async ({ env, page }) => {
  const it = itemOf(env, 'BM-SX-02-01').item_id;
  const bad = await queueRecord(page, it, '2026-11-01', 1);
  await queueRecord(page, it, '2026-11-02');
  await queueRecord(page, it, '2026-11-03');
  const real = env.g.executeWrite_;
  env.g.executeWrite_ = (ctx, o) => { if ((ctx.req.payload || {}).record_id === bad) throw new Error('hỏng'); return real(ctx, o); };
  await sync(page);
  assert.deepEqual(env.rows('Records').map((r) => r.period_from).sort(), ['2026-11-02', '2026-11-03'], 'hồ sơ sau bị chặn');
  assert.deepEqual(await queued(page), [['record.submit', 'UNKNOWN'], ['doc.upload', 'QUEUED']]);
  env.g.executeWrite_ = real;
  await sync(page);
  assert.deepEqual(await queued(page), []);
  assert.equal(env.rows('Records').length, 3);
  assert.equal(env.rows('Documents').filter((d) => d.entity_id === bad).length, 1);
}));

test('B2 đọc bộ nhớ máy lỗi lúc lấy thay đổi: không ghi đè mất danh mục, lần sau lấy lại đủ', () => openWith(async ({ env, c, page }) => {
  const it = itemOf(env, 'BM-SX-02-01');
  const n = await count(page, 'ITEM');
  assert.ok(n > 5);
  edit(c, it, it.record_version, 'Tên mới');
  await page.evaluate(() => {
    const p = IDBObjectStore.prototype, real = p.get;
    window.__fix = () => { p.get = real; };
    p.get = function (k) { if (k === 'ITEM') throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); return real.call(this, k); };
  });
  const r = await sync(page).catch(() => null);
  await page.evaluate(() => window.__fix());
  assert.equal(await count(page, 'ITEM'), n, 'mất danh mục trên máy');
  assert.equal(r && r.ok, false, 'lỗi bộ nhớ mà báo đã đồng bộ');
  await sync(page);
  assert.equal(await nameOf(page, it.item_id), 'Tên mới');
}));

test('B3 tải lại toàn bộ đứt lúc đang ghi vào máy: dữ liệu cũ còn nguyên', () => openWith(async ({ page }) => {
  const before = [await count(page, 'ITEM'), await count(page, 'CLAUSE'), await count(page, 'GROUP')];
  await page.evaluate(async () => {
    const p = IDBObjectStore.prototype, real = p.put;
    p.put = function (v, k) { if (k === 'ITEM') throw new DOMException('hết chỗ', 'QuotaExceededError'); return real.call(this, v, k); };
    try { await (await import('./js/sync.js')).bootstrap(); } catch (e) { /* bộ nhớ máy lỗi */ }
    p.put = real;
  });
  assert.deepEqual([await count(page, 'ITEM'), await count(page, 'CLAUSE'), await count(page, 'GROUP')], before);
}));

test('B3b tải lại mà máy chủ chưa gửi hết trang: giữ dữ liệu cũ, báo chưa tải đủ', () => openWith(async ({ env, page }) => {
  const n = await count(page, 'ITEM');
  const real = env.g.HANDLERS_['sync.bootstrap'];
  env.g.HANDLERS_['sync.bootstrap'] = (ctx) => { const o = real(ctx); o.records = { ITEM: [] }; o.next_page_token = 'ITEM:2'; return o; };
  const r = await page.evaluate(async () => { const x = await (await import('./js/sync.js')).bootstrap(); return { ok: x.ok, code: x.code }; });
  env.g.HANDLERS_['sync.bootstrap'] = real;
  assert.equal(r.ok, false);
  assert.equal(await count(page, 'ITEM'), n, 'mất danh mục trên máy');
}));

test('B4 mở bằng PIN lúc máy chủ không tới được rồi mạng tốt lại (điện thoại vẫn báo có mạng): hồ sơ chờ tự gửi', () => openWith(async ({ env, app, page }) => {
  await page.evaluate(async () => { (await import('./js/app.js')).app.offline = true; });
  await queueRecord(page, itemOf(env, 'BM-SX-02-01').item_id, '2026-11-02');
  await app.context.clock.setFixedTime(new Date(Date.parse(NOW) + 180000));
  await setHidden(page);
  await until(page, async () => !(await (await import('./js/sync.js')).queueItems()).length, null, 8000);
  assert.equal(env.rows('Records').length, 1);
  assert.equal(await page.evaluate(async () => (await import('./js/app.js')).app.offline), false);
}));

test('B4b gửi lỗi mạng lúc app đang mở: mỗi phút tự gửi lại; đang gõ thì để yên', () => openWith(async ({ env, page, app }) => {
  await queueRecord(page, itemOf(env, 'BM-SX-02-01').item_id, '2026-11-02');
  const tick = () => page.evaluate(async () => (await import('./js/app.js')).retryQueued());
  const from = app.calls.length;
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'go'; document.body.append(i); i.focus(); });
  await tick();
  assert.ok(!app.calls.slice(from).includes('sync.push'));
  await page.evaluate(() => document.getElementById('go').remove());
  await tick();
  assert.deepEqual(await queued(page), []);
  assert.equal(env.rows('Records').length, 1);
}));

test('B5 quyền vừa đổi lúc app đang mở: quay lại app thì màn danh mục vẽ lại ngay theo dữ liệu mới', () => openWith(async ({ env, c, app, page }) => {
  const it = itemOf(env, 'BM-SX-02-01');
  await go(page, '#/item/' + it.item_id);
  await page.waitForFunction((n) => document.querySelector('.view').textContent.includes(n), it.name_vi);
  edit(c, it, it.record_version, 'Tên vừa đổi');
  await app.context.clock.setFixedTime(new Date(Date.parse(NOW) + 180000));
  await page.evaluate(async () => { const S = await import('./js/sync.js'); const b = await S.getMeta('bootstrap'); b.permissions.perm_version = 'cũ'; await S.setMeta('bootstrap', b); window.dispatchEvent(new Event('focus')); });
  await until(page, () => document.querySelector('.view').textContent.includes('Tên vừa đổi'), null, 8000);
}));

const jpgOf = (page) => page.evaluate(() => { const cv = document.createElement('canvas'); cv.width = 80; cv.height = 60; cv.getContext('2d').fillRect(0, 0, 40, 40); return cv.toDataURL('image/jpeg').split(',')[1]; });
async function openRecordForm(page, env, n = 2) {
  await go(page, '#/record/new?item=' + itemOf(env, 'BM-SX-02-01').item_id);
  await page.waitForSelector('form.rec-form');
  await page.fill('#f-from', '2026-11-02'); await page.fill('#f-to', '2026-11-03');
  await page.dispatchEvent('#f-to', 'change');
  const buffer = Buffer.from(await jpgOf(page), 'base64');
  await page.setInputFiles('#rf-pick', Array.from({ length: n }, (_, i) => ({ name: `t${i}.jpg`, mimeType: 'image/jpeg', buffer })));
  await page.waitForFunction((k) => document.querySelectorAll('.rec-page').length === k, n);
}

test('B6 máy hết chỗ lúc đang lưu hồ sơ nhiều trang: không gửi hồ sơ thiếu trang, bấm Lưu lại chỉ thành một hồ sơ', () => openWith(async ({ env, page }) => {
  await openRecordForm(page, env, 3);
  await page.evaluate(() => {
    const p = IDBObjectStore.prototype, real = p.put; let n = 0;
    window.__fix = () => { p.put = real; };
    p.put = function (v, k) { if (v && v.action && ++n === 3) throw new DOMException('hết chỗ', 'QuotaExceededError'); return real.call(this, v, k); };
  });
  await page.click('#rf-save');
  await page.waitForFunction(() => document.querySelector('#toast.show.err') || !document.querySelector('form.rec-form'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__fix());
  assert.deepEqual(await queued(page), [], 'hồ sơ thiếu trang vẫn vào hàng chờ');
  assert.equal(await page.locator('#toast.show.err').count() > 0, true, 'không báo gì');
  await page.click('#rf-save');
  await page.waitForSelector('.rec-detail');
  await until(page, async () => !(await (await import('./js/sync.js')).queueItems()).length);
  assert.equal(env.rows('Records').length, 1);
  assert.equal(env.rows('Documents').length, 3);
}));

test('B7 đồng hồ điện thoại bị chỉnh lùi giữa lúc lưu hồ sơ và ảnh: ảnh vẫn đi sau hồ sơ', () => openWith(async ({ env, app, page }) => {
  const id = await queueRecord(page, itemOf(env, 'BM-SX-02-01').item_id, '2026-11-02');
  await app.context.clock.setFixedTime(new Date(Date.parse(NOW) - 600000));
  await page.evaluate(async ({ id, b64 }) => (await import('./js/sync.js')).enqueue('doc.upload', { document_id: crypto.randomUUID(), entity_type: 'RECORD', entity_id: id, kind: 'PHOTO', mime_type: 'image/jpeg', file_name: 'a.jpg', content_b64: b64, page_no: 1 }, { entity_type: 'DOCUMENT', parent_id: id }), { id, b64: fakeJpegB64() });
  await sync(page);
  assert.deepEqual(await queued(page), []);
  assert.equal(env.rows('Documents').length, 1);
}));

test('B7b đồng bộ lúc vừa qua nửa đêm, máy chủ còn 23:59: điện thoại không bị giữ ở "hôm qua"', () => openWith(async ({ app, env, page }) => {
  env.clock.offset += Date.parse('2026-11-11T23:59:00+07:00') - env.g.now_().getTime();
  await app.context.clock.setFixedTime(new Date('2026-11-12T00:01:00+07:00'));
  const off = await page.evaluate(async () => {
    const r = await (await import('./js/sync.js')).pullChanges();
    return [r.ok, (await import('./js/core.js')).session.settings.__today_offset_days];
  });
  assert.deepEqual(off, [true, 0]);
}));

const twice = async (page, st, btn, hash) => {
  st.down = true;
  await page.click(btn);
  await page.waitForFunction((b) => document.querySelector(b).disabled, btn);
  await page.waitForFunction((b) => !document.querySelector(b).disabled, btn, { timeout: 30000 });
  st.down = false;
  await page.click(btn);
  await page.waitForFunction((x) => new RegExp(x).test(location.hash), hash, { timeout: 30000 });
  return page.evaluate(() => location.hash.split('/').pop());
};

test('B8 thêm biểu, mất hết phản hồi rồi bấm Lưu lại: chỉ một biểu, mở đúng biểu đó', async () => {
  const st = { down: false };
  await openWith(async ({ env, page }) => {
    await go(page, '#/item/new');
    await page.waitForSelector('#f-code');
    await page.fill('#f-code', 'BM-SX-09-77');
    await page.selectOption('#f-dept_code', 'SX');
    await page.fill('#f-name_vi', 'Biểu thử mất sóng');
    const id = await twice(page, st, '#it-save', '^#/item/[0-9a-f-]{36}$');
    const mine = env.rows('Items').filter((x) => x.code === 'BM-SX-09-77');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].item_id, id);
  }, { fast: true, user: [OWNER_CODE, OWNER_PIN], fault: lossy(st, ['item.edit']) });
});

test('B8b lập phiếu khắc phục, mất phản hồi rồi bấm Lưu lại: đúng một phiếu', async () => {
  const st = { down: false };
  await openWith(async ({ env, page }) => {
    await go(page, '#/capa/new');
    await page.waitForSelector('#capa-save');
    await page.evaluate(() => {
      const set = (id, v) => { const e = document.querySelector('#f-' + id); if (e && !e.value) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } };
      set('title_vi', 'Rò dầu'); set('problem_vi', 'Rò dầu ở máy in số 2'); set('dept_code', 'SX');
    });
    const id = await twice(page, st, '#capa-save', '^#/capa/[0-9a-f-]{36}$');
    assert.deepEqual(env.rows('Capas').map((x) => x.capa_id), [id]);
  }, { fast: true, user: [OWNER_CODE, OWNER_PIN], fault: lossy(st, ['capa.save']) });
});

test('B8c tải PDF của phiên bản mà mất phản hồi, chọn lại đúng tệp đó: không thành hai tệp; tệp khác thì là tệp mới', async () => {
  const st = { down: false };
  await openWith(async ({ env, c, page }) => {
    const vid = uuid();
    const r = c.write('version.save', { version_id: vid, item_id: itemOf(env, 'BM-ISO-03-01').item_id, change_summary_vi: 'Lần đầu' });
    assert.equal(r.ok, true, JSON.stringify(r));
    const up = (t) => page.evaluate(async ({ vid, t }) => {
      const { uploadVersionFile } = await import('./js/files.js');
      const x = await uploadVersionFile(vid, 'PDF', new File(['%PDF-1.4\n' + t.repeat(80000) + '\n%%EOF'], 'a.pdf', { type: 'application/pdf' }));
      return [x.ok, x.code];
    }, { vid, t });
    st.down = true;
    assert.equal((await up('a'))[0], false);
    st.down = false;
    assert.equal((await up('a'))[0], true);
    assert.equal(env.rows('Documents').length, 1);
    const cur = () => { const v = env.rows('Versions').find((x) => x.version_id === vid); return v.pdf_doc_id; };
    const first = cur();
    st.down = true;
    assert.equal((await up('b'))[0], false);
    st.down = false;
    assert.equal((await up('c'))[0], true);
    assert.notEqual(cur(), first);
    assert.equal(env.rows('Documents').length, 3);
  }, { fast: true, user: [OWNER_CODE, OWNER_PIN], fault: lossy(st, ['doc.upload']) });
});

test('B9 đổi người dùng giữa lúc hàng chờ đang gửi: hồ sơ của người trước không gửi dưới tên người sau', () => openWith(async ({ env, page, app }) => {
  const b = userClient(env, 'SX3', 2, '583921', { depts: 'SX' });
  for (const d of ['2026-11-01', '2026-11-02', '2026-11-03']) await queueRecord(page, itemOf(env, 'BM-SX-02-01').item_id, d);
  await page.evaluate(async ({ token, user }) => {
    const { session } = await import('./js/core.js');
    const S = await import('./js/sync.js');
    let n = 0;
    await S.flushQueue(() => { if (++n === 1) setTimeout(() => { session.token = token; session.user = user; }, 0); });
  }, { token: b.token, user: { user_id: env.rows('Users').find((u) => u.employee_code === 'SX3').user_id, employee_code: 'SX3', role_level: 2 } });
  assert.equal(app.calls.filter((a) => a === 'sync.push').length, 1, 'gửi tiếp hàng chờ của người trước bằng phiên người sau');
  assert.equal((await queued(page)).filter((o) => o[1] === 'QUEUED').length, 2);
}));

test('B10 hai lượt lấy thay đổi chồng nhau (vừa lưu vừa tự đồng bộ): bản cũ không đè bản mới', () => openWith(async ({ env, c, page }) => {
  const it = itemOf(env, 'BM-SX-02-01');
  const v2 = edit(c, it, it.record_version, 'Tên 2');
  const p = page.evaluate(async () => { const S = await import('./js/sync.js'); const real = window.fetch; let n = 0;
    window.fetch = async (...a) => { const r = await real(...a); const t = await r.text(); if (/sync\.changes/.test(a[1].body) && ++n === 1) { window.__first = 1; await new Promise((res) => { window.__go = res; }); } return new Response(t, { status: 200 }); };
    const one = S.pullChanges(); while (!window.__first) await new Promise((r) => setTimeout(r, 20));
    window.__ready = 1; while (!window.__edited) await new Promise((r) => setTimeout(r, 20));
    const two = S.pullChanges(); await new Promise((r) => setTimeout(r, 700)); window.__go(); await Promise.all([one, two]); window.fetch = real; });
  await page.waitForFunction(() => window.__ready);
  edit(c, it, v2, 'Tên 3');
  await page.evaluate(() => { window.__edited = 1; });
  await p;
  const cur = await nameOf(page, it.item_id);
  await sync(page);
  assert.deepEqual([cur, await nameOf(page, it.item_id)], ['Tên 3', 'Tên 3']);
}));

test('B11 xóa nháp hồ sơ chưa gửi: các trang ảnh đi theo, không còn mục lỗi treo lại', () => openWith(async ({ env, app, page }) => {
  app.serverDown(true);
  await queueRecord(page, itemOf(env, 'BM-SX-02-01').item_id, '2026-11-02', 2);
  await go(page, '#/account/drafts');
  await page.waitForSelector('[data-del]');
  await page.locator('[data-del]').first().click();
  await page.locator('.modal .btn.danger').click();
  await page.waitForTimeout(200);
  await page.locator('.modal .btn.danger').click();
  await page.waitForTimeout(400);
  app.serverDown(false);
  await sync(page);
  assert.deepEqual(await queued(page), []);
  assert.equal(env.rows('Documents').length, 0);
}));

test('B12 đang chờ máy chủ lưu biểu thì sang màn khác gõ tiếp: không bị kéo về, chữ đang gõ còn nguyên', () => openWith(async ({ env, page }) => {
  const it = itemOf(env, 'BM-SX-02-01');
  await go(page, `#/item/${it.item_id}/edit`);
  await page.waitForSelector('#f-name_vi');
  await page.fill('#f-name_vi', 'Tên đang lưu');
  await page.click('#it-save');
  await go(page, '#/capa/new');
  await page.waitForSelector('#capa-save');
  await page.locator('#capa-save').evaluate((b) => { const t = b.closest('form').querySelector('textarea, input[type=text]'); t.id = 'go-thu'; t.value = 'đang gõ dở'; t.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(3200);
  assert.equal(env.rows('Items').find((x) => x.item_id === it.item_id).name_vi, 'Tên đang lưu');
  assert.equal(await page.evaluate(() => location.hash), '#/capa/new');
  assert.equal(await page.evaluate(() => (document.querySelector('#go-thu') || {}).value), 'đang gõ dở');
}, { user: [OWNER_CODE, OWNER_PIN], delays: { 'item.edit': 1800 } }));

test('B12b đang duyệt/hủy phiếu (vẽ lại màn sau khi ghi) thì sang màn khác: màn đang gõ không bị vẽ lại', () => openWith(async ({ env, c, page }) => {
  const id = uuid();
  const r = c.write('docreq.save', { request_id: id, req_type: 'REVISE', item_id: itemOf(env, 'BM-SX-02-01').item_id, content_vi: 'Sửa cột', reason_vi: 'Thử' });
  if (!r.ok) assert.fail(JSON.stringify(r));
  await sync(page);
  await go(page, '#/request/' + id);
  await page.waitForFunction(() => document.querySelectorAll('.view button').length > 0);
  const done = page.evaluate(async (id) => {
    const view = document.querySelector('.view').firstElementChild;
    const { writeOnline } = await import('./js/form.js'); const { afterCommit } = await import('./js/app.js'); const { refresh } = await import('./js/router.js');
    await writeOnline('docreq.cancel', { request_id: id, reason: 'thử' }, { expected_version: 1 }); await afterCommit(); refresh(view);
  }, id);
  await go(page, '#/capa/new');
  await page.waitForSelector('#capa-save');
  await page.locator('#capa-save').evaluate((b) => { const t = b.closest('form').querySelector('textarea, input[type=text]'); t.id = 'go-thu'; t.value = 'đang gõ dở'; });
  await done;
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => (document.querySelector('#go-thu') || {}).value), 'đang gõ dở');
}, { user: [OWNER_CODE, OWNER_PIN], delays: { 'docreq.cancel': 1500 } }));

test('B13 mất mạng giữa lúc gửi rồi mở lại app: hồ sơ đang gửi dở được hỏi trạng thái, không gửi hai lần', async () => {
  const st = { down: false };
  await openWith(async ({ env, page }) => {
    await queueRecord(page, itemOf(env, 'BM-SX-02-01').item_id, '2026-11-02', 1);
    st.down = true;
    await sync(page);
    st.down = false;
    await page.evaluate(async () => { const { idb } = await import('./js/core.js'); for (const { key, value } of await idb.all('iso_data', 'queue')) if (value.state === 'UNKNOWN') await idb.put('iso_data', 'queue', key, { ...value, state: 'SENDING' }); });
    await page.reload();
    await until(page, async () => !(await (await import('./js/sync.js')).queueItems()).length);
    assert.equal(env.rows('Records').length, 1);
    assert.equal(env.rows('Documents').length, 1);
  }, { fast: true, fault: lossy(st, ['sync.push']) });
});

/* ---- Bản mới của app (Service Worker thật) ---- */
const OLD = '1.0.0-d0.9'; // không được là đoạn đầu của bản đang có (d4.1 nằm trong d4.10)
const withRelease = (fn) => async () => {
  const s = seeded();
  const cur = s.env.g.SERVER_VERSION;
  let ver = OLD;
  const transform = (p, src) => (ver === cur || !/^(config|sw)\.js$/.test(p) ? src : src.split(cur).join(ver).replace(/const BUILD_HASH = '[^']*'/, "const BUILD_HASH = 'cu0000000000'"));
  const app = await openApp({ env: s.env, now: NOW, ...IPHONE, sw: true, transform });
  const { page } = app;
  const running = () => page.evaluate(async () => (await import(new URL('js/core.js', location.href).href)).BUILD_VERSION);
  const shells = () => page.evaluate(async () => (await caches.keys()).filter((k) => k.includes('-shell-')).join(' '));
  const poll = async (f, what, ms = 25000) => { const t0 = Date.now(); for (;;) { if (await f().catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error('hết giờ chờ: ' + what); await page.waitForTimeout(250); } };
  const update = async () => { ver = cur; await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); }); };
  try {
    await login(page);
    await poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), 'Service Worker nhận trang');
    assert.equal(await running(), OLD);
    await fn({ ...s, app, page, cur, running, shells, poll, update, release: () => { ver = cur; } });
  } finally { await app.close(); }
};

test('B14 app mở lần đầu trên máy rồi để mở: có bản mới thì tự tải lại, không chạy lẫn mã cũ với màn của bản mới', withRelease(async ({ cur, running, shells, poll, update }) => {
  await update();
  await poll(async () => (await shells()).includes(cur) && !(await shells()).includes(OLD), 'vỏ bản mới đã cài');
  await poll(async () => (await running()) === cur, 'trang chạy bản mới');
}));

test('B15 bản mới tới đúng lúc đang gõ dở: chữ đang gõ còn nguyên; rời màn thì lên bản mới', withRelease(async ({ page, cur, running, shells, poll, update }) => {
  // Mở lại app một lần: trang đã có Service Worker từ đầu (như mọi ngày)
  await page.reload();
  await page.waitForSelector('.grid9', { timeout: 20000 });
  await go(page, '#/request/new');
  await page.waitForSelector('#dr-send');
  await page.locator('.view textarea').first().click();
  await page.keyboard.type('Thêm cột ca sản xuất');
  await update();
  await poll(async () => (await shells()).includes(cur), 'vỏ bản mới đã cài');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.view textarea').first().inputValue(), 'Thêm cột ca sản xuất');
  assert.equal(await running(), OLD);
  await go(page, '#/');
  await poll(async () => (await running()) === cur, 'trang chạy bản mới');
}));

test('B16 Quản trị nâng Phiên bản app tối thiểu: app đang mở tự hỏi bản mới và lên bản mới', withRelease(async ({ c, page, cur, running, poll, release }) => {
  release();
  c.call('auth.reauth', { pin: OWNER_PIN });
  const tok = c.call('auth.reauth', { pin: OWNER_PIN }).data.reauth_token;
  const r = c.write('settings.edit', { changes: { min_client_version: cur }, reason: 'thử' }, { reauth_token: tok });
  assert.equal(r.ok, true, JSON.stringify(r));
  await sync(page);
  await poll(async () => (await running()) === cur, 'trang chạy bản mới');
  // Bản mới gửi, nhận bình thường (đúng mức tối thiểu thì không bị chặn)
  await poll(() => page.evaluate(async () => (await (await import('./js/core.js')).api('system.getPublicState', {})).ok && (await (await import('./js/core.js')).api('sync.changes', { cursor: 0, limit: 1 })).ok), 'bản mới gọi được máy chủ');
}));
