// Rà soát ISO – phiên 2: danh mục, Excel nhập/xuất, phiên bản & ban hành, Kho tệp mẫu — mỗi lỗi một test dựng lại.
// E xuất → nhập lại · I nhập lô · F sửa thông tin biểu · V phiên bản · T Kho tệp mẫu
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, uuid, OWNER_PIN } from '../helpers.mjs';
import { xlsx } from '../xlsx-node.mjs';
import { buildCatalogWorkbook, parseCatalogWorkbook, SHEET } from '../../js/catalog-xlsx.js';
import { polishXlsx } from '../../js/xlsx.js';

const NOW = '2026-11-12T08:00:00+07:00';
const X = xlsx();
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r).slice(0, 600)); return r; };

function setup() {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const pin = () => { assert.equal(owner.pin(OWNER_PIN).ok, true); return owner; };
  const item = (code) => { env.g.dbReset_(); return env.rows('Items').find((x) => x.code === code); };
  const edit = (code, p) => ok(pin().write('item.edit', { item_id: item(code).item_id, ...p }, { expected_version: item(code).record_version }));
  return { env, owner, pin, item, edit };
}
const records = (c) => {
  const out = {};
  let tok = null, cur = null;
  do {
    const d = ok(c.call('sync.bootstrap', tok ? { page_token: tok, sync_cursor: cur } : {})).data;
    cur = d.sync_cursor; tok = d.next_page_token;
    for (const [t, l] of Object.entries(d.records)) out[t] = (out[t] || []).concat(l);
  } while (tok);
  return out;
};
/** Xuất như app: dữ liệu trên máy → tệp .xlsx (qua polishXlsx) → đọc lại */
function exported(s, change = null) {
  const rec = records(s.owner);
  const { wb, polish } = buildCatalogWorkbook(X, { items: rec.ITEM, groups: rec.GROUP, depts: rec.DEPT, clauses: rec.CLAUSE, grace: 3, epoch: s.env.props.getProperty('DATASET_EPOCH'), exported_at: 'x' });
  if (change) change(wb);
  return X.read(polishXlsx(X, X.write(wb, { type: 'array', bookType: 'xlsx', compression: true }), polish), { type: 'array', cellDates: true });
}
function preview(c, parsed) {
  const id = uuid(), parts = [];
  for (let i = 0; i < parsed.rows.length; i += 200) parts.push(parsed.rows.slice(i, i + 200));
  let res;
  parts.forEach((p, i) => { res = ok(c.write('import.preview', { import_batch_id: id, file_name: 'x.xlsx', source_sha256: 'x', meta: parsed.meta, part: { index: i, count: parts.length }, rows: p, clauses: i === 0 ? parsed.clauses : undefined })); });
  return { id, batch: res.data.batch, rows: res.data.all_rows };
}
const notSame = (pv) => pv.rows.filter((r) => r.action !== 'SAME').map((r) => [r.code, r.action, r.changes, r.errors.map((e) => e.code)]);
const commit = (c, id) => { for (;;) { const r = ok(c.write('import.commit', { import_batch_id: id })); if (!r.data.remaining) return r; } };
const catRow = (wb, code) => { const ws = wb.Sheets[SHEET.catalog]; for (let r = 5; ; r++) if (!ws['B' + r]) throw new Error('không thấy ' + code); else if (ws['B' + r].v === code) return r; };

test('E1 chữ nhiều dòng, chỉ một thứ tiếng, khoảng trắng cuối dòng: xuất rồi nhập lại báo Không đổi, không lẫn hai thứ tiếng', () => {
  const s = setup();
  s.edit('BM-SX-02-01', { purpose_vi: 'Ghi sản lượng từng ca\nGhi thời gian dừng máy', purpose_zh: '记录每班产量\n记录停机时间' });
  s.edit('BM-SX-01-01', { purpose_vi: 'Kế hoạch tuần  \nKế hoạch ngày', flow: 'Tổ trưởng \n→ Trưởng bộ phận' });
  s.env.g.dbReset_();
  // Chỉ có tiếng Việt / chỉ có tiếng Trung, nhiều dòng (chưa dịch)
  const only = (code, f) => { const it = s.item(code); s.env.g.systemWrite_([{ sheet: 'Items', mode: 'update', row: Object.assign(s.env.g.clone_(s.env.g.findOne_('Items', 'item_id', it.item_id)), f, { __row: undefined }) }]); s.env.g.dbReset_(); };
  only('BM-CL-01-01', { purpose_vi: 'Dòng một\nDòng hai', purpose_zh: '', i18n_meta: {} });
  only('BM-NS-01-02', { purpose_vi: '', purpose_zh: '第一行\n第二行', i18n_meta: {} });
  const pv = preview(s.owner, parseCatalogWorkbook(X, exported(s)));
  assert.deepEqual(notSame(pv), []);
});

