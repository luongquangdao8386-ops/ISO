# Lộ trình rà soát lỗi app ISO (lập 22/12/2026, trên bản 1.0.0-d4.8)

Rà lần lượt 7 phiên trong cùng một cuộc trò chuyện, xong phiên này sang ngay phiên kế tiếp. Bị dừng giữa chừng thì mở lại cuộc trò chuyện (hoặc phiên mới, kho `ISO`) và nhắn: **Làm tiếp lộ trình rà soát ISO từ chỗ đang dở**.

## Hiện trạng ngày 22/12/2026 (mốc trước khi rà)
- `npm run check`: 121 test máy chủ, quét bí mật đều đạt.
- `npm run test:ui`: 58 test đạt (234 giây).
- App M&E và Checksheet dùng chung phần lõi và đã rà xong (M&E d4.56–d4.62, Checksheet d1.46–d1.54): lỗi lõi tìm được bên đó phải dựng lại trên ISO rồi mới sửa.

## Bảng theo dõi
| Phiên | Nội dung | Trạng thái | Kết quả |
| --- | --- | --- | --- |
| Mốc | Chạy toàn bộ test trên d4.8 | Xong | 121/121 máy chủ, 58/58 giao diện |
| 1 | Lưu dữ liệu, đồng bộ, mất mạng, ghi trùng | Xong | Bản 1.0.0-d4.9: 25 test máy chủ, 19 test giao diện mới (audit1) |
| 2 | Danh mục, nhập/xuất Excel, phiên bản và ban hành, Kho tệp mẫu | Xong | Bản 1.0.0-d4.10: 13 test máy chủ, 9 test giao diện mới (audit2) |
| 3 | Nộp hồ sơ, kỳ đúng hạn/quá hạn, đọc M&E và Checksheet, Kiểm tra ISO | Xong | Bản 1.0.0-d4.11: 2 test máy chủ, 8 test giao diện mới (audit3) |
| 4 | Đề nghị tài liệu, phân phối/thu hồi, tem QR, khắc phục, khiếu nại, SCAR, sản phẩm không phù hợp | Xong | Bản 1.0.0-d4.12: 1 test máy chủ, 11 test giao diện mới (audit4) |
| 5 | Đánh giá nội bộ, xem xét lãnh đạo, phủ điều khoản, báo cáo, bản in | Xong | Bản 1.0.0-d4.13: 9 test máy chủ, 7 test giao diện mới (audit5) |
| 6 | Đăng nhập, quyền, phạm vi bộ phận, bảo mật, Gmail nhắc hạn | Xong | Bản 1.0.0-d4.14: 9 test máy chủ, 18 test giao diện mới (audit6) |
| 7 | Sao lưu, thử khôi phục, xóa sạch dữ liệu (chỉ giả lập), tốc độ, tổng kết | Đang làm | |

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

### Phiên 1 (d4.9) — test `tests/server/audit1.test.mjs` (S…), `tests/ui/audit1.test.mjs` (B…)
| Lỗi | Test |
| --- | --- |
| Google đứt giữa lượt ghi: thao tác kẹt mãi, báo "đã lưu" mà mất bản sửa, trùng mã hồ sơ, máy khác không nhận được dòng. Nay lưu ý định trước khi ghi, gửi lại thì ghi nốt; trigger ghi nốt thao tác dở quá 1 giờ | S1a–S1k, S4 |
| Ảnh hồ sơ, tệp mẫu, báo cáo, logo bị bỏ vào thùng rác khi đứt giữa lúc lưu rồi gửi lại | S2–S2d |
| Tải ban đầu trả trang rỗng mãi khi Google chậm; lấy thay đổi sót dòng khi có người đang ghi | S3a–S3d |
| Biểu chuyển bộ phận, giao việc cho người bộ phận khác: máy họ thiếu hồ sơ con có từ trước | S6a, S6b |
| Chữ trên 50 000 ký tự báo "lỗi máy chủ", nay chỉ đúng ô sai | S7 |
| Tên thao tác kiểu `constructor`; phiên bản app tối thiểu bỏ qua phần `-dX.Y` | S5, S5b |
| Một hồ sơ lỗi chặn cả hàng chờ; hồ sơ nhiều trang gửi thiếu trang khi máy hết chỗ; ảnh đi trước hồ sơ khi đồng hồ chỉnh lùi | B1, B6, B7 |
| Đọc bộ nhớ máy lỗi, tải lại đứt giữa chừng làm mất danh mục trên máy; hai lượt lấy thay đổi đè nhau | B2, B3, B3b, B10 |
| Mạng tốt lại mà app không tự gửi; đổi quyền thì màn đang mở giữ dữ liệu cũ; kẹt ở "hôm qua" sau nửa đêm | B4, B4b, B5, B7b |
| Mất phản hồi rồi bấm Lưu lại thành hai biểu, hai phiếu, hai tệp; mở lại app gửi hai lần | B8–B8c, B13 |
| Đổi người dùng giữa lượt gửi: hồ sơ gửi dưới tên người sau; xóa nháp để lại trang ảnh | B9, B11 |
| Đang chờ lưu mà sang màn khác: bị kéo về, mất chữ đang gõ | B12, B12b |
| Bản mới của app: chạy lẫn mã cũ với màn mới, tải lại lúc đang gõ, app để mở không lên bản mới | B14, B15, B16 |

