// Ảnh nền màn đăng nhập / trang chủ (33_bg.js, anh yêu cầu 12/11/2026): Quản trị (cấp 4, PIN) tải ảnh lên hoặc dùng lại ảnh mặc định;
// mọi người đã đăng nhập lấy ảnh (bg.get); cài đặt bg_<ô>_rev gửi xuống app, ID tệp không gửi; tệp cũ vào thùng rác; nhật ký; Trạng thái hệ
// thống; không sửa tay ở Cấu hình. d4.16: ô LOGIN_VIDEO (video nền MP4 + ảnh tĩnh cảnh đầu).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshServer, ownerClient, userClient, fakeJpegB64, fakePngB64, OWNER_PIN } from '../helpers.mjs';

const NOW = '2026-11-12T08:00:00+07:00';
const fields = (r) => (r.errors || []).map((e) => e.field + ':' + e.code).sort();

test('ảnh nền: quyền + PIN, kiểm tệp, lưu / lấy / thay / dùng lại ảnh mặc định; cài đặt gửi xuống app; nhật ký; Trạng thái hệ thống', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  const g = env.g;
  const tk = userClient(env, 'TK2', 2, '583920', { secretary: true });
  const viewer = userClient(env, 'XEM1', 1, '583921', { depts: 'CĐ' });
  const jpg = fakeJpegB64(5000);
  // Chưa có ảnh riêng
  let r = viewer.call('bg.get', { slot: 'LOGIN' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data, { slot: 'LOGIN', rev: '' });
  assert.deepEqual(fields(viewer.call('bg.get', { slot: 'XX' })), ['slot:INVALID_VALUE']);
  // Thư ký ISO cấp 2 không thay được; Quản trị chưa nhập PIN → hỏi PIN
  assert.equal(tk.write('bg.set', { slot: 'LOGIN', content_b64: jpg, mime_type: 'image/jpeg' }).code, 'FORBIDDEN');
  assert.equal(owner.write('bg.set', { slot: 'LOGIN', content_b64: jpg, mime_type: 'image/jpeg' }).code, 'REAUTH_REQUIRED');
  assert.equal(owner.pin(OWNER_PIN).ok, true);
  // Kiểm tệp: loại, nội dung không đúng loại, quá 2 MB
  assert.deepEqual(fields(owner.write('bg.set', { slot: 'LOGIN', content_b64: jpg, mime_type: 'image/gif' })), ['mime_type:FILE_TYPE']);
  assert.deepEqual(fields(owner.write('bg.set', { slot: 'LOGIN', content_b64: fakePngB64(), mime_type: 'image/jpeg' })), ['mime_type:FILE_TYPE']);
  assert.deepEqual(fields(owner.write('bg.set', { slot: 'LOGIN', content_b64: fakeJpegB64(2 * 1048576 + 10), mime_type: 'image/jpeg' })), ['content_b64:FILE_TOO_LARGE']);
  assert.deepEqual(fields(owner.write('bg.set', { slot: 'HOMEPAGE', content_b64: jpg, mime_type: 'image/jpeg' })), ['slot:INVALID_VALUE']);
  // Lưu ảnh màn đăng nhập
  const rev0 = Number(g.stateGet_(g.readState_(), 'settings_rev', 0));
  r = owner.write('bg.set', { slot: 'LOGIN', content_b64: jpg, mime_type: 'image/jpeg' });
  assert.equal(r.ok, true, JSON.stringify(r));
  const rev1 = r.data.rev;
  assert.equal(rev1.length, 16);
  g.dbReset_();
  assert.ok(Number(g.stateGet_(g.readState_(), 'settings_rev', 0)) > rev0, 'app tải lại cài đặt');
  const id1 = g.setting_('bg_login_file_id');
  assert.ok(id1);
  // Người dùng cấp 1 lấy được ảnh; cài đặt gửi xuống app có rev, không có ID tệp
  r = viewer.call('bg.get', { slot: 'LOGIN' });
  assert.equal(r.data.rev, rev1);
  assert.equal(r.data.mime_type, 'image/jpeg');
  assert.equal(r.data.content_b64, jpg);
  const st = viewer.call('sync.bootstrap', {}).data.settings;
  assert.equal(st.bg_login_rev, rev1);
  assert.equal(st.bg_home_rev, '');
  assert.ok(!('bg_login_file_id' in st));
  // Cùng ảnh: không tạo tệp mới
  r = owner.write('bg.set', { slot: 'LOGIN', content_b64: jpg, mime_type: 'image/jpeg' });
  assert.equal(r.data.rev, rev1);
  g.dbReset_();
  assert.equal(g.setting_('bg_login_file_id'), id1);
  // Thay ảnh khác: tệp cũ vào thùng rác
  r = owner.write('bg.set', { slot: 'LOGIN', content_b64: fakeJpegB64(7000), mime_type: 'image/jpeg' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.notEqual(r.data.rev, rev1);
  assert.equal(env.drive.getFileById(id1).isTrashed(), true);
  // Ảnh trang chủ riêng; Trạng thái hệ thống
  assert.equal(owner.write('bg.set', { slot: 'HOME', content_b64: fakeJpegB64(6000), mime_type: 'image/jpeg' }).ok, true);
  let h = owner.call('system.status', {}).data.checks.find((x) => x.key === 'bg');
  assert.equal(h.value, 'Đăng nhập: ảnh riêng · Trang chủ: ảnh riêng');
  // Dùng lại ảnh mặc định
  const id2 = (g.dbReset_(), g.setting_('bg_login_file_id'));
  r = owner.write('bg.set', { slot: 'LOGIN', remove: true });
  assert.deepEqual(r.data, { slot: 'LOGIN', rev: '' });
  assert.equal(env.drive.getFileById(id2).isTrashed(), true);
  assert.deepEqual(viewer.call('bg.get', { slot: 'LOGIN' }).data, { slot: 'LOGIN', rev: '' });
  assert.equal(viewer.call('sync.bootstrap', {}).data.settings.bg_login_rev, '');
  h = owner.call('system.status', {}).data.checks.find((x) => x.key === 'bg');
  assert.equal(h.value, 'Đăng nhập: ảnh mặc định · Trang chủ: ảnh riêng');
  // Bỏ lần nữa: không ghi gì
  assert.equal(owner.write('bg.set', { slot: 'LOGIN', remove: true }).ok, true);
  // Nhật ký: 4 lần đổi (lưu, thay, trang chủ, bỏ); Cấu hình không sửa tay
  g.dbReset_();
  assert.equal(g.readRows_('AuditLogs').filter((l) => l.action === 'bg.set').length, 4);
  assert.deepEqual(fields(owner.write('settings.edit', { changes: { bg_home_rev: 'abc' } })), ['bg_home_rev:INVALID_VALUE']);
});

test('máy chủ đang ở bản 3b (Settings chưa có dòng bg_*): dán Code.gs mới, chưa chạy migrateSchema vẫn thay ảnh được; migrateSchema thêm dòng cài đặt, nhật ký "Thêm: không có"', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  const g = env.g;
  g.dbReset_();
  const rows = g.readRows_('Settings').filter((r) => /^bg_/.test(r.setting_key)).map((r) => r.__row).sort((a, b) => b - a);
  assert.equal(rows.length, 7);
  rows.forEach((n) => g.sh_('Settings').deleteRow(n));
  g.cache_().remove('cfg:settings');
  g.dbReset_();
  assert.equal(g.readRows_('Settings').filter((r) => /^bg_/.test(r.setting_key)).length, 0);
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.bg_login_rev, '', 'mặc định khi chưa có dòng');
  assert.equal(owner.pin(OWNER_PIN).ok, true);
  const r = owner.write('bg.set', { slot: 'HOME', content_b64: fakeJpegB64(4000), mime_type: 'image/jpeg' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(owner.call('sync.bootstrap', {}).data.settings.bg_home_rev, r.data.rev);
  env.logs.length = 0;
  g.migrateSchema();
  assert.ok(env.logs.some((l) => l === 'migrateSchema xong. Thêm: không có. schema_version=1.0.14'), env.logs.join('\n'));
  g.dbReset_();
  assert.equal(g.readRows_('Settings').filter((x) => /^bg_/.test(x.setting_key)).length, 7);
  assert.equal(g.setting_('bg_home_rev'), r.data.rev, 'migrateSchema không ghi đè ảnh đã đặt');
});

/** Tệp giả có đầu MP4 (hộp ftyp) đủ cho phần kiểm loại của máy chủ */
function fakeMp4B64(n, fill = 7) {
  const b = Buffer.alloc(n, fill);
  Buffer.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6F, 0x6D]).copy(b, 0);
  return b.toString('base64');
}

