// Service Worker của app ISO — phạm vi thư mục của trang (/ISO/ THẬT, /ISO-thu/ THỬ); chỉ quản lý cache của chính trang này
// (iso-shell-* ở /ISO/, iso_thu-shell-* ở /ISO-thu/ — cùng quy tắc storageNs trong js/core.js). Chung origin github.io với
// M&E và Checksheet: tiền tố "iso" không đụng cache "me-*", "cs-*".
const VERSION = '1.0.0-d4.17';
const BUILD_HASH = '718d59d229d0'; // tools/build.mjs ghi mã băm nội dung các tệp vỏ app
// tools/build.mjs ghi mã băm SHA-256 (16 ký tự đầu) của từng tệp vỏ app — kiểm khi cài bản mới
const FILE_SHA = {"./":"fafb90b17d253254","index.html":"fafb90b17d253254","config.js":"24f3625a97c68de8","manifest.webmanifest":"1e5d682351f481cd","css/app.css":"156b9668f6308ff9","js/main.js":"ac2313c0a8d18008","js/core.js":"c626a267ab241700","js/dict.js":"536418a95fcb0667","js/auth.js":"7e9f272f666969b4","js/sync.js":"809d838b2b94207e","js/sync-rules.js":"b85340d05b9fee18","js/ui.js":"054cd772a051baea","js/scan.js":"66d68add7b388053","js/media.js":"b6018dabb6989623","js/qr-worker.js":"cbd2efd3a6175301","js/router.js":"63bd3e75e3a86597","js/data.js":"4563a0eccbe62407","js/shell.js":"3e8a05ef5294d5dc","js/app.js":"1ea1e555b474a3fb","js/form.js":"e05423e6ceb69d6d","js/keep.js":"ae7234525b0bec93","js/xlsx.js":"ef9ece5dfa0a824a","js/report-logo.js":"828bbb577fe85a76","js/catalog-xlsx.js":"285e409612452496","js/files.js":"86c38afffe2b0491","js/pending.js":"2e6e813204afdb3d","js/periods.js":"8f5dee717f557255","js/coverage.js":"184fe618333984be","js/report-xlsx.js":"d6cd3874cfa0be2d","js/qr.js":"8661285c5dca16b1","js/tplx.js":"8bf346f901d3171e","js/early.js":"a92ddbb7555297bb","js/bg.js":"1bd14e84bcc1df41","js/readyx.js":"191586c793855ac8","js/pages/home.js":"7f61490910c188f1","js/pages/catalog.js":"4f2472ddc1fb18d2","js/pages/item.js":"09dd859f34f5f2cb","js/pages/version.js":"d231445812cb0d35","js/pages/links.js":"ad22c2c6c7c590c3","js/pages/mail.js":"6910e932cec0ac37","js/pages/excel.js":"b74da7ef5bb39fe6","js/pages/soon.js":"9b9225b0e2299e46","js/pages/account.js":"b3f6c8c343fdbf35","js/pages/drafts.js":"9bf618ea300a2cc1","js/pages/admin.js":"56ac3ebfa68bf707","js/pages/records.js":"92b3f4a2584d9461","js/pages/coverage.js":"67b8d24bab94ef16","js/pages/reports.js":"964a91ebef364da7","js/pages/docreq.js":"b8e21938bff03a64","js/pages/offdays.js":"63382349d3837b56","js/pages/dist.js":"5fadc085987e5b22","js/pages/labels.js":"d88cfacb1a6e3f9c","js/pages/tpl.js":"d1ccf3873de6f64b","js/pages/capa.js":"21aba7cedcf61a88","js/pages/ncr.js":"41b04a91895be16e","js/pages/audits.js":"673d2a0ba46d4dd2","js/pages/bg.js":"8cb5dc0716b07aba","js/pages/mreview.js":"5d914b936a5223e9","js/pages/sysreset.js":"65757c01bbe94c13","js/pages/ready.js":"9fd219baef82f0a5","vendor/jsQR-1.4.0.js":"bc40c8a15196236b","vendor/qrcode-generator-1.4.4.js":"18ae399f81182bc9","assets/brand/iso-tile.svg":"9ec80f4de8d3fb17","assets/bg/factory.jpg":"1404362e548c3031","assets/bg/home.jpg":"d8b38f98ff6885d9","assets/icons/apple-touch-icon.png":"4492cdd6a6bd1045","assets/icons/icon-192.png":"831c0761edf78074","assets/icons/icon-512.png":"230555460fbed4ed"};
const NS = (() => {
  const m = /^\/([^/]+)\//.exec(self.location.pathname);
  const seg = m ? m[1].toLowerCase().replace(/[^a-z0-9]+/g, '_') : '';
  return seg.startsWith('iso') ? seg : 'iso';
})();
const PREFIX = NS + '-shell-';
const SHELL = PREFIX + VERSION + '-' + BUILD_HASH;
const FILES = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/core.js', 'js/dict.js', 'js/auth.js', 'js/sync.js', 'js/sync-rules.js', 'js/ui.js', 'js/scan.js', 'js/media.js', 'js/qr-worker.js',
  'js/router.js', 'js/data.js', 'js/shell.js', 'js/app.js', 'js/form.js', 'js/keep.js', 'js/xlsx.js', 'js/report-logo.js', 'js/catalog-xlsx.js',
  'js/files.js', 'js/pending.js', 'js/periods.js', 'js/coverage.js', 'js/report-xlsx.js', 'js/qr.js', 'js/tplx.js', 'js/early.js', 'js/bg.js', 'js/readyx.js',
  'js/pages/home.js', 'js/pages/catalog.js', 'js/pages/item.js', 'js/pages/version.js', 'js/pages/links.js', 'js/pages/mail.js', 'js/pages/excel.js', 'js/pages/soon.js',
  'js/pages/account.js', 'js/pages/drafts.js', 'js/pages/admin.js', 'js/pages/records.js', 'js/pages/coverage.js', 'js/pages/reports.js',
  'js/pages/docreq.js', 'js/pages/offdays.js', 'js/pages/dist.js', 'js/pages/labels.js', 'js/pages/tpl.js', 'js/pages/capa.js', 'js/pages/ncr.js', 'js/pages/audits.js', 'js/pages/bg.js', 'js/pages/mreview.js', 'js/pages/sysreset.js', 'js/pages/ready.js',
  'vendor/jsQR-1.4.0.js', 'vendor/qrcode-generator-1.4.4.js',
  'assets/brand/iso-tile.svg', 'assets/bg/factory.jpg', 'assets/bg/home.jpg', 'assets/icons/apple-touch-icon.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'
];