test('E2 file người dùng tự gõ: ô có 2 dòng Việt + 1 dòng Trung thì tách đúng chỗ bắt đầu chữ Hán; toàn tiếng Việt thì không đưa dòng sau sang ô tiếng Trung', () => {
  const s = setup();
  const sp = s.env.g.splitBiCell_;
  const t = (v) => { const r = sp(v); return [r.vi, r.zh]; };
  assert.deepEqual(t('Tên\n名称'), ['Tên', '名称']);
  assert.deepEqual(t('Dòng 1\nDòng 2\n第一行\n第二行'), ['Dòng 1\nDòng 2', '第一行\n第二行']);
  assert.deepEqual(t('Dòng 1\nDòng 2'), ['Dòng 1\nDòng 2', '']);
  assert.deepEqual(t('第一行\n第二行'), ['', '第一行\n第二行']);
  assert.deepEqual(t('3 năm\n3年'), ['3 năm', '3年']);
  assert.deepEqual(t('Kiểm tra 5S (点检)\n5S点检\n5S'), ['Kiểm tra 5S (点检)', '5S点检\n5S']);
  assert.deepEqual(t('Báo giá · 报价'), ['Báo giá', '报价']);
  assert.deepEqual(t('名称\nTên'), ['Tên', '名称']);
});

test('E3 nhóm tạo trong app (chưa có tên): xuất rồi nhập lại không báo đổi nhãn nhóm', () => {
  const s = setup();
  ok(s.pin().write('item.edit', { item_id: uuid(), code: 'BM-CĐ-77-01', dept_code: 'CĐ', name_vi: 'Biểu mới', name_zh: '新表' }));
  assert.equal(s.item('BM-CĐ-77-01').group_key, 'CĐ-77');
  assert.deepEqual(notSame(preview(s.owner, parseCatalogWorkbook(X, exported(s)))), []);
});

test('E4 danh mục trên 596 biểu: xuất đủ, công thức và vùng đếm tới dòng cuối, nhập lại không đổi', () => {
  const items = Array.from({ length: 700 }, (_, i) => ({ item_id: 'x' + i, code: `BM-CĐ-01-${String(i + 1).padStart(3, '0')}`, name_vi: 'Biểu ' + i, dept_code: 'CĐ', group_key: 'CĐ-01', status: 'NONE', sort_order: i + 1 }));
  const { wb, polish } = buildCatalogWorkbook(X, { items, groups: [], depts: [{ dept_code: 'CĐ', name_vi: 'Cơ điện', name_zh: '机电', active: true }], clauses: [{ std: 'ISO9001', key: '7.5', name_vi: 'a', active: true }], grace: 3 });
  const back = X.read(polishXlsx(X, X.write(wb, { type: 'array', bookType: 'xlsx' }), polish), { type: 'array', cellFormula: true });
  assert.equal(parseCatalogWorkbook(X, back).rows.length, 700);
  const last = 4 + 700;
  assert.ok(Number(/\$B\$(\d+)\)/.exec(back.Sheets[SHEET.summary].B7.f)[1]) >= last, back.Sheets[SHEET.summary].B7.f);
  assert.ok(back.Sheets[SHEET.catalog]['AA' + last].f);
});

test('E5 ô ngày có cả giờ, ô công thức lỗi (#N/A): ngày không lệch sang hôm sau, dòng có ô lỗi báo lỗi chứ không ghi số 42', () => {
  const s = setup();
  const wb = exported(s, (w) => {
    const ws = w.Sheets[SHEET.catalog];
    const r = catRow(w, 'BM-CĐ-08-01'), r2 = catRow(w, 'BM-SX-02-01'), r3 = catRow(w, 'BM-SX-01-01');
    ws['V' + r] = { t: 'n', v: 46027.8, z: 'dd\\/mm\\/yyyy hh:mm' }; // 05/01/2026 19:12
    ws['W' + r2] = { t: 'e', v: 0x2A, w: '#N/A' };
    ws['C' + r3] = { t: 'e', v: 0x17, w: '#REF!' };
  });
  const p = parseCatalogWorkbook(X, wb);
  assert.equal(p.rows.find((r) => r.cells.B === 'BM-CĐ-08-01').cells.V, '2026-01-05');
  const pv = preview(s.owner, p);
  for (const [code, col] of [['BM-SX-02-01', 'W'], ['BM-SX-01-01', 'C']]) {
    const r = pv.rows.find((x) => x.code === code);
    assert.equal(r.action, 'ERROR', JSON.stringify(r));
    assert.equal(r.errors[0].field, col);
  }
});