### Phiên 2 (d4.10) — test `tests/server/audit2.test.mjs` (E, I, F…), `tests/ui/audit2.test.mjs` (B…)
| Lỗi | Test |
| --- | --- |
| Xuất Excel trên 600 biểu bị thiếu dòng khi nhập lại; ô Việt/Trung tách dòng nhầm; ngày lệch một ngày; ô Excel lỗi `#N/A` bị ghi thành chữ | E1–E7 |
| Nhập lô lớn bị cắt mất điều khoản; dòng thiếu mã biểu bị bỏ im lặng; tên nhóm đổi trong Excel không vào app | I1–I4 |
| Nhập Excel đè tình trạng ban hành của biểu đã quản lý bằng phiên bản trong app | E, I |
| Lô nhập ghi dở mà báo đã xong; mất phản hồi rồi bấm lại thành hai lô | B2, B3, B3b |
| Sửa một ô của biểu làm mất người phụ trách đã khóa tài khoản, nhóm, dòng chữ Trung của ô hai dòng | B1 |
| Chữ đang sửa ở phiên bản mất khi tải tệp; Gửi duyệt, Ban hành không lưu chữ vừa sửa | B4 |
| Bỏ lọc Danh mục còn sót bộ lọc điều khoản; Kho tệp mẫu báo lỗi cũ, bấm lại thành hai tệp | B5–B7 |
| Yêu cầu đồng bộ với số dòng lạ gây lỗi máy chủ | F2 |

### Phiên 3 (d4.11) — test `tests/server/audit3.test.mjs` (P…), `tests/ui/audit3.test.mjs` (B…)
| Lỗi | Test |
| --- | --- |
| App để mở qua nửa đêm: bảng kỳ, đầu cột, số quá hạn ở Trang chủ vẫn là của hôm qua | B1, B1b, B1c |
| Xoay iPad hoặc kéo cửa sổ khi đang ghi hồ sơ: mất ảnh, ghi chú | B2 |
| Nộp lại hồ sơ khi phát sinh bị trả: ngày cũ thành ngày hôm nay | B3 |
| Màn Kết nối: lưu app này thì xóa link, mã đang gõ của app kia | B4 |
| Chọn thêm ảnh khi lượt trước đang xử lý: mất trang; bấm Lưu khi ảnh chưa xong thì thiếu ảnh | B5 |
| Gợi ý khoảng ngày nộp bỏ qua hồ sơ đang chờ gửi, gợi ý lại ngày đã nộp | B6 |
| Hồ sơ phủ tới cuối tháng: "gần nhất" hiện ngày chưa tới | P2 |

Đã so tình trạng kỳ giữa máy chủ và app trên khoảng 900 ngày ngẫu nhiên (P1): khớp hết. Cửa đọc M&E, Checksheet: không thấy lỗi.

