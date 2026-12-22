// d4.12 (Rà soát – phiên 4) phần máy chủ: N1 báo cáo sản phẩm không phù hợp khi phiếu khắc phục đã bị hủy
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, uuid, OWNER_PIN } from '../helpers.mjs';

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const row = (env, sheet, key, id) => { env.g.dbReset_(); return JSON.parse(JSON.stringify(env.rows(sheet).find((x) => x[key] === id))); };

test('N1 phiếu NC cần khắc phục mà phiếu khắc phục đã hủy: sổ và phiếu in báo chưa có, như trên màn (không in mã phiếu đã hủy như còn hiệu lực)', () => {
  const env = freshServer({ now: '2026-11-12T09:00:00+07:00' });
  const c = ownerClient(env);
  c.pin(OWNER_PIN);
  env.g.dbReset_();
  env.g.seedSample_('SYSTEM');
  env.g.dbReset_();
  const id = uuid(), kp = uuid();
  ok(c.write('ncr.save', { ncr_id: id, stage: 'PROCESS', dept_code: 'CĐ', found_date: '2026-11-12', product_text: 'Túi 200 g', qty_text: '500 tờ', problem_vi: 'Lệch màu' }));
  ok(c.write('ncr.decide', { ncr_id: id, lines: [{ d: 'REWORK', qty: '500 tờ' }], need_capa: 'YES' }, { expected_version: row(env, 'Ncrs', 'ncr_id', id).record_version }));
  ok(c.write('capa.save', { capa_id: kp, ncr_id: id, dept_code: 'CĐ', found_date: '2026-11-12', due_date: '2026-12-12', problem_vi: 'Lệch màu' }));
  const code = row(env, 'Capas', 'capa_id', kp).code;
  const sheet = () => JSON.stringify(ok(c.call('report.run', { kind: 'NCR', filters: { year: 2026, state: 'ALL', dept: '' } })).data);
  const one = () => JSON.stringify(ok(c.call('report.run', { kind: 'NCR', filters: { ncr_id: id, form: 'NCR' } })).data);
  assert.ok(sheet().includes(code) && one().includes(code));
  ok(c.write('capa.cancel', { capa_id: kp, reason: 'Lập nhầm bộ phận' }, { expected_version: row(env, 'Capas', 'capa_id', kp).record_version }));
  const miss = env.g.lab_('ncr.capa_missing');
  for (const s of [sheet(), one()]) {
    assert.ok(!s.includes(code), 'không in mã phiếu đã hủy');
    assert.ok(s.includes(miss), 'báo chưa có phiếu khắc phục');
  }
});
