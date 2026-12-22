// d4.13 (Rà soát – phiên 5) phần app: D1 người trong đoàn đánh giá đã khóa không bị rơi khỏi đoàn khi sửa đợt · D2, D3 quyết định xem xét lãnh đạo:
// giữ người phụ trách đã khóa, thiếu nội dung không mất phần đã gõ · D4–D6 báo cáo: đổi bộ lọc lúc đang tải, số liệu đổi sau khi đã lấy số, tải
// thẳng PDF · D7 Excel: đoạn chữ dài ở ô gộp không bị cắt còn một dòng
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './harness.mjs';
import { freshServer, ownerClient, makeClient, addUser, OWNER_CODE, OWNER_PIN, uuid } from '../helpers.mjs';

const NOW = '2026-11-30T08:10:00+07:00';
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
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400)); return r; };
const uidOf = (env, code) => rows(env, 'Users').find((u) => u.employee_code === code).user_id;
function patch(env, sheet, key, id, over) {
  const r = rows(env, sheet).find((x) => x[key] === id);
  env.g.systemWrite_([{ sheet, mode: 'update', partial: true, row: { [key]: id, ...over, record_version: (Number(r.record_version) || 1) + 1 } }]);
  env.g.cache_().remove('users:dir');
  env.g.dbReset_();
}
async function login(page) {
  await page.waitForSelector('#emp', { timeout: 15000 });
  await page.fill('#emp', OWNER_CODE);
  await page.fill('#pin', OWNER_PIN);
  await page.click('#login-btn');
  await page.waitForSelector('.home', { timeout: 20000 });
  await page.waitForTimeout(400);
}
const go = (page, h) => page.evaluate((x) => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, h);
const openWith = async (fn, { prep, ...opt } = {}) => {
  const s = seeded();
  if (prep) Object.assign(s, prep(s));
  const app = await openApp({ env: s.env, now: NOW, ...WEB, ...opt });
  try {
    await app.context.addInitScript(FAST);
    await app.page.reload();
    await login(app.page);
    await fn({ ...s, app, page: app.page });
  } finally { await app.close(); }
};
const confirm = (page) => page.locator('.modal').last().locator('.modal-actions .btn.primary').click();

function auditOf({ env, o }) {
  addUser(env, 'DGV', 2, '583931', { depts: 'CL', auditor: true });
  const pid = uuid(), id = uuid(), uid = uidOf(env, 'DGV');
  ok(o.write('iaudit.program.save', { program_id: pid, year: 2026, stds: ['ISO9001'] }));
  ok(o.write('iaudit.save', { audit_id: id, program_id: pid, dept_code: 'SX', plan_month: '2026-12', title_vi: 'Sản xuất', clauses: ['ISO9001|8.5.1'],
    audit_date: '2026-12-10', team: [{ u: uid, r: 'L', d: 'CL' }] }));
  patch(env, 'Users', 'user_id', uid, { active: false });
  return { id, uid };
}
test('D1 sửa đợt đánh giá có người trong đoàn đã bị khóa: tên vẫn hiện, lưu xong đoàn còn nguyên', () => openWith(async ({ env, page, id, uid }) => {
  await go(page, `#/audit/${id}/edit`);
  await page.waitForSelector('.aud-member');
  assert.equal(await page.inputValue('.aud-member [data-k="u"]'), uid);
  await page.fill('[name="place_text"]', 'Xưởng in 2');
  await page.click('#af-save');
  await page.waitForFunction((x) => location.hash === '#/audit/' + x, id, { timeout: 15000 });
  const a = rows(env, 'Audits')[0];
  assert.equal(a.place_text, 'Xưởng in 2');
  assert.deepEqual(a.team_json.map((t) => [t.u, t.r]), [[uid, 'L']]);
}, { prep: auditOf }));

