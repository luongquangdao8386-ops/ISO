// d4.10 (Rà soát – phiên 2) phần app: B1 sửa biểu không làm mất trường không đụng tới · B2, B3 nhập Excel khi mất phản hồi, lượt ghi sau lỗi ·
// B4 chữ đang sửa ở phiên bản không mất khi tải tệp, Gửi duyệt gửi cả chữ vừa sửa · B5 bỏ lọc danh mục
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, addUser, OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';
import { xlsx } from '../xlsx-node.mjs';
import { buildCatalogWorkbook } from '../../js/catalog-xlsx.js';

const NOW = '2026-11-12T08:10:00+07:00';
const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const X = xlsx();

function seeded() {
  const env = freshServer({ now: NOW });
  const c = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  return { env, c };
}
const itemOf = (env, code) => { env.g.dbReset_(); return env.rows('Items').find((x) => x.code === code); };
/** Ghi thẳng vào bảng Items (dữ liệu có sẵn từ Excel / trước đó) */
const patch = (env, code, f) => { const it = env.g.findOne_('Items', 'item_id', itemOf(env, code).item_id); const row = Object.assign(env.g.clone_(it), f); delete row.__row; env.g.systemWrite_([{ sheet: 'Items', mode: 'update', row }]); env.g.dbReset_(); };
async function login(page, code = OWNER_CODE, pin = OWNER_PIN) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', code);
  await page.fill('#pin', pin);
  await page.click('#login-btn');
  await page.waitForSelector('.home', { timeout: 20000 });
  await page.waitForTimeout(400);
}
const FAST = () => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms > 900 ? ms / 25 : ms, ...a); };
const openWith = async (fn, { prep, fast, ...opt } = {}) => {
  const s = seeded();
  if (prep) prep(s);
  const app = await openApp({ env: s.env, now: NOW, viewport: { width: 1440, height: 900 }, mobile: false, ...opt });
  try {
    if (fast) { await app.context.addInitScript(FAST); await app.page.reload(); }
    await login(app.page);
    await fn({ ...s, app, page: app.page });
  } finally { await app.close(); }
};
/** Đi như bấm link trong app (qua navigate, không phải gõ địa chỉ) */
const go = (page, h) => page.evaluate((x) => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, h);
async function pinIfAsked(page) {
  try { await page.waitForSelector('.modal .pin-input', { timeout: 2500 }); } catch (e) { return; }
  await page.fill('.modal .pin-input', OWNER_PIN);
  await page.click('.modal .btn.primary');
}
const bookOf = (n, f = (i) => ({})) => {
  const items = Array.from({ length: n }, (_, i) => ({ code: `BM-CĐ-58-${String(i + 1).padStart(3, '0')}`, name_vi: 'Biểu ' + i, name_zh: '表' + i, dept_code: 'CĐ', group_key: 'CĐ-58', status: 'NONE', sort_order: i + 1, ...f(i) }));
  const { wb } = buildCatalogWorkbook(X, { items, groups: [{ group_key: 'CĐ-58', dept_code: 'CĐ', name_vi: 'Nhóm thử', name_zh: '试验组' }], depts: [{ dept_code: 'CĐ', name_vi: 'Cơ điện', name_zh: '机电', active: true }], clauses: [], grace: 3 });
  return { name: 'thu.xlsx', mimeType: XL, buffer: Buffer.from(X.write(wb, { type: 'array', bookType: 'xlsx', compression: true })) };
};