### Phiên 4 (d4.12) — test `tests/server/audit4.test.mjs` (N1), `tests/ui/audit4.test.mjs` (C…)
| Lỗi | Test |
| --- | --- |
| Lưu từ hộp thoại mà mất sóng, hoặc bỏ nhập PIN: mất hết chữ đã gõ (mọi hộp thoại: khắc phục, sản phẩm lỗi, đề nghị, phân phối, đánh giá…) | C1, C2, C3 |
| Người khác vừa sửa cùng hồ sơ: bấm Lưu mãi không được, phải bỏ hết chữ. Nay màn lên bản mới, giữ ô mình vừa sửa; ô cả hai cùng sửa thì giữ của họ và ghi chữ của mình ngay dưới | C4 (4 test), C7 |
| Đồng bộ về vẽ lại màn phiếu đề nghị, xóa chữ đang sửa | C5 |
| Đổi loại phiếu đề nghị qua lại thì mất chữ | C6 |
| Lý do gõ dở của việc này không được hiện sang việc khác | C8 |
| Phiếu, sổ sản phẩm không phù hợp in mã phiếu khắc phục đã hủy như còn hiệu lực | N1 |

Tệp mới `js/keep.js` giữ chữ gõ dở của hộp thoại trong bộ nhớ trang (30 phút, theo người dùng, không giữ hộp có ô PIN).
Biết mà chưa sửa: biểu đã đặt Không áp dụng, sửa thông tin biểu thì hạn thu hồi bản in tính lại từ ngày sửa (cần thêm cột ngày đặt ✕); bấm quay lại khi khung quét tem đang mở thì khung còn nằm trên màn mới (như M&E).

### Phiên 5 (d4.13) — test `tests/server/audit5.test.mjs` (I…), `tests/ui/audit5.test.mjs` (D…)
| Lỗi | Test |
| --- | --- |
| Đoàn đánh giá có người vừa bị khóa hoặc bỏ cờ: không sửa được gì của đợt, hoặc lưu xong người đó rơi khỏi đoàn | I1, D1 |
| Điều khoản đã ngừng còn trong danh sách Không áp dụng: không đánh dấu được điều khoản nào khác | I2 |
| Gửi báo cáo đánh giá đúng lúc người khác lưu câu hỏi: câu chưa đánh giá lọt vào đợt đã báo cáo | I3 |
| Xem xét lãnh đạo: một quyết định có người phụ trách đã khóa thì không thêm, sửa, bỏ được quyết định nào; sửa thì mất người phụ trách | I4, D2 |
| Thêm quyết định quên ghi nội dung thì mất phần đã gõ | D3 |
| Kỳ xem xét hai năm bắt đầu giữa quý: số liệu hồ sơ bỏ sót quý đầu | I5 |
| PDF: chữ nghiêng, chữ đậm của đoạn trước lan sang bảng, khối ký | I6 |
| PDF hỏng giữa chừng để lại tài liệu tạm trên Drive | I7 |
| Mất phản hồi khi tải báo cáo, gửi lại lúc lượt đầu còn chạy: báo lỗi | I8 |
| Đổi bộ lọc khi báo cáo đang tải: báo cáo cũ hiện dưới bộ lọc mới | D4 |
| Số trên màn khác số liệu trong tệp cùng số báo cáo (dữ liệu đổi giữa lúc xem và lúc tải) | D5, D6, I9 |
| Excel: nhận xét, chú thích dài bị cắt còn một dòng | D7 |

Phần giả lập Google Docs (`tests/gas-mock.mjs`) chép từ kho ME: đoạn thêm vào thừa hưởng đậm, nghiêng như Google Docs thật.

