# Lộ trình rà soát lỗi app ISO (lập 22/12/2026, trên bản 1.0.0-d4.8)

Rà lần lượt 7 phiên trong cùng một cuộc trò chuyện, xong phiên này sang ngay phiên kế tiếp. Bị dừng giữa chừng thì mở lại cuộc trò chuyện (hoặc phiên mới, kho `ISO`) và nhắn: **Làm tiếp lộ trình rà soát ISO từ chỗ đang dở**.

## Hiện trạng ngày 22/12/2026 (mốc trước khi rà)
- `npm run check`: 121 test máy chủ, quét bí mật đều đạt.
- `npm run test:ui`: đang chạy lấy mốc.
- App M&E và Checksheet dùng chung phần lõi và đã rà xong (M&E d4.56–d4.62, Checksheet d1.46–d1.54): lỗi lõi tìm được bên đó phải dựng lại trên ISO rồi mới sửa.

## Bảng theo dõi
| Phiên | Nội dung | Trạng thái | Kết quả |
| --- | --- | --- | --- |
| Mốc | Chạy toàn bộ test trên d4.8 | Đang làm | 121/121 máy chủ |
| 1 | Lưu dữ liệu, đồng bộ, mất mạng, ghi trùng | Đang làm | |
| 2 | Danh mục, nhập/xuất Excel, phiên bản và ban hành, Kho tệp mẫu | Chưa | |
| 3 | Nộp hồ sơ, kỳ đúng hạn/quá hạn, đọc M&E và Checksheet, Kiểm tra ISO | Chưa | |
| 4 | Đề nghị tài liệu, phân phối/thu hồi, tem QR, khắc phục, khiếu nại, SCAR, sản phẩm không phù hợp | Chưa | |
| 5 | Đánh giá nội bộ, xem xét lãnh đạo, phủ điều khoản, báo cáo, bản in | Chưa | |
| 6 | Đăng nhập, quyền, phạm vi bộ phận, bảo mật, Gmail nhắc hạn | Chưa | |
| 7 | Sao lưu, thử khôi phục, xóa sạch dữ liệu (chỉ giả lập), tốc độ, tổng kết | Chưa | |

## Tệp của từng phiên
1. **Lưu và đồng bộ** — máy chủ `00 01 02 03 04 05 08 09 12 13`; app `core sync app main router form media files dict`, `pages/drafts`, `sw.js`, `index.html`, `config.js`.
2. **Danh mục, Excel, phiên bản, Kho tệp mẫu** — máy chủ `11 14 16 31 39`; app `data xlsx catalog-xlsx tplx pending`, `pages/catalog item excel version tpl`.
3. **Hồ sơ, Kiểm tra ISO** — máy chủ `10 17 18`; app `periods readyx`, `pages/records ready links`.
4. **Đề nghị, phân phối, tem, khắc phục, NC** — máy chủ `29 30 32 34`; app `qr scan qr-worker`, `pages/docreq dist labels capa ncr`.
5. **Đánh giá, lãnh đạo, phủ, báo cáo** — máy chủ `27 28 35 36 37`; app `coverage report-logo report-xlsx`, `pages/audits mreview coverage reports`.
6. **Đăng nhập, quyền, bảo mật, Gmail** — máy chủ `06 07 19 20 25 33`; app `auth bg early`, `pages/account admin mail bg`.
7. **Sao lưu, khôi phục, xóa sạch, tốc độ, tổng kết** — máy chủ `15 21 23 24 26 38`, `SaoLuuPhu.gs`; app `shell ui`, `pages/home sysreset soon`, css, nhãn; dọn tài liệu.

## Cách làm (dành cho Claude)
- Đọc hết tệp của phiên. Nghi vấn nào cũng dựng test hỏng trước rồi mới sửa; sửa kèm test.
- Không thêm tính năng, không đổi bố cục, **không đổi dạng dữ liệu đọc từ M&E và Checksheet**, không sửa hai kho đó.
- Việc phải đổi cách dùng app → ghi vào "Chờ anh quyết", bỏ qua, làm tiếp.
- Xong một nhóm lỗi, test đạt thì đẩy ngay nhánh làm việc. Không đẩy `main`, không phát hành khi chưa có câu "phát hành ISO".
- Kho công khai: không ghi link /exec, khóa, PIN, email, tên người.
- Không gửi thẻ skill, không nhắc lưu skill. Điều gì mới thì ghi vào tệp này.

## Lỗi đã sửa

## Chờ anh quyết

## Ghi chú cho phiên sau
