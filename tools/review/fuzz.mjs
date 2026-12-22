// Bắn dữ liệu lỗi vào mọi thao tác của máy chủ ISO trên bộ dữ liệu đủ mọi loại hồ sơ (tests/world.mjs): không được có INTERNAL_ERROR (ngoại lệ
// chưa bắt). Mỗi thao tác: vài payload hỏng hẳn + ROUNDS payload ghép ngẫu nhiên giữa giá trị đúng và giá trị lạ, bằng năm vai trò.
//   node tools/review/fuzz.mjs <tệp kết quả.json>      (ROUNDS=40, SEED=1, ONLY=capa. để thu hẹp)
import fs from 'node:fs';
import { world, WHO } from '../../tests/world.mjs';
import { uuid } from '../../tests/helpers.mjs';

const OUT = process.argv[2];
const ROUNDS = Number(process.env.ROUNDS || 40);
let s = Number(process.env.SEED || 1) >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const w = world();
const { env, c, id } = w;
const src = fs.readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8');
const bodyOf = (fn) => { const i = src.indexOf('function ' + fn + '('); if (i < 0) return ''; const j = src.indexOf('\nfunction ', i + 10); return src.slice(i, j < 0 ? undefined : j); };
const hs = src.slice(src.indexOf('var HANDLERS_ = {'), src.indexOf('\n};', src.indexOf('var HANDLERS_ = {')));
/** Tên trường đọc từ payload trong hàm xử lý (hai tầng hàm phụ nhận p / payload / ctx) */
function fieldsOf(action) {
  const m = new RegExp("'" + action.replace(/\./g, '\\.') + "':\\s*(?:function\\s*\\([^)]*\\)\\s*\\{\\s*return\\s+)?([A-Za-z0-9_]+)").exec(hs);
  if (!m) return null;
  let body = bodyOf(m[1]);
  const seen = new Set([m[1]]);
  for (let k = 0; k < 2; k++) for (const x of [...body.matchAll(/\b([a-zA-Z0-9]+_)\([^)]*\b(?:ctx|p|payload)\b/g)]) if (!seen.has(x[1])) { seen.add(x[1]); body += bodyOf(x[1]); }
  const f = new Set();
  for (const x of body.matchAll(/\b(?:p|payload|pl|q)\.([a-z_][a-z0-9_]*)/g)) f.add(x[1]);
  return [...f];
}
const it = w.item('BM-SX-02-01');
const IDS = {
  item_id: [it.item_id, w.item('BM-ISO-02-04').item_id], version_id: [id.verReview, id.verApproved, id.verReturned, id.verDraft, id.verCur], record_id: [id.rec, id.recBack], request_id: [id.reqWait, id.reqOk, id.reqNew],
  capa_id: [id.capa, id.capaVerify, id.capaClosed, id.complaint, id.scar], action_id: [id.act, id.actDone], ncr_id: [id.ncrOpen, id.ncrDecided, id.ncrClosed], program_id: [id.prog, id.prog27],
  audit_id: [id.audit, id.auditDone, id.auditPlan], check_id: id.checks, finding_id: [id.finding, id.findingDone], review_id: [id.mrHeld, id.mrDraft], decision_id: [id.decision], tpl_id: [id.tpl, id.tplOld],
  report_run_id: [id.report], import_batch_id: [id.batch], user_id: [w.uid('SX2'), w.uid('KD1')], entity_id: [id.rec, id.verDraft], document_id: env.rows('Documents').map((d) => d.document_id), dist_ids: [[id.dist[0]], [id.dist[1], id.dist[2]]],
  owner_user_id: [w.uid('SX2')], assignee_user_id: [w.uid('SX2')], dept_code: ['SX', 'KD', 'ISO'], group_key: ['SX-02'], year: [2026, 2028], period_type: ['DAY', 'MONTH', 'EVENT'], kind: env.g.REPORT_KINDS_.concat(['FORM', 'PDF', 'PHOTO']),
  format: ['PDF', 'XLSX'], req_type: ['NEW', 'REVISE', 'CANCEL'], source: ['PROCESS', 'COMPLAINT', 'SUPPLIER', 'ME', 'CS'], stage: ['PROCESS', 'INCOMING'], result: ['EFFECTIVE', 'NOT_EFFECTIVE', 'C', 'NC', 'OBS'], ftype: ['MAJOR', 'MINOR'],
  state: ['DONE', 'OPEN', 'CANCELLED'], mode: ['CHECK'], content_b64: ['aGVsbG8=', 'JVBERi0xLjQK'], mime_type: ['application/pdf', 'image/jpeg'], entity_type: ['VERSION', 'RECORD'], rows: [[], [{ row_number: 5, cells: { B: 'BM-SX-09-01' } }]],
  filters: [{}, { year: 2026 }, { dept: 'SX' }, { capa_id: id.capa }, { ncr_id: id.ncrOpen }, { audit_id: id.audit }, { program_id: id.prog }, { review_id: id.mrHeld }, { item_id: it.item_id }, { from: '2026-01-01', to: '2026-13-01' }, { year: 'x', dept: null }],
  team: [[{ u: w.uid('CL2'), r: 'L' }], [{ n: 'Ngoài' }], [null], 'x'], lines: [[{ d: 'REWORK' }], [null], [{ check_id: uuid(), question_vi: 'x' }], {}], clauses: [['ISO9001|7.2'], [null], 'x'], decisions: [[{ id: uuid(), kind: 'IMPROVE', text_vi: 'x' }], [null], [{}]], stds: [['ISO9001'], [null], 'x']
};
const LONG = 'Ă'.repeat(60000);
const WEIRD = [null, '', 'abc', -1, 0, 1e20, 3.7, [], {}, true, false, LONG, '<b>x</b>', '2026-02-30', '2026-13-01', '2026-W54', 'NaN', [null], [{}], [[1]], { a: { b: 1 } }, ' ', '0', '25:00', '-0', '=1+1', 'constructor', '__proto__', '😀', '\u0000', '２０２６-１１-１２'];
const good = (f) => {
  if (IDS[f]) return pick(IDS[f]);
  if (f === 'plan_month') return '2026-12';
  if (/^(sheets|part|meta|need_capa|recheck|atype|severity|priority|level|where|status)$/.test(f)) return { sheets: [{ n: 'BM-SX-02-01', p: 'A4', o: 'P' }], part: { index: 0, count: 1 }, meta: null, need_capa: 'NO', recheck: 'PASS', atype: 'CORRECTIVE', severity: 'MAJOR', priority: 1, level: 'DEPT', where: 'MANUAL', status: 'NONE' }[f];
  if (/date|due|_from$|_to$/.test(f)) return pick(['2026-11-10', '2026-11-12', '2026-12-01', '2025-01-01']);
  if (/_vi$|_zh$|note|reason|name|text/.test(f)) return 'Nội dung ' + Math.floor(rnd() * 99);
  return pick([1, true, 'x']);
};
/** record_version thật của bản ghi mà payload chỉ tới (khóa đầu tiên khớp) — để lượt gửi đi qua được bước kiểm phiên bản */
const SHEET = [['action_id', 'CapaActions'], ['decision_id', ''], ['check_id', 'AuditChecks'], ['finding_id', 'AuditFindings'], ['version_id', 'Versions'], ['record_id', 'Records'], ['request_id', 'DocRequests'], ['capa_id', 'Capas'], ['ncr_id', 'Ncrs'],
  ['audit_id', 'Audits'], ['program_id', 'AuditPrograms'], ['review_id', 'MgmtReviews'], ['tpl_id', 'TplFiles'], ['user_id', 'Users'], ['item_id', 'Items']];