test('B1 sửa mỗi Ghi chú của biểu: người phụ trách đã khóa, nhóm của bộ phận khác, ô hai dòng Việt/Trung vẫn còn nguyên', () => openWith(async ({ env, page }) => {
  const before = itemOf(env, 'BM-SX-02-01');
  await go(page, '#/item/' + before.item_id + '/edit');
  await page.waitForSelector('#f-note');
  await page.fill('#f-note', 'chỉ sửa ghi chú');
  await page.click('#it-save');
  await page.waitForFunction((id) => location.hash === '#/item/' + id, before.item_id, { timeout: 15000 });
  const now = itemOf(env, 'BM-SX-02-01');
  assert.equal(now.note, 'chỉ sửa ghi chú');
  for (const k of ['owner_user_id', 'group_key', 'dept_code', 'where_note', 'cls', 'freq_vi', 'freq_zh', 'name_zh', 'purpose_vi', 'period_days', 'priority', 'where', 'kind', 'level']) assert.equal(now[k], before[k], k);
}, {
  prep: ({ env }) => {
    addUser(env, 'CU9', 2, '583920', { depts: 'SX' });
    const u = env.g.findOne_('Users', 'employee_code', 'CU9');
    const row = Object.assign(env.g.clone_(u), { active: false }); delete row.__row;
    env.g.systemWrite_([{ sheet: 'Users', mode: 'update', row }]);
    patch(env, 'BM-SX-02-01', { owner_user_id: u.user_id, group_key: env.rows('Groups').find((g) => g.dept_code !== 'SX').group_key, where_note: 'In từ M&E\n由机电App打印', cls: 'A – ISO yêu cầu\nA – ISO要求', freq_vi: 'Hằng ngày\n(mỗi ca)', freq_zh: '每日\n（每班）' });
  }
}));

test('B2 nhập Excel mất phản hồi lúc kiểm tra rồi chọn lại tệp: xem trước tiếp được, ghi được', async () => {
  const st = { down: false };
  await openWith(async ({ env, page }) => {
    await go(page, '#/excel');
    await page.waitForSelector('#xl-file', { state: 'attached' });
    st.down = true;
    await page.setInputFiles('#xl-file', bookOf(3));
    await page.waitForSelector('#xl-preview .banner.err', { timeout: 30000 });
    st.down = false;
    await page.setInputFiles('#xl-file', bookOf(3));
    await page.waitForSelector('#imp-commit', { timeout: 20000 });
    await page.click('#imp-commit');
    await page.click('.modal .btn.primary');
    await pinIfAsked(page);
    await page.waitForSelector('#imp-out .banner.ok', { timeout: 20000 });
    env.g.dbReset_();
    assert.equal(env.rows('Items').filter((x) => /^BM-CĐ-58-/.test(x.code)).length, 3);
    assert.equal(env.rows('ImportBatches').length, 1);
  }, { fast: true, fault: (req) => (!st.down ? null : req.action === 'import.preview' ? 'EXEC_THEN_AS_GET' : 'AS_GET') });
});

test('B3 ghi lô nhiều lượt, lượt sau lỗi: báo đã ghi bao nhiêu, còn nút để ghi nốt, danh mục trên máy có ngay phần đã ghi; ghi xong thì hết nút Bỏ lô', async () => {
  let n = 0, broken = true;
  await openWith(async ({ env, page }) => {
    await go(page, '#/excel');
    await page.waitForSelector('#xl-file', { state: 'attached' });
    await page.setInputFiles('#xl-file', bookOf(130));
    await page.waitForSelector('#imp-commit', { timeout: 20000 });
    await page.click('#imp-commit');
    await page.click('.modal .btn.primary');
    await pinIfAsked(page);
    await page.waitForFunction(() => !document.querySelector('#imp-commit.busy') && !document.querySelector('#imp-out .spinner'), null, { timeout: 40000 });
    await page.waitForTimeout(800);
    const local = () => page.evaluate(async () => (await (await import('./js/sync.js')).getRecords('ITEM')).filter((x) => /-58-/.test(x.code)).length);
    env.g.dbReset_();
    assert.equal(env.rows('Items').filter((x) => /^BM-CĐ-58-/.test(x.code)).length, 100);
    assert.equal(await local(), 100, 'phần đã ghi chưa về máy');
    assert.match(await page.textContent('#imp-out'), /100/);
    assert.equal(await page.locator('#imp-commit').count(), 1, 'mất nút ghi khi còn 30 dòng');
    broken = false;
    await page.click('#imp-commit');
    await page.click('.modal .btn.primary');
    await pinIfAsked(page);
    await page.waitForSelector('#imp-out .banner.ok', { timeout: 20000 });
    env.g.dbReset_();
    assert.equal(env.rows('Items').filter((x) => /^BM-CĐ-58-/.test(x.code)).length, 130);
    assert.equal(await page.locator('#imp-commit').count(), 0);
    await page.click('#imp-cancel');
    await page.waitForFunction(() => !document.querySelector('#xl-preview').innerHTML, null, { timeout: 5000 });
    assert.equal(env.rows('ImportBatches')[0].status, 'COMPLETED');
    assert.equal(await page.locator('#xl-batches .t-amber').count(), 0, 'danh sách lô còn báo chờ ghi');
  }, { fast: true, fault: (req) => { if (req.action !== 'import.commit') return null; n++; return broken && n > 2 ? 'AS_GET' : null; } });
});

