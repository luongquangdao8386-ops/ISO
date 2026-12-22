// Mở mọi màn bằng từng vai trò (dữ liệu tests/world.mjs), kiểm chữ lạ (undefined, NaN, khóa nhãn), tràn ngang, lỗi console, phản hồi FORBIDDEN;
// có CLICK=1 thì bấm LẦN LƯỢT từng nút của màn, hộp thoại thì bấm nút chính (nhập PIN khi được hỏi).
//   node tools/review/clickall.mjs <kết quả.json>     WHO=SX3,TK2  DEV=iphone,web  ROUTES=/capa  CLICK=1  SHOT=<thư mục>
import fs from 'node:fs';
import path from 'node:path';
import { openApp } from '../../tests/ui/harness.mjs';
import { world, WHO, NOW } from '../../tests/world.mjs';

const OUT = process.argv[2];
const LABELS = new Set(Object.keys(JSON.parse(fs.readFileSync(new URL('../../i18n/labels.json', import.meta.url), 'utf8'))));
const DEVS = { web: [1440, 900, false], iphone: [390, 844, true], se: [320, 568, true] };
export function routes(w) {
  const { id } = w; const q = w.item('BM-SX-02-01');
  return ['/', '/menu', '/catalog', '/catalog?std=ISO9001&cl=8.7', '/item/new', `/item/${id.item}`, `/item/${id.item}/edit`, `/item/${w.item('BM-CĐ-04-03').item_id}`, '/versions', `/version/new/${w.item('BM-CL-01-01').item_id}`,
    `/version/${id.verOld}`, `/version/${id.verCur}`, `/version/${id.verReview}`, `/version/${id.verApproved}`, `/version/${id.verReturned}`, `/version/${id.verDraft}`, '/records', '/record/new', `/record/new?item=${id.item}`, `/record/${id.rec}`, `/record/${id.recBack}`,
    '/ready', '/coverage', '/coverage?std=BRC', '/requests', '/request/new', `/request/${id.reqWait}`, `/request/${id.reqOk}`, `/request/${id.reqNo}`, `/request/${id.reqNew}`, '/dist', `/dist/new/${id.item}`, '/labels', '/templates', '/templates/upload',
    '/capa', '/capa/new', '/capa/new?source=COMPLAINT', `/capa/${id.capa}`, `/capa/${id.capa}/edit`, `/capa/${id.capaVerify}`, `/capa/${id.capaClosed}`, `/capa/${id.complaint}`, `/capa/${id.scar}`, `/capa/${id.capaCancelled}`,
    '/ncr', '/ncr/new', `/ncr/${id.ncrOpen}`, `/ncr/${id.ncrOpen}/edit`, `/ncr/${id.ncrDecided}`, `/ncr/${id.ncrClosed}`, '/audits', '/audits/program/new', `/audits/program/${id.prog27}/edit`, `/audits/program/${id.prog}/edit`,
    `/audit/new?program=${id.prog27}`, `/audit/${id.audit}`, `/audit/${id.audit}/edit`, `/audit/${id.auditDone}`, `/audit/${id.auditPlan}`, `/audit/${id.auditPlan}/edit`, '/mreview', '/mreview/new', `/mreview/${id.mrHeld}`, `/mreview/${id.mrHeld}/edit`, `/mreview/${id.mrDraft}`, `/mreview/${id.mrDraft}/edit`,
    '/reports', '/reports?kind=CAPA', '/reports?kind=RECORDS', '/excel', `/excel/batch/${id.batch}`, '/links', '/account', '/account/drafts', '/admin/users', '/admin/depts', '/admin/status', '/admin/report-logo', '/admin/backgrounds', '/admin/backup', '/admin/audit', '/admin/sample', '/admin/mail', '/admin/reset',
    `/f/${q.qr_key}?r=01`, `/f/${q.qr_key}?r=03`];
}
const SKIP_CLICK = /^\/admin\/(reset|sample|backup)|^\/f\/|^\/$|^\/menu/;
const SKIP_BTN = /Đăng xuất|Xóa sạch|Tải lại|Quay lại|Đóng|In ·|Chụp/;
const findings = [];
const add = (o) => findings.push(o);

