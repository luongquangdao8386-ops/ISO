// Quy tắc đồng bộ thuần (không đụng IndexedDB, không gọi mạng) — d4.9

/**
 * Độ lệch ngày "hôm nay" của máy chủ so với máy này. Lệch đúng 1 ngày mà giờ máy đang sát nửa đêm (±10 phút) là do phản hồi vắt qua 0 giờ
 * hoặc hai đồng hồ lệch nhau vài phút, không phải sai ngày (trước đây app giữ "hôm qua" tới lần đồng bộ sau) → giữ độ lệch cũ `prev`.
 */
export function dayOffset(serverToday, localToday, localMinutes, prev = 0) {
  const re = /^(\d{4})-(\d{2})-(\d{2})/;
  const a = re.exec(String(localToday || '')), b = re.exec(String(serverToday || ''));
  if (!a || !b) return 0;
  const n = Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
  const p = Number(prev) || 0;
  if ((n - p === -1 && localMinutes < 10) || (n - p === 1 && localMinutes >= 1430)) return p;
  return n;
}

/** Chuỗi dài (tệp base64) thu về cỡ + mã băm ngắn, đủ để biết hai lần gửi có cùng nội dung không */
function digest(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `~${s.length}:${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
}
export const LONG_TEXT = 60000;

/**
 * Hai lần bấm Lưu có cùng nội dung không: mã do app tự tạo mỗi lần bấm không tính.
 * made(id) → true nếu mã này do chính app vừa tạo.
 */
export function sameSig(payload, made) {
  return JSON.stringify(payload, (k, v) => (typeof v !== 'string' ? v : v.length > LONG_TEXT ? digest(v) : made(v) ? '#' : v));
}