test('E6 dòng có tên và bộ phận mà quên mã biểu: báo lỗi dòng đó, không lặng lẽ bỏ qua; dòng tên nhóm vẫn bỏ qua', () => {
  const s = setup();
  const p = parseCatalogWorkbook(X, exported(s, (w) => {
    const ws = w.Sheets[SHEET.catalog];
    let r = 5; while (ws['B' + r]) r++;
    ws['C' + r] = { t: 's', v: 'NHÓM MỚI' };
    ws['C' + (r + 1)] = { t: 's', v: 'Biểu quên mã\n忘记编号' }; ws['E' + (r + 1)] = { t: 's', v: 'Cơ điện · 机电' };
  }));
  const pv = preview(s.owner, p);
  assert.deepEqual(notSame(pv), [['', 'ERROR', [], ['REQUIRED']]]);
});

test('E7 đủ 5 chuẩn, điều khoản có nhóm và tên dài (file Excel gốc): xem trước được, ghi đủ', () => {
  const s = setup();
  const clauses = [];
  for (const [std, n] of [['ISO9001', 41], ['ISO14001', 26], ['ISO45001', 30], ['ISO50001', 27], ['BRC', 31]]) {
    for (let i = 0; i < n; i++) clauses.push({ std, key: std === 'BRC' ? `Chủ đề kiểm soát an toàn số ${i}` : `${4 + (i % 7)}.${1 + Math.floor(i / 7)}`, group: 'Nhóm yêu cầu của tiêu chuẩn về hoạch định và thực hiện · 标准要求的策划与实施类别', name: 'Tên điều khoản dài theo bản dịch tiêu chuẩn quốc gia, gồm cả phần giải thích áp dụng tại nhà máy\n标准条款名称（含本厂适用说明）', mandatory_record: true, sort_order: i + 1 });
  }
  const p = { ...parseCatalogWorkbook(X, exported(s)), clauses };
  const pv = preview(s.owner, p);
  commit(s.pin(), pv.id);
  assert.equal(s.env.rows('Clauses').filter((c) => c.std === 'BRC' && c.active).length, 31);
  assert.equal(preview(s.owner, p).batch.clause_count, 0);
});

test('I1 đổi tên một nhóm ở một dòng, lô nhiều lượt ghi: dòng sau còn nhãn cũ không kéo tên nhóm về như trước', () => {
  const s = setup();
  const mk = (i, F) => ({ row_number: 5 + i, cells: { A: String(i + 1), B: `BM-CĐ-55-${String(i + 1).padStart(3, '0')}`, C: 'Biểu ' + i, E: 'CĐ', F, T: '○' } });
  const rows = Array.from({ length: 130 }, (_, i) => mk(i, '55. Nhóm cũ · 旧组'));
  const file = (list) => ({ meta: {}, rows: list, clauses: [] });
  commit(s.pin(), preview(s.owner, file(rows)).id);
  const next = rows.map((r) => ({ ...r, cells: { ...r.cells, Z: 'ghi chú mới' } }));
  next[0].cells.F = '55. Nhóm mới · 新组';
  commit(s.pin(), preview(s.owner, file(next)).id);
  s.env.g.dbReset_();
  assert.equal(s.env.rows('Groups').find((g) => g.group_key === 'CĐ-55').name_vi, 'Nhóm mới');
});

test('I2 Excel đổi tình trạng của biểu đang có phiên bản soạn dở: không đè tình trạng do luồng phiên bản quyết định', () => {
  const s = setup();
  const it = s.env.rows('Items').find((x) => x.status === 'NONE' && x.where === 'MANUAL');
  const code = it.code;
  assert.equal(it.current_version_id, '');
  ok(s.pin().write('version.save', { version_id: uuid(), item_id: it.item_id, change_summary_vi: 'Soạn lần đầu' }));
  assert.equal(s.item(code).status, 'DRAFTING');
  for (const [T, more] of [['✕', {}], ['●', { U: '05', V: '2026-01-05' }]]) {
    const p = parseCatalogWorkbook(X, exported(s));
    Object.assign(p.rows.find((r) => r.cells.B === code).cells, { T, Z: 'ghi chú ' + T, ...more });
    const pv = preview(s.owner, p);
    assert.deepEqual(notSame(pv), [[code, 'UPDATE', ['note'], []]]);
    commit(s.pin(), pv.id);
    const now = s.item(code);
    assert.deepEqual([now.status, now.current_rev, now.note], ['DRAFTING', '', 'ghi chú ' + T]);
  }
});

