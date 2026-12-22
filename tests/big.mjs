// Dữ liệu lớn cho test và tools/review/bigdata.mjs (d4.15): nhân bản dòng thật của tests/world.mjs lên cỡ vài năm dùng, đếm số lượt gọi Google
// Sheets và số ô phải đọc rồi ước lượng thời gian trên máy chủ thật (mỗi lượt gọi ~35 ms, mỗi 100 000 ô ~1,2 giây).
import { world } from './world.mjs';
import { uuid } from './helpers.mjs';

/** Số dòng thêm vào mỗi bảng ở SCALE=1: 2 năm, ~220 biểu, ~15 hồ sơ mỗi ngày, ~60 thao tác mỗi ngày */
export const SIZES = { Items: 400, Versions: 900, Records: 11000, Documents: 16000, Evidence: 3000, DocRequests: 200, Distributions: 1500, Capas: 300, CapaActions: 900, Ncrs: 250,
  AuditChecks: 800, AuditFindings: 120, ReportRuns: 150, ImportRows: 2000, NotificationLogs: 3000, AuditLogs: 44000, Operations: 30000, Sessions: 1500, AuthAttempts: 8000 };

/** world() + dòng nhân bản: giữ nguyên dòng gốc, bản sao đổi khóa (và mã), ngày trải đều về trước; Items giữ bộ phận để quyền không đổi */
export function bigWorld(scale = 1, sizes = SIZES) {
  const w = world();
  const { env } = w, g = env.g;
  g.dbReset_();
  const itemIds = [];
  g.withWriteLock_(() => {
    for (const [name, n0] of Object.entries(sizes)) {
      const n = Math.round(n0 * scale), key = g.sheetSchema_(name).key;
      const src = g.readRows_(name).map((r) => { const o = { ...r }; delete o.__row; return o; });
      if (!src.length || !n) continue;
      const out = [];
      for (let i = 0; i < n; i++) {
        const o = { ...src[i % src.length], [key]: uuid() };
        const at = g.isoVN_(new env.clock.Date(env.clock.Date.now() - (n - i) * (730 * 86400000 / n) - 3600000));
        for (const k of ['created_at', 'updated_at', 'occurred_at', 'received_at', 'committed_at']) if (o[k]) o[k] = at;
        if (name === 'Items') { o.code = 'BM-SX-' + String(10 + Math.floor(i / 90)) + '-' + String(10 + (i % 90)); o.qr_key = 'q' + uuid(); itemIds.push(o.item_id); }
        if (o.item_id && name !== 'Items' && itemIds.length) o.item_id = itemIds[i % itemIds.length];
        if (name === 'Records') { o.period_from = o.period_to = o.record_date = at.slice(0, 10); o.code = 'HS-0000-' + i; }
        if (name === 'Operations') { o.state = 'COMMITTED'; }
        if (name === 'Sessions') { o.revoked_at = at; o.revoke_reason = 'LOGOUT'; }
        if (o.capa_id && name === 'CapaActions') o.capa_id = uuid();
        if (name === 'Documents') o.entity_id = uuid();
        out.push(o);
      }
      // Dòng cũ đứng trước, dòng gốc (mới nhất) ở cuối — như bảng chỉ thêm vào cuối
      g.resetRewrite_(name, out.concat(src));
    }
  });
  g.dbReset_(); env.cache._map.clear();
  w.pinAll();
  return w;
}

/** Đếm lượt gọi Sheets và số ô đọc trong lúc chạy fn */
export function sheetCost(env, fn) {
  const sheet = env.ssApp.openById(env.props.getProperty('BUSINESS_SPREADSHEET_ID')).getSheets()[0];
  const protos = [Object.getPrototypeOf(sheet), Object.getPrototypeOf(sheet.getRange(1, 1))];
  const names = ['getLastRow', 'getValues', 'getValue', 'setValues', 'setValue', 'createTextFinder', 'clearContent', 'deleteRows'];
  let calls = 0, cells = 0, inner = 0;
  const by = {};
  const saved = [];
  protos.forEach((P) => names.filter((m) => typeof P[m] === 'function').forEach((m) => {
    const f = P[m]; saved.push([P, m, f]);
    P[m] = function (...a) {
      if (!inner) calls++;
      inner++;
      try { const v = f.apply(this, a); if (inner === 1 && m === 'getValues') { const n = v.length * (v[0] ? v[0].length : 0); cells += n; const sn = this.sheet ? this.sheet.getName() : '?'; by[sn] = (by[sn] || 0) + n; } return v; } finally { inner--; }
    };
  }));
  let r;
  try { r = fn(); } finally { saved.forEach(([P, m, f]) => { P[m] = f; }); }
  return { r, calls, cells, by, sec: Math.round((calls * 0.035 + cells / 100000 * 1.2) * 10) / 10 };
}
