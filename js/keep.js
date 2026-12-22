// Giữ chữ đã gõ khi lưu chưa được (d4.12): hộp thoại bị mất sóng / bỏ nhập PIN thì mở lại còn nguyên; màn sửa gặp người khác vừa sửa
// thì lên bản mới mà ô mình vừa sửa còn nguyên. Chỉ ở bộ nhớ của trang; không bao giờ giữ ô PIN, ô chọn tệp.
import { bi, esc, session } from './core.js';

const list = (root, sel) => [...root.querySelectorAll(sel)];
const SKIP = new Set(['password', 'file', 'hidden', 'button', 'submit', 'reset']);

/** Ô nhập của một màn / hộp thoại, mỗi ô một khóa. Ô không có id, tên thì theo thứ tự ('i:n') */
function fields(root) {
  const out = new Map();
  const add = (k, el, kind) => { let key = k, i = 1; while (out.has(key)) key = k + '~' + (++i); out.set(key, { el, kind }); };
  let n = 0;
  list(root, '.chip[type="button"]').forEach((b) => { const d = { ...b.dataset }; delete d.on0; add('chip:' + JSON.stringify(d), b, 'chip'); });
  list(root, 'input, textarea, select').forEach((el) => {
    if (SKIP.has(el.type)) return;
    const kind = el.type === 'checkbox' || el.type === 'radio' ? 'check' : 'text';
    if (el.id) add('#' + el.id, el, kind);
    else if (kind === 'check' && el.value && el.value !== 'on') add('v:' + el.value, el, kind);
    else if (kind === 'text' && el.name) add('n:' + el.name, el, kind);
    else { add('i:' + n, el, kind); n++; }
  });
  list(root, '[data-suggest]').forEach((b) => add('sg:' + b.dataset.base, b, 'sg'));
  out.count = n;
  return out;
}
const now = ({ el, kind }) => (kind === 'chip' ? el.classList.contains('on') : kind === 'check' ? el.checked : kind === 'sg' ? el.dataset.assisted === '1' : el.value);
/** Giá trị lúc dựng màn */
function first({ el, kind }) {
  if (kind === 'chip') return el.dataset.on0 === undefined ? el.classList.contains('on') : el.dataset.on0 === '1';
  if (kind === 'check') return el.defaultChecked;
  if (kind === 'sg') return false;
  if (el.tagName !== 'SELECT') return el.defaultValue;
  const o = [...el.options].find((x) => x.defaultSelected) || el.options[0];
  return o ? o.value : '';
}
const read = (root) => { const f = fields(root); const m = new Map([...f].map(([k, x]) => [k, now(x)])); m.count = f.count; return m; };

/** Nhớ chip nào đang chọn lúc dựng biểu mẫu (chip không có giá trị gốc như ô nhập) */
export function markChips(root) { list(root, '.chip[type="button"]').forEach((b) => { b.dataset.on0 = b.classList.contains('on') ? '1' : '0'; }); }

/** Các ô người dùng đã đổi: Map khóa → {v: đang gõ, d: lúc mở}; base: giá trị lúc mở (không có thì lấy giá trị gốc của ô) */
export function typed(root, base = null) {
  const f = fields(root), out = new Map();
  for (const [k, x] of f) {
    if (base && k.startsWith('i:') && base.count !== f.count) continue; // số dòng đã đổi: không biết ô nào là ô nào
    const v = now(x), d = base ? base.get(k) : first(x);
    if (d === undefined ? !!v : v !== d) out.set(k, { v, d });
  }
  out.count = f.count;
  return out;
}
export const isTyped = (root) => typed(root).size > 0;

const fire = (el) => ['input', 'change'].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));

/**
 * Điền lại các ô đã gõ. Ô mà người khác cũng vừa sửa (giá trị giờ khác lúc mình mở): giữ của họ, ghi "Bản của tôi: …" dưới ô.
 * Trả số ô như vậy.
 */