async function run(code, device) {
  const u = WHO[code];
  const w = world();
  let ctx = '(đăng nhập)';
  const post = w.env.post.bind(w.env);
  w.env.post = (req) => {
    const r = post(req);
    if (r && ['FORBIDDEN', 'INTERNAL_ERROR', 'FEATURE_NOT_ENABLED'].includes(r.code)) add({ code, device, ctx, kind: r.code, msg: req.action + (req.payload && req.payload.op ? ' ' + req.payload.op.action : '') });
    return r;
  };
  const [vw, vh, mobile] = DEVS[device];
  const app = await openApp({ env: w.env, now: NOW, viewport: { width: vw, height: vh }, mobile });
  const { page } = app;
  await page.addInitScript(() => { window.print = () => {}; });
  let lastErr = 0; let clicks = 0;
  const pinModal = async () => {
    for (let k = 0; k < 4; k++) {
      await page.waitForTimeout(120);
      const pin = await page.$('.modal .pin-input');
      if (pin) { await pin.fill(u.pin); await page.locator('.modal:has(.pin-input) .btn.primary').first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(250); continue; }
      const b = await page.$('.modal .btn.primary:not([disabled]), .modal .btn.danger:not([disabled])');
      if (!b) break;
      await b.click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(200);
    }
    for (let k = 0; k < 3 && await page.$('.modal'); k++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); }
  };
  const go = async (r) => {
    ctx = r + ' (mở màn)';
    await page.evaluate((h) => { const a = document.createElement('a'); a.href = h; document.body.appendChild(a); location.hash = '#/__x' + Math.random(); setTimeout(() => { a.click(); a.remove(); }, 30); }, '#' + r);
    await page.waitForTimeout(80);
    await page.waitForFunction(() => { const v = document.querySelector('.view-page:last-child'); return v && !v.querySelector('.spinner') && v.textContent.trim().length > 0; }, null, { timeout: 6000 }).catch(() => add({ code, device, ctx, kind: 'TIMEOUT', msg: '' }));
    await page.waitForTimeout(120);
  };
  const look = async (kindOnly) => {
    const info = await page.evaluate(() => {
      const v = document.querySelector('.view-page:last-child') || document.body; const vw2 = window.innerWidth;
      const bad = [...v.querySelectorAll('*')].filter((el) => { if (el.closest('.table-wrap, .chips, .tabs-bar, .modal, .rec-grid, [class*="scroll"], [class*="wrap"]')) return false; const rc = el.getBoundingClientRect(); return rc.width > 0 && rc.right > vw2 + 1; });
      return { text: v.innerText, page: document.documentElement.scrollWidth > vw2 + 1, over: bad.slice(0, 3).map((el) => el.tagName + '.' + el.className) };
    });
    const t = info.text.replace(/\s+/g, ' ');
    const m = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b|Invalid Date|INTERNAL_ERROR|\{[A-Z]{1,2}\}/.exec(t);
    if (m) add({ code, device, ctx, kind: 'TEXT', msg: t.slice(Math.max(0, m.index - 60), m.index + 60) });
    const raw = (t.match(/\b[a-z][a-z0-9_]*\.[a-zA-Z0-9_.]+\b/g) || []).filter((k) => LABELS.has(k));
    if (raw.length) add({ code, device, ctx, kind: 'RAW_KEY', msg: raw.join(', ') });
    if (!kindOnly && mobile && (info.page || info.over.length)) add({ code, device, ctx, kind: 'OVERFLOW', msg: (info.page ? 'cả trang · ' : '') + info.over.join(' | ') });
    app.consoleErrors.slice(lastErr).forEach((e) => add({ code, device, ctx, kind: 'CONSOLE', msg: e.slice(0, 260) }));
    lastErr = app.consoleErrors.length;
  };
  try {
    await page.fill('#emp', code); await page.fill('#pin', u.pin); await page.click('#login-btn');
    await page.waitForSelector('.grid9', { timeout: 20000 });
    const only = process.env.ROUTES ? process.env.ROUTES.split(',') : null;
    for (const r of routes(w).filter((x) => !only || only.some((o) => x.startsWith(o)))) {
      await go(r);
      await look();
      if (process.env.SHOT) await page.screenshot({ path: path.join(process.env.SHOT, `${code}-${device}-${r.replace(/[0-9a-f-]{30,}/g, 'id').replace(/[^a-z0-9]+/gi, '_').slice(0, 50)}.png`), fullPage: true });
      if (process.env.CLICK !== '1' || SKIP_CLICK.test(r)) continue;
      const list = () => page.evaluate(() => [...document.querySelectorAll('.view-page:last-child button')].filter((b) => !b.disabled && b.offsetParent !== null && !b.closest('.chips, .tabs-bar, .seg')).length);
      const n = Math.min(await list(), 25);
      for (let i = 0; i < n; i++) {
        if (i) await go(r);
        const label = await page.evaluate((k) => {
          const b = [...document.querySelectorAll('.view-page:last-child button')].filter((x) => !x.disabled && x.offsetParent !== null && !x.closest('.chips, .tabs-bar, .seg'))[k];
          if (!b) return null;
          b.setAttribute('data-click-me', '1');
          return (b.id ? '#' + b.id + ' ' : '') + (b.textContent || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 50);
        }, i);
        if (!label || SKIP_BTN.test(label)) continue;
        ctx = `${r} [${label}]`; clicks++;
        await page.click('[data-click-me="1"]', { timeout: 1200 }).catch(() => {});
        await pinModal();
        await look(true);
      }
    }
  } catch (e) { add({ code, device, ctx, kind: 'CRASH', msg: String(e).slice(0, 300) }); } finally { await app.close(); }
  return clicks;
}
for (const code of (process.env.WHO || Object.keys(WHO).join(',')).split(',')) {
  for (const d of (process.env.DEV || 'iphone,web').split(',')) {
    const t0 = Date.now(); const n0 = findings.length;
    const n = await run(code, d);
    console.log(code, d, n, 'lần bấm', Math.round((Date.now() - t0) / 1000) + 's', 'phát hiện', findings.length - n0);
  }
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(findings, null, 1));
const by = {};
findings.forEach((f) => { const k = `${f.kind} ${f.msg.slice(0, 90)} @ ${f.ctx.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>')}`; (by[k] = by[k] || new Set()).add(f.code + '/' + f.device); });
Object.entries(by).forEach(([k, v]) => console.log([...v].join(','), k));