const verOf = (p) => { for (const [k, sh] of SHEET) if (sh && p && typeof p[k] === 'string') { env.g.dbReset_(); const r = env.rows(sh).find((x) => x[k] === p[k]); return r ? r.record_version : 0; } return 0; };
const table = env.g.ACTION_TABLE_.map((l) => l.split('|')).filter((r) => !process.env.ONLY || r[0].startsWith(process.env.ONLY));
const SKIP = /^(auth\.|pin\.|session\.|system\.reset$|sample\.seed|backup\.run|user\.(lock|setRole|resetPin|revokeSessions|create)|sync\.bootstrap)/;
const results = []; const codes = {}; const okBy = {}; const noFields = [];
let n = 0;
for (const [action, , net, wr] of table) {
  if (SKIP.test(action)) continue;
  const fields = fieldsOf(action);
  if (!fields || !fields.length) noFields.push(action);
  const variants = [null, {}, [], 'x', 42, { filters: null }, { op: null }];
  for (let i = 0; i < ROUNDS; i++) {
    const p = {};
    const bad = rnd() < 0.5 ? 0.25 : 0; // 50 % lượt chỉ dùng giá trị đúng kiểu
    (fields || []).forEach((f) => { if (rnd() < 0.2) return; p[f] = rnd() < bad ? pick(WEIRD) : good(f); });
    variants.push(p);
  }
  const who = Object.keys(WHO);
  variants.forEach((payload, vi) => {
    const code = vi < 7 ? who[0] : pick([who[0], who[0], who[0], ...who.slice(1)]);
    const cl = c[code];
    const extra = {};
    if (wr === 'W') { extra.operation_id = uuid(); extra.expected_version = rnd() < 0.8 ? verOf(payload) : pick([0, 1, 2, undefined, 'x', -1, 1.5]); }
    if (net === 'pin') { env.clock.offset += 1000; if (vi % 20 === 0) cl.pin(WHO[code].pin); }
    const before = env.logs.length;
    let r;
    try { r = cl.call(action, payload, extra); } catch (e) { r = { ok: false, code: 'THROW', message: String((e && e.stack) || e) }; }
    n++; codes[r.code] = (codes[r.code] || 0) + 1; if (r.ok) okBy[action] = (okBy[action] || 0) + 1;
    if (r.code === 'INTERNAL_ERROR' || r.code === 'THROW') {
      const log = env.logs.slice(before).map(String).find((l) => /INTERNAL_ERROR|Error/.test(l)) || r.message || '';
      results.push({ action, code, payload: JSON.stringify(payload).slice(0, 500), extra: JSON.stringify(extra), err: log.slice(0, 900) });
    }
  });
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
const by = {};
results.forEach((x) => { const k = x.action + ' :: ' + x.err.split('\n')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>').slice(0, 170); by[k] = (by[k] || 0) + 1; });
console.log('lượt', n, 'INTERNAL_ERROR', results.length, JSON.stringify(codes));
console.log('chưa lần nào OK:', table.map((r) => r[0]).filter((a) => !okBy[a] && !SKIP.test(a)).join(' '));
console.log('không đọc được tên trường:', noFields.join(' '));
Object.entries(by).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(v, k));
process.exitCode = results.length ? 1 : 0;