export function retype(root, saved) {
  let both = 0;
  const on = [...saved].filter(([k]) => k.startsWith('chip:'));
  for (const [k] of on.filter(([, x]) => x.v)) { const x = fields(root).get(k); if (x && !now(x)) x.el.click(); }
  for (const [k] of on.filter(([, x]) => !x.v)) { const x = fields(root).get(k); if (x && now(x) && !x.el.closest('[role="radiogroup"]:not([data-none])')) x.el.click(); }
  for (const [k, s] of saved) {
    if (k.startsWith('chip:')) continue;
    const f = fields(root), x = f.get(k); // chọn một ô có thể dựng lại ô khác (bộ phận → nhóm): lấy lại từng lần
    if (!x || (k.startsWith('i:') && f.count !== saved.count)) continue;
    const cur = now(x);
    if (cur === s.v) continue;
    if (x.kind === 'sg') { x.el.dataset.assisted = '1'; const l = x.el.querySelector('label.check'); if (l) l.hidden = false; continue; }
    if (s.d !== undefined && cur !== s.d) {
      both++;
      const wrap = x.el.closest('.fld') || x.el.parentElement;
      const shown = x.kind === 'check' ? (s.v ? '✓' : '✗') : x.el.tagName === 'SELECT' ? ([...x.el.options].find((o) => o.value === s.v) || {}).textContent || s.v : s.v;
      wrap.insertAdjacentHTML('beforeend', `<div class="hint my-value">${bi('form.my_value')}: <strong>${esc(shown || '–')}</strong></div>`);
      continue;
    }
    if (x.kind === 'check') x.el.checked = s.v;
    else if (x.el.tagName === 'SELECT' && ![...x.el.options].some((o) => o.value === s.v)) continue;
    else x.el.value = s.v;
    fire(x.el);
  }
  return both;
}

/* ---------------- Hộp thoại ---------------- */
const KEEP_MS = 30 * 60000;
const kept = new Map(); // khóa → {at, saved}
let trigger = '';       // nút trên màn vừa bấm để mở hộp thoại: phân biệt hai dòng có cùng một loại hộp thoại
let waiting = null;     // hộp thoại vừa bấm Lưu, chờ kết quả ghi
document.addEventListener('click', (e) => {
  if (!e.target.closest || e.target.closest('.modal')) return;
  const b = e.target.closest('button, a, [role="button"], [data-id]');
  trigger = b ? JSON.stringify([b.id, { ...b.dataset }, b.getAttribute('href') || '']) : '';
  waiting = null; // việc khác: kết quả ghi của nó không liên quan tới hộp thoại trước
}, true);

/** Trí nhớ của một hộp thoại: opened(wrap) sau khi hiện, sent(wrap) khi bấm Lưu, dropped() khi bấm Bỏ */
export function dialogMemory(title, body) {
  const id = [session.user && session.user.user_id, location.hash, trigger || body, title].join('\n');
  let base = null, before = null;
  return {
    opened(wrap) {
      if (wrap.querySelector('input[type="password"]')) return;
      base = read(wrap);
      const k = kept.get(id);
      if (k && Date.now() - k.at > KEEP_MS) kept.delete(id);
      // Hộp thoại tự mở lại ngay sau khi bấm Lưu (thiếu ô bắt buộc…): đã có chữ, chỉ nối tiếp để biết ô nào đã đổi
      before = waiting && waiting.id === id ? waiting.saved : (kept.get(id) || {}).saved;
      if (!before) return;
      retype(wrap, before);
    },
    sent(wrap) {
      if (!base) return;
      const saved = typed(wrap, base), cur = read(wrap);
      if (before) for (const [k, x] of before) if (cur.has(k) && (!k.startsWith('i:') || before.count === cur.count)) saved.set(k, { v: cur.get(k), d: x.d });
      waiting = { id, saved };
    },
    dropped() { kept.delete(id); if (waiting && waiting.id === id) waiting = null; }
  };
}

/** Hộp thoại đã đóng mà thiếu ô bắt buộc, chưa gửi đi: giữ chữ đã gõ cho lần mở lại */
export const dialogUnsent = () => dialogWrite()(false);

/** Gọi lúc bắt đầu ghi; hàm trả về gọi khi biết kết quả: ghi được thì quên, không thì giữ chữ của hộp thoại vừa bấm Lưu */
export function dialogWrite() {
  const w = waiting;
  return (ok) => {
    if (!w) return;
    if (ok) { kept.delete(w.id); if (waiting === w) waiting = null; } else if (w.saved.size) kept.set(w.id, { at: Date.now(), saved: w.saved });
  };
}