test('B3b mất phản hồi giữa các lượt ghi lô: đếm đủ số dòng, không ghi hai lần', async () => {
  let n = 0;
  await openWith(async ({ env, page }) => {
    await go(page, '#/excel');
    await page.waitForSelector('#xl-file', { state: 'attached' });
    await page.setInputFiles('#xl-file', bookOf(230));
    await page.waitForSelector('#imp-commit', { timeout: 20000 });
    await page.click('#imp-commit');
    await page.click('.modal .btn.primary');
    await pinIfAsked(page);
    await page.waitForSelector('#imp-out .banner.ok', { timeout: 40000 });
    assert.match(await page.textContent('#imp-out .banner.ok'), /230/);
    env.g.dbReset_();
    assert.equal(env.rows('Items').filter((x) => /^BM-CĐ-58-/.test(x.code)).length, 230);
  }, { fast: true, fault: (req) => (req.action === 'import.commit' && ++n === 3 ? 'EXEC_THEN_AS_GET' : null) });
});

test('B4 đang sửa Tóm tắt thay đổi thì tải PDF: chữ vừa gõ còn nguyên; bấm Gửi duyệt gửi cả chữ vừa sửa', () => openWith(async ({ env, page, vid }) => {
  const v0 = env.rows('Versions')[0];
  await go(page, '#/version/' + v0.version_id);
  await page.waitForSelector('form.ver-edit');
  await page.fill('#f-change_summary_vi', 'Tóm tắt đã viết lại');
  await page.setInputFiles('input[data-up=PDF]', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3000, 32), Buffer.from('\n%%EOF')]) });
  await page.waitForFunction(() => { const b = document.querySelector('#v-submit'); return b && !b.disabled; }, null, { timeout: 15000 });
  assert.equal(await page.inputValue('#f-change_summary_vi'), 'Tóm tắt đã viết lại');
  await page.click('#v-submit');
  await page.waitForFunction(() => !document.querySelector('form.ver-edit') && !document.querySelector('#v-submit'), null, { timeout: 15000 });
  env.g.dbReset_();
  const v = env.rows('Versions')[0];
  assert.deepEqual([v.state, v.change_summary_vi], ['IN_REVIEW', 'Tóm tắt đã viết lại']);
}, { prep: ({ env, c }) => { const r = c.write('version.save', { version_id: uuid(), item_id: itemOf(env, 'BM-ISO-03-01').item_id, change_summary_vi: 'Tóm tắt cũ', change_summary_zh: '旧摘要' }); assert.equal(r.ok, true, JSON.stringify(r)); } }));

test('B5 danh mục mở từ Phủ điều khoản ISO 14001: "Bỏ lọc" bỏ cả lọc điều khoản', () => openWith(async ({ page }) => {
  await go(page, '#/catalog?std=ISO14001&cl=6.1.2');
  await page.waitForSelector('#cf-clause');
  await page.evaluate(() => { const d = document.querySelector('details.filters'); if (d) d.open = true; });
  await page.selectOption('#cf-kind', 'FORM');
  await page.waitForSelector('#cf-clear');
  await page.click('#cf-clear');
  assert.equal(await page.locator('#cf-clause').count(), 0);
}));