test('I3 đặt ✕ bằng Excel rồi "Dùng lại" trong app: về đúng tình trạng ● trước đó; Excel đổi ✕ → ● thì bỏ lý do cũ', () => {
  const s = setup();
  const it = s.env.rows('Items').find((x) => x.status === 'ISSUED' && !x.current_version_id && x.issued_at);
  const set = (T) => { const p = parseCatalogWorkbook(X, exported(s)); p.rows.find((r) => r.cells.B === it.code).cells.T = T; commit(s.pin(), preview(s.owner, p).id); return s.item(it.code); };
  assert.equal(set('✕').status, 'NA');
  ok(s.pin().write('item.setNa', { item_id: it.item_id, na: false }, { expected_version: s.item(it.code).record_version }));
  const back = s.item(it.code);
  assert.deepEqual([back.status, back.file_missing, back.issued_source, back.current_rev, back.issued_at, back.review_due], ['ISSUED', true, 'IMPORT', it.current_rev, it.issued_at, it.review_due]);
  ok(s.pin().write('item.setNa', { item_id: it.item_id, na: true, reason: 'Không dùng nữa' }, { expected_version: back.record_version }));
  const re = set('●');
  assert.deepEqual([re.status, re.na_reason, re.na_prev_status], ['ISSUED', '', '']);
});

test('I4 mất phản hồi lúc ghi lô rồi gửi lại cùng mã: vẫn biết còn bao nhiêu dòng; ngày bắt đầu tính hồ sơ được đặt', () => {
  const s = setup();
  s.env.g.withWriteLock_(() => s.env.g.writeSetting_('records_start_date', '', 'SYSTEM'));
  s.env.g.dbReset_();
  const one = preview(s.owner, { meta: {}, rows: [{ row_number: 5, cells: { B: 'BM-CĐ-57-01', C: 'Biểu lẻ', E: 'CĐ', T: '●' } }], clauses: [] });
  const rows = Array.from({ length: 130 }, (_, i) => ({ row_number: 5 + i, cells: { B: `BM-CĐ-56-${String(i + 1).padStart(3, '0')}`, C: 'Biểu ' + i, E: 'CĐ', T: '●' } }));
  const pv = preview(s.owner, { meta: {}, rows, clauses: [] });
  s.pin();
  const op = uuid();
  const real = s.env.g.withWriteLock_;
  let n = 0;
  s.env.g.withWriteLock_ = (...a) => { n++; if (n === 2) { s.env.g.withWriteLock_ = real; throw new Error('Service Spreadsheets failed'); } return real(...a); };
  const r1 = s.owner.write('import.commit', { import_batch_id: pv.id }, { operation_id: op });
  s.env.g.withWriteLock_ = real;
  const r2 = s.owner.write('import.commit', { import_batch_id: pv.id }, { operation_id: op });
  ok(r2);
  assert.equal(r2.data.remaining, 30, JSON.stringify([r1.code, r2]).slice(0, 500));
  s.env.g.dbReset_();
  assert.equal(s.env.g.setting_('records_start_date'), '2026-11-12', 'lượt gửi lại phải đặt ngày bắt đầu tính hồ sơ');
  commit(s.owner, pv.id);
  assert.equal(s.env.rows('Items').filter((x) => /^BM-CĐ-56-/.test(x.code)).length, 130);
  commit(s.owner, one.id);
});

test('F1 sửa biểu, chọn nhóm "Theo mã biểu": nhóm lấy lại theo mã, không để trống', () => {
  const s = setup();
  const it = s.item('BM-SX-02-01');
  s.edit('BM-SX-02-01', { group_key: '' });
  assert.equal(s.item('BM-SX-02-01').group_key, it.group_key);
  assert.equal(it.group_key, 'SX-02');
});

test('F2 đồng bộ với số dòng mỗi lượt lạ (âm, lẻ) vẫn trả dữ liệu, không lỗi máy chủ', () => {
  const s = setup();
  for (const limit of [-1, 0, 0.5, 3.7, 'x', null, 1e9]) {
    const r = s.owner.call('sync.changes', { cursor: 0, limit });
    ok(r);
    assert.ok(r.data.changes.length > 0, 'limit ' + limit);
    assert.ok(Number(r.data.next_cursor) > 0, 'limit ' + limit);
  }
});