function reviewOf({ env, o }) {
  addUser(env, 'PT', 2, '583941', { depts: 'SX' });
  const id = uuid(), uid = uidOf(env, 'PT');
  ok(o.write('mreview.save', { review_id: id, period_from: '2026-01-01', period_to: '2026-11-30', decisions: [{ id: uuid(), kind: 'IMPROVE', text_vi: 'Đào tạo lại', owner_user_id: uid, due: '2026-12-31' }] }));
  patch(env, 'Users', 'user_id', uid, { active: false });
  return { id, uid };
}
test('D2 sửa quyết định có người phụ trách đã bị khóa: người phụ trách còn nguyên', () => openWith(async ({ env, page, id, uid }) => {
  await go(page, '#/mreview/' + id);
  await page.click('[data-dec-ed]');
  assert.equal(await page.inputValue('#md-owner'), uid);
  await page.fill('#md-vi', 'Đào tạo lại tổ in');
  await confirm(page);
  await page.waitForFunction(() => /Đào tạo lại tổ in/.test(document.querySelector('.view-page, #view, main').innerText));
  const d = rows(env, 'MgmtReviews')[0].decisions_json[0];
  assert.deepEqual([d.text_vi, d.owner_user_id], ['Đào tạo lại tổ in', uid]);
}, { prep: reviewOf }));

test('D3 thêm quyết định quên ghi nội dung: báo thiếu, mở lại hộp thoại thì hạn và người phụ trách đã gõ còn nguyên', () => openWith(async ({ env, page, id }) => {
  await go(page, '#/mreview/' + id);
  await page.click('#mr-dec-add');
  await page.fill('#md-name', 'Tổ trưởng tổ in');
  await page.fill('#md-due', '2026-12-20');
  await confirm(page);
  await page.waitForSelector('.modal', { state: 'detached' });
  await page.click('#mr-dec-add');
  assert.deepEqual([await page.inputValue('#md-name'), await page.inputValue('#md-due')], ['Tổ trưởng tổ in', '2026-12-20']);
  await page.fill('#md-vi', 'Kiểm lại trục mực');
  await confirm(page);
  await page.waitForFunction(() => document.querySelectorAll('[data-dec-ed]').length === 2);
  assert.equal(rows(env, 'MgmtReviews')[0].decisions_json[1].owner_name, 'Tổ trưởng tổ in');
  await page.click('#mr-dec-add');
  assert.equal(await page.inputValue('#md-name'), '');
}, { prep: reviewOf }));

/* ---------------- Báo cáo ---------------- */
const paper = (page) => page.textContent('#rp-prev');

test('D4 đổi bộ lọc khi báo cáo đang tải: không hiện báo cáo cũ dưới bộ lọc mới, tải Excel ra đúng bộ lọc đang chọn', () => openWith(async ({ env, page }) => {
  await go(page, '#/reports');
  await page.waitForSelector('#rf-scope');
  await page.selectOption('#rf-scope', 'ISSUED');
  await page.click('#rp-run');
  await page.waitForTimeout(150);
  await page.selectOption('#rf-scope', 'ALL');
  await page.waitForTimeout(2500);
  assert.equal(await page.inputValue('#rf-scope'), 'ALL');
  assert.equal(await page.locator('#rp-prev .paper').count(), 0, 'báo cáo của bộ lọc cũ không được hiện');
  await page.click('#rp-run');
  await page.waitForSelector('#rp-prev .paper');
  assert.match(await paper(page), /Tất cả tình trạng/);
}, { delays: { 'report.run': 1200 } }));

test('D5 số liệu đổi sau khi đã lấy số báo cáo, bấm Xem lại: bản mới chưa có số, tải về ra số mới', () => openWith(async ({ env, page }) => {
  await go(page, '#/reports');
  await page.waitForSelector('#rf-scope');
  await page.click('#rp-run');
  await page.waitForSelector('#rp-prev .paper');
  await page.click('#rp-xlsx');
  await page.waitForSelector('.modal #of-open');
  await page.locator('.modal .modal-actions .btn').click();
  assert.match(await paper(page), /BC-2611-001/);
  // Xem lại khi chưa có gì đổi: vẫn số đó
  await page.click('#rp-run');
  await page.waitForFunction(() => !document.querySelector('#rp-run.busy'));
  await page.waitForTimeout(300);
  assert.match(await paper(page), /BC-2611-001/);
  const it = rows(env, 'Items').find((x) => x.status === 'ISSUED' && x.code !== 'BM-ISO-02-01'); // không lấy mã biểu in ở đầu báo cáo
  patch(env, 'Items', 'item_id', it.item_id, { status: 'NA' });
  await page.click('#rp-run');
  await page.waitForFunction((c) => !document.querySelector('#rp-prev').textContent.includes(c), it.code, { timeout: 10000 });
  assert.doesNotMatch(await paper(page), /BC-2611-001/);
  await page.click('#rp-xlsx');
  await page.waitForSelector('.modal #of-open');
  assert.match(await page.textContent('.modal h2'), /BC-2611-002/);
}));