test('d4.16 video nền: MP4 + ảnh tĩnh, giữ riêng tư; kiểm tệp; thay / bỏ; tệp cũ vào thùng rác; đứt giữa lúc ghi; không đụng ảnh màn đăng nhập', () => {
  const env = freshServer({ now: NOW });
  const owner = ownerClient(env);
  const g = env.g;
  const tk = userClient(env, 'TK2', 2, '583920', { secretary: true });
  const viewer = userClient(env, 'XEM1', 1, '583921', { depts: 'CĐ' });
  const V = 'LOGIN_VIDEO', mp4 = fakeMp4B64(60000), po = fakeJpegB64(4000);
  const setting = (k) => { g.dbReset_(); return g.setting_(k); };
  const file = (id) => env.drive._files.get(id);
  const put = (c, p) => c.write('bg.set', { slot: V, content_b64: mp4, mime_type: 'video/mp4', poster_b64: po, ...p });
  const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  const health = () => ok(owner.call('system.status', {})).data.checks.find((x) => x.key === 'bg');
  assert.deepEqual(ok(viewer.call('bg.get', { slot: V })).data, { slot: V, rev: '' });
  // Quyền, PIN
  assert.equal(put(tk, {}).code, 'FORBIDDEN');
  assert.equal(put(owner, {}).code, 'REAUTH_REQUIRED');
  ok(owner.pin(OWNER_PIN));
  // Kiểm tệp
  assert.deepEqual(fields(put(owner, { mime_type: 'video/quicktime' })), ['mime_type:FILE_TYPE']);
  assert.deepEqual(fields(put(owner, { content_b64: po })), ['mime_type:FILE_TYPE'], 'nội dung không phải MP4');
  assert.deepEqual(fields(put(owner, { poster_b64: '' })), ['poster_b64:REQUIRED']);
  assert.deepEqual(fields(put(owner, { poster_b64: mp4 })), ['poster_b64:FILE_TYPE']);
  assert.deepEqual(fields(put(owner, { content_b64: fakeMp4B64(3 * 1048576 + 10) })), ['content_b64:FILE_TOO_LARGE']);
  // Ô ảnh không nhận video
  assert.deepEqual(fields(owner.write('bg.set', { slot: 'LOGIN', content_b64: mp4, mime_type: 'video/mp4' })), ['mime_type:FILE_TYPE']);
  assert.equal(setting('bg_login_video_rev'), '', 'lỗi thì chưa ghi gì');
  // Đang có ảnh riêng màn đăng nhập, thêm video: hai thứ độc lập
  const imgRev = ok(owner.write('bg.set', { slot: 'LOGIN', content_b64: fakeJpegB64(5000), mime_type: 'image/jpeg' })).data.rev;
  const rev1 = ok(put(owner, {})).data.rev;
  assert.match(rev1, /^[A-Za-z0-9_-]{16}$/);
  const vid = setting('bg_login_video_file_id'), pid = setting('bg_login_video_poster_id');
  for (const [id, name] of [[vid, 'bg_login_video.mp4'], [pid, 'bg_login_video_poster.jpg']]) {
    assert.ok(file(id) && !file(id).trashed);
    assert.equal(file(id).name, name);
    assert.equal(file(id).access, 'PRIVATE', 'video riêng tư, không chia sẻ link');
  }
  assert.deepEqual(ok(viewer.call('bg.get', { slot: V })).data, { slot: V, rev: rev1, mime_type: 'video/mp4', content_b64: mp4, poster_b64: po });
  const st = ok(viewer.call('sync.bootstrap', {})).data.settings;
  assert.equal(st.bg_login_video_rev, rev1);
  assert.equal(st.bg_login_rev, imgRev);
  assert.ok(!('bg_login_video_file_id' in st) && !('bg_login_video_poster_id' in st), 'ID tệp Drive không gửi xuống app');
  assert.equal(health().value, 'Đăng nhập: ảnh riêng · Trang chủ: ảnh mặc định · Video đăng nhập: có');
  assert.equal(health().status, 'OK');
  // Cùng video: không tạo tệp mới
  const n = env.drive._files.size;
  assert.equal(ok(put(owner, {})).data.rev, rev1);
  assert.equal(env.drive._files.size, n);
  // Ghi cài đặt lỗi trước khi trỏ sang tệp mới: hai tệp mới vào thùng rác, video đang dùng còn nguyên
  const real = g.writeSetting_;
  g.writeSetting_ = () => { throw new Error('Service Spreadsheets failed'); };
  const before = new Set(env.drive._files.keys());
  assert.equal(put(owner, { content_b64: fakeMp4B64(40000, 5) }).ok, false);
  g.writeSetting_ = real;
  const added = [...env.drive._files.keys()].filter((id) => !before.has(id));
  assert.equal(added.length, 2);
  assert.ok(added.every((id) => file(id).trashed), 'không để tệp mồ côi');
  assert.equal(setting('bg_login_video_file_id'), vid);
  assert.equal(file(vid).trashed || file(pid).trashed, false);
  // Thay video khác: cả video lẫn ảnh tĩnh cũ vào thùng rác
  const rev2 = ok(put(owner, { content_b64: fakeMp4B64(50000, 3) })).data.rev;
  assert.notEqual(rev2, rev1);
  assert.equal(file(vid).trashed && file(pid).trashed, true);
  // Cấu hình không sửa tay
  assert.deepEqual(fields(owner.write('settings.edit', { changes: { bg_login_video_rev: 'abc' } })), ['bg_login_video_rev:INVALID_VALUE']);
  // Bỏ video: ảnh riêng màn đăng nhập còn nguyên
  const vid2 = setting('bg_login_video_file_id'), pid2 = setting('bg_login_video_poster_id');
  assert.deepEqual(ok(owner.write('bg.set', { slot: V, remove: true })).data, { slot: V, rev: '' });
  assert.equal(file(vid2).trashed && file(pid2).trashed, true);
  assert.deepEqual(['bg_login_video_file_id', 'bg_login_video_poster_id', 'bg_login_video_rev'].map(setting), ['', '', '']);
  assert.equal(ok(viewer.call('bg.get', { slot: 'LOGIN' })).data.rev, imgRev);
  // Tệp video trên Drive bị xóa tay: app về ảnh nền, Trạng thái hệ thống cảnh báo
  ok(put(owner, {}));
  file(setting('bg_login_video_file_id')).trashed = true;
  assert.deepEqual(ok(viewer.call('bg.get', { slot: V })).data, { slot: V, rev: '' });
  assert.equal(health().status, 'WARN');
  assert.match(health().value, /Video đăng nhập: có — tệp trên Drive đã mất/);
  g.dbReset_();
  assert.equal(g.readRows_('AuditLogs').filter((l) => l.action === 'bg.set' && l.entity_id === 'bg_login_video').length, 4);
});