### Phiên 6 (d4.14) — test `tests/server/audit6.test.mjs` (U…), `tests/ui/audit6.test.mjs` (T…)
| Lỗi | Test |
| --- | --- |
| Nhật ký thao tác: Trưởng bộ phận đọc được việc của bộ phận khác (tên khách, lý do trả lại), cả thao tác nối M&E / Checksheet | U3, U4 |
| Sửa người dùng thuộc bộ phận đã ngừng dùng: mất bộ phận đó, người chỉ có một bộ phận thành thấy mọi bộ phận | T4 |
| Khóa người dùng rồi gặp xung đột hoặc mất phản hồi ở lần ghi sau: app dùng lại phần thay đổi cũ, màn đứng ở bản cũ, bấm mấy lần cũng xung đột | T14b |
| Cấp PIN tạm mà mất phản hồi: chỉ báo "đã lưu", không ai biết PIN | T1 |
| Lời nhắc PIN tạm luôn ghi 72 giờ dù Cấu hình đặt khác | T2 |
| Người đang bị khóa do nhập sai PIN: không khóa hẳn được | T3 |
| Đăng xuất lúc máy chủ bận hoặc mất mạng: phiên trên máy chủ còn dùng được; hai người lần lượt đăng xuất chỉ nhớ một | T5, T6 |
| Đổi PIN mất phản hồi: bị đá ra màn Đăng nhập, PIN cũ báo sai, không biết PIN mới đã có hiệu lực | T7, T8, T10 |
| Máy dùng chung còn giữ PIN mở khóa ngoại tuyến; người sau thấy dữ liệu người trước khi lần tải đầu bị lỗi | T11, T12 |
| Mở khóa ngoại tuyến sai tới lần khóa cuối: dữ liệu đã tải vẫn còn trên máy | T13 |
| Hộp thoại người dùng, bộ phận, email nhận nhắc: mất sóng hoặc gõ sai thì mất chữ đã gõ | T14 |
| Gửi thử, Gửi lại thư mà mất phản hồi: app gửi lại, người nhận được tới 4 thư giống nhau | U8 |
| Sáng thứ Hai máy chủ không chạy được: cả tuần không có thư tóm tắt hồ sơ quá hạn. Nay gửi bù hôm sau | U9 |
| Ô lọc nhật ký thiếu Hồ sơ, Kết nối, Gmail; "Logo báo cáo" thực ra gồm cả lưu báo cáo | T15 |
| Mã bộ phận, loại tệp trùng tên có sẵn của JavaScript được coi là hợp lệ | U7 |

Đã kiểm, không có lỗi: bảng quyền mọi thao tác × mọi cấp, phiên PIN tạm (U1, U2); khóa, hạ cấp, đổi bộ phận có hiệu lực ngay (U5); đếm sai PIN, mã nhập lại PIN, token bị sửa (U6);
chữ có mã HTML ở mọi màn (T16). `routes(w)` trong `tests/world.mjs` là danh sách mọi màn, dùng chung cho test và `tools/review/clickall.mjs`.
Thao tác mới phải thêm vào `requests(w)` của `tests/server/audit6.test.mjs`.

## Chờ anh quyết

## Ghi chú cho phiên sau
- Sửa tệp trong `js/` xong phải `npm run build` rồi mới chạy `sw.test` (mã băm tệp nằm trong `sw.js`). Tệp js mới phải có trong `sw.js FILES`.
- Dò lỗi tĩnh: `node tools/review/globals.cjs <g.json> && node tools/review/lint.cjs $PWD <g.json> <kết quả.json>`.
- Test máy chủ kèm móc dò (`tests/review-hooks.mjs`): `ISO_RESEND=<tệp>` gửi lại mọi thao tác; `ISO_SYNC_PARITY=<tệp>` so máy trạm với máy chủ;
  `ISO_MUT=<tệp>` gửi dữ liệu hỏng (`ISO_MUT_LONG=60000` thêm chữ dài). Riêng `audit1.test.mjs` cố ý làm hỏng hàm nên có dòng "Service Spreadsheets failed".
- Dữ liệu giả đủ mọi loại hồ sơ, mọi trạng thái, 6 vai trò: `tests/world.mjs` (`world()`, `WHO`). Hai công cụ dùng nó: `ROUNDS=150 SEED=1 node tools/review/fuzz.mjs <kết quả.json>`
  (dữ liệu lỗi vào mọi thao tác, phải 0 INTERNAL_ERROR); `CLICK=1 WHO=SX3 DEV=web node tools/review/clickall.mjs <kết quả.json>` (mở mọi màn, bấm mọi nút theo vai trò).
- Test giao diện: `openApp({fault})` trả `'AS_GET'` (mất trước khi tới máy chủ) hoặc `'EXEC_THEN_AS_GET'` (máy chủ đã ghi, mất phản hồi).