test('D6 xem trước, số liệu đổi, rồi Tải PDF: bản trên màn là đúng bản vừa lưu dưới số đó; tải thẳng không xem trước cũng hiện bản đã lưu', () => openWith(async ({ env, page }) => {
  await go(page, '#/reports');
  await page.waitForSelector('#rf-scope');
  await page.click('#rp-run');
  await page.waitForSelector('#rp-prev .paper');
  const it = rows(env, 'Items').find((x) => x.status === 'ISSUED' && x.code !== 'BM-ISO-02-01'); // không lấy mã biểu in ở đầu báo cáo
  assert.ok((await paper(page)).includes(it.code));
  patch(env, 'Items', 'item_id', it.item_id, { status: 'NA' });
  await page.click('#rp-pdf');
  await page.waitForSelector('.modal #of-open', { timeout: 30000 });
  await page.locator('.modal .modal-actions .btn').click();
  const t = await paper(page);
  assert.match(t, /BC-2611-001/);
  assert.ok(!t.includes(it.code), 'màn còn số liệu cũ dưới số báo cáo mới');
  await page.selectOption('#rf-scope', 'ALL');
  await page.click('#rp-pdf');
  await page.waitForSelector('.modal #of-open', { timeout: 30000 });
  await page.locator('.modal .modal-actions .btn').click();
  assert.match(await paper(page), /BC-2611-002/);
}));

test('D7 Excel: nhận xét, chú thích dài nằm ở ô gộp có đủ chiều cao dòng (Excel không tự giãn ô gộp)', () => openWith(async ({ page }) => {
  const out = await page.evaluate(async () => {
    const { loadXlsx } = await import('./js/xlsx.js');
    const { layoutSheet } = await import('./js/report-xlsx.js');
    const X = await loadXlsx();
    const long = 'Khách hàng yêu cầu bổ sung đối chiếu số lượng tờ in, tem nhãn sau mỗi ca và lưu hồ sơ tối thiểu ba năm. '.repeat(8);
    const lay = { title_vi: 'T', title_zh: '标题', meta_left: [], meta_right: [], tiles: [], sign: { prepared: 'a', prepared_name: '', approved: 'b', approved_name: '', hint: '' }, footer: 'f',
      sections: [{ heading: 'H', kv: [['Ngắn', 'x'], ['Nhận xét', long], ['Nhiều dòng', 'a\nb\nc\nd'], ['审核意见', '客户要求增加印刷张数核对并保存记录。'.repeat(20)]], note: long }], notes: [long] };
    const { ws, heights } = layoutSheet(X, lay);
    const rowOf = (v) => Object.keys(ws).filter((k) => ws[k] && ws[k].v === v).map((k) => Number(k.replace(/\D/g, '')));
    return { short: heights[rowOf('x')[0]] || 0, long: rowOf(long).map((r) => heights[r] || 0), multi: heights[rowOf('a\nb\nc\nd')[0]] || 0, zh: heights[rowOf('客户要求增加印刷张数核对并保存记录。'.repeat(20))[0]] || 0, cols: ws['!cols'].map((c) => c.wch) };
  });
  assert.ok(out.short === 0 || out.short <= 20, 'dòng ngắn để như cũ');
  assert.equal(out.long.length, 3);
  out.long.forEach((h) => assert.ok(h > 60, 'dòng dài cao ' + h));
  assert.ok(out.multi >= 50 && out.zh > 60, JSON.stringify(out));
}));