test('B6 tải hai tệp mẫu mà mất phản hồi cả hai, bấm tải lại: mỗi bộ vẫn chỉ một tệp, không thành "đã thay"', async () => {
  const st = { down: true };
  const wb = (code) => { const w = X.utils.book_new(); X.utils.book_append_sheet(w, X.utils.aoa_to_sheet([[code]]), code); return Buffer.from(X.write(w, { type: 'array', bookType: 'xlsx' })); };
  await openWith(async ({ env, page }) => {
    await go(page, '#/templates/upload');
    await page.waitForSelector('#tpl-files', { state: 'attached' });
    await page.setInputFiles('#tpl-files', [{ name: 'a.xlsx', mimeType: XL, buffer: wb('BM-SX-01-01') }, { name: 'b.xlsx', mimeType: XL, buffer: wb('BM-SX-02-01') }]);
    await page.waitForSelector('#tpl-go:not([disabled])');
    await page.click('#tpl-go');
    await page.waitForFunction(() => document.querySelectorAll('.tpl-up .t-red-text').length === 2, null, { timeout: 60000 });
    env.g.dbReset_();
    assert.equal(env.rows('TplFiles').length, 2);
    st.down = false;
    await page.click('#tpl-go');
    await page.waitForFunction(() => document.querySelectorAll('.tpl-up .t-green-text').length === 2, null, { timeout: 30000 });
    env.g.dbReset_();
    assert.deepEqual(env.rows('TplFiles').map((t) => t.state), ['ACTIVE', 'ACTIVE']);
  }, { fast: true, fault: (req) => (!st.down ? null : req.action === 'tpl.upload' ? 'EXEC_THEN_AS_GET' : req.action === 'sync.getOperationStatus' ? 'AS_GET' : null) });
});

test('B7 người phụ trách phiếu khắc phục / phiếu không phù hợp, trưởng bộ phận đã khóa tài khoản: sửa ô khác không đổi sang người khác', () => {
  let uid = '', kp = '', nc = '';
  return openWith(async ({ env, page }) => {
    for (const [h, id, sheet, key, btn] of [['#/capa/' + kp + '/edit', kp, 'Capas', 'capa_id', '#capa-save'], ['#/ncr/' + nc + '/edit', nc, 'Ncrs', 'ncr_id', '#ncr-save']]) {
      await go(page, h);
      await page.waitForSelector('#f-ref_text');
      await page.fill('#f-ref_text', 'sửa mỗi ô này');
      await page.click(btn);
      await page.waitForFunction((x) => !location.hash.includes('/edit') && location.hash.includes(x), id, { timeout: 15000 });
      env.g.dbReset_();
      const row = env.rows(sheet).find((x) => x[key] === id);
      assert.deepEqual([row.ref_text, row.owner_user_id], ['sửa mỗi ô này', uid], sheet);
    }
  }, {
    prep: ({ env, c }) => {
      addUser(env, 'CU9', 3, '583920', { depts: 'SX' });
      env.g.dbReset_();
      const u = env.g.findOne_('Users', 'employee_code', 'CU9');
      uid = u.user_id; kp = uuid(); nc = uuid();
      let r = c.write('capa.save', { capa_id: kp, source: 'PROCESS', dept_code: 'SX', found_date: '2026-11-10', due_date: '2026-12-10', title_vi: 'Rò dầu', problem_vi: 'Rò dầu máy in', owner_user_id: uid });
      assert.equal(r.ok, true, JSON.stringify(r));
      r = c.write('ncr.save', { ncr_id: nc, stage: 'PROCESS', dept_code: 'SX', found_date: '2026-11-10', product_text: 'Túi in', problem_vi: 'Lệch màu', owner_user_id: uid });
      assert.equal(r.ok, true, JSON.stringify(r));
      const row = Object.assign(env.g.clone_(u), { active: false }); delete row.__row;
      env.g.systemWrite_([{ sheet: 'Users', mode: 'update', row }]);
      env.g.cache_().remove('users:dir');
      env.g.dbReset_();
    }
  });
});
