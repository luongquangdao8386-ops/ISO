// Chạy app tĩnh dưới /ISO/ và /ISO-thu/ (giống GitHub Pages) + chặn request tới /exec bằng máy chủ giả lập (Code.gs chạy trong Node)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { freshServer } from '../helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
export const EXEC = 'https://script.google.com/macros/s/TESTONLY_fake_iso_deployment_id_0/exec';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

function configJs(transform) {
  const out = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8').replace(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/g, EXEC);
  return transform ? transform('config.js', out) : out;
}

/** transform(tệp, src) → nội dung: giả lập trang đang phát hành bản khác (config.js, sw.js, js/*) */
export function startStatic({ transform = null } = {}) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      const site = /^\/(ISO|ISO-thu)\//.exec(u.pathname);
      if (!site) { res.writeHead(404); res.end(); return; }
      let p = decodeURIComponent(u.pathname.slice(site[0].length)) || 'index.html';
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      // config.js trỏ tới /exec thật: trong test thay bằng link giả để mọi request đi vào máy chủ giả lập
      if (p === 'config.js') {
        res.end(configJs(transform));
        return;
      }
      // sw.js kiểm mã băm từng tệp vỏ app: config.js đã thay link giả thì mã băm cũng thay theo
      if (p === 'sw.js') {
        const sha = crypto.createHash('sha256').update(configJs(transform)).digest('hex').slice(0, 16);
        const src = fs.readFileSync(f, 'utf8').replace(/"config\.js":"[0-9a-f]+"/, `"config.js":"${sha}"`);
        res.end(transform ? transform(p, src) : src);
        return;
      }
      if (transform && /\.js$/.test(p)) { res.end(transform(p, fs.readFileSync(f, 'utf8'))); return; }
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, origin: `http://127.0.0.1:${srv.address().port}` }));
  });
}

/**
 * Mở trình duyệt; mọi POST tới EXEC đi vào máy chủ giả lập `env`.
 * now: giờ cố định (ISO) cho đồng hồ trình duyệt — đặt cùng giờ với máy chủ giả (freshServer({now})).
 * site: 'ISO-thu' (mặc định) hoặc 'ISO'. offline(): chặn mạng tới máy chủ. delays: {action: ms} giả lập máy chủ chậm.
 * fault(req, n): 'AS_GET' = POST bị chuyển thành GET trên đường đi (máy chủ không chạy doPost); 'EXEC_THEN_AS_GET' = máy chủ đã chạy doPost
 * nhưng phản hồi mất ở chặng chuyển hướng; n là số thứ tự request của action đó. sw: bật Service Worker thật.
 */
export async function openApp({ env = freshServer(), viewport = { width: 390, height: 844 }, mobile = true, site = 'ISO-thu', now = null, hash = '', delays = {}, fault = null, sw = false, transform = null } = {}) {
  const { srv, origin } = await startStatic({ transform });
  const base = `${origin}/${site}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile,
    userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' : undefined,
    serviceWorkers: sw ? 'allow' : 'block'
  });
  if (now) await context.clock.setFixedTime(new Date(now));
  const calls = [];
  const state = { down: false };
  await context.route('https://lh3.googleusercontent.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG_1X1, 'base64') }));
  await context.route('https://drive.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG_1X1, 'base64') }));
  await context.route(EXEC + '**', async (route) => {
    if (state.down) { await route.abort('internetdisconnected'); return; }
    const req = route.request();
    let body;
    if (req.method() === 'GET') body = JSON.stringify(env.get({}));
    else {
      const parsed = JSON.parse(req.postData() || '{}');
      calls.push(parsed.action);
      env.g.dbReset_();
      const f = fault ? fault(parsed, calls.filter((a) => a === parsed.action).length) : null;
      if (f === 'AS_GET') body = JSON.stringify(env.get({}));
      else if (f === 'EXEC_THEN_AS_GET') { env.post(parsed); body = JSON.stringify(env.get({})); }
      else body = JSON.stringify(env.post(parsed));
      // Giả lập máy chủ Apps Script chậm cho một action (ms)
      if (delays[parsed.action]) await new Promise((r) => setTimeout(r, delays[parsed.action]));
    }
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });
  const ns = site.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  await context.addInitScript(([k, exec]) => { try { localStorage.setItem(k, exec); } catch (e) { /* bỏ qua */ } }, [ns + '.exec_url', EXEC]);
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.goto(base + hash);
  return {
    env, page, context, browser, base, calls, consoleErrors,
    /** Mất mạng: request tới máy chủ lỗi và trình duyệt báo offline */
    async offline(on = true) { state.down = on; await context.setOffline(on); },
    /** Máy chủ không trả lời (mất mạng tới Google) nhưng trang tĩnh vẫn tải được — như app mở từ cache khi không có mạng */
    serverDown(on = true) { state.down = on; },
    async close() { await browser.close(); srv.close(); }
  };
}

export const SHOTS = path.join(ROOT, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

/** Bấm mục menu trái (25/11/2026: menu theo nhóm — mở nhóm nếu đang đóng) */
export async function sideClick(page, key) {
  await page.evaluate((k) => {
    const a = document.querySelector(`.side .side-item[data-nav="${k}"]`);
    const g = a && a.closest('.side-grp');
    if (g && !g.classList.contains('open')) g.querySelector('.side-grp-h').click();
  }, key);
  await page.click(`.side .side-item[data-nav="${key}"]`);
}
/** Bấm ô chức năng: có ở Trang chủ thì bấm luôn, không thì qua ô "Tất cả chức năng" */
export async function tileClick(page, href) {
  const sel = `.grid9 .tile[href="#${href}"]`;
  if (!(await page.locator(sel).count())) {
    await page.click('.grid9 .tile[href="#/menu"]');
    await page.waitForSelector('.menu-all');
  }
  await page.click(sel);
}