// Tải vỏ app từ máy chủ gốc theo mã bản (?v=BUILD_HASH, lưu dưới tên tệp thường): ngay sau khi phát hành, CDN của
// GitHub Pages có thể còn trả tệp cũ vài phút → không có ?v thì cache bản mới lẫn tệp cũ (bài học M&E d2.9).
// Kiểm thêm mã băm từng tệp (FILE_SHA): vẫn nhận tệp cũ (12/11/2026 ISO: dict.js mới + docreq.js cũ) thì tải lại với ?r=… sau vài
// giây; 4 lần vẫn cũ thì hủy cài — máy giữ nguyên bản cũ đủ bộ, lần mở app sau trình duyệt tự thử cài lại.
async function sha16(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
/** Số lần cài bản này bị hủy vì tệp cũ (lưu ở cache riêng NS-swfail, xóa khi một bản cài xong) */
async function failCount(inc) {
  const c = await caches.open(NS + '-swfail');
  const k = new Request('fail-' + BUILD_HASH);
  const hit = await c.match(k);
  let n = hit ? Number(await hit.text()) || 0 : 0;
  if (inc) { n++; await c.put(k, new Response(String(n))); }
  return n;
}
async function fetchChecked(f, strict) {
  const want = FILE_SHA[f];
  let r = null;
  for (let i = 0; i < 4; i++) {
    const q = 'v=' + BUILD_HASH + (i ? '&r=' + Date.now().toString(36) + i : '');
    r = await fetch(new Request(f + (f.includes('?') ? '&' : '?') + q, { cache: 'reload' }));
    if (!r.ok) throw new Error('precache ' + f + ' ' + r.status);
    if (!want || await sha16(await r.clone().arrayBuffer()) === want) return r;
    if (i < 3) await new Promise((res) => setTimeout(res, 1000 * (i + 1)));
  }
  // Đã hủy cài 3 lần vì cùng lý do (có thể máy chủ trang đổi nội dung tệp): cài luôn để máy không kẹt mãi ở bản cũ
  if (!strict) return r;
  throw new Error('stale ' + f);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const strict = (await failCount(false)) < 3;
    const got = await Promise.all(FILES.map(async (f) => [f, await fetchChecked(f, strict)]));
    const c = await caches.open(SHELL);
    await Promise.all(got.map(([f, r]) => c.put(new Request(f), r)));
    await self.skipWaiting();
  })().catch(async (err) => { await caches.delete(SHELL); await failCount(true); throw err; }));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => (k.startsWith(PREFIX) && k !== SHELL) || k === NS + '-swfail').map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // không chặn script.google.com, Drive
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('index.html', { cacheName: SHELL }).then((hit) => hit || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { cacheName: SHELL, ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
