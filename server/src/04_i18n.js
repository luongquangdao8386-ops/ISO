/* 04_i18n: lời báo song ngữ cho mã kết quả */

var MSG = {
  OK: ['Thành công', '成功'],
  AUTH_REQUIRED: ['Cần đăng nhập lại', '需要重新登录'],
  AUTH_REQUIRED_REVOKED: ['Phiên đã bị thu hồi hoặc quyền đã thay đổi', '会话已撤销或权限已变更'],
  SESSION_EXPIRED: ['Phiên đăng nhập đã hết hạn', '登录会话已过期'],
  AUTH_FAILED: ['Mã nhân viên hoặc PIN không đúng', '工号或PIN错误'],
  PIN_LOCKED: ['Tạm khóa do nhập sai PIN nhiều lần, thử lại sau {n} phút', '因多次输错PIN已暂时锁定，请 {n} 分钟后重试'],
  LOGIN_PAUSED: ['Đăng nhập đang tạm dừng, thử lại sau {n} phút', '登录已暂停，请 {n} 分钟后重试'],
  ACCOUNT_DISABLED: ['Tài khoản đã bị khóa, liên hệ quản trị', '账户已被停用，请联系管理员'],
  MUST_CHANGE_PIN: ['Bạn đang dùng PIN tạm, hãy đặt PIN mới', '您正在使用临时PIN，请设置新PIN'],
  TEMP_PIN_EXPIRED: ['PIN tạm đã hết hạn, liên hệ quản trị để cấp lại', '临时PIN已过期，请联系管理员重新发放'],
  REAUTH_REQUIRED: ['Nhập lại PIN để tiếp tục', '请重新输入PIN以继续'],
  DATASET_RESET: ['Dữ liệu đã được đặt lại, cần tải lại', '数据已重置，需重新加载'],
  SYSTEM_MAINTENANCE: ['Hệ thống đang bảo trì', '系统维护中'],
  FORBIDDEN: ['Không có quyền', '无权限'],
  VALIDATION_ERROR: ['Dữ liệu chưa hợp lệ', '数据无效'],
  VERSION_CONFLICT: ['Xung đột, cần xử lý', '冲突，需处理'],
  DUPLICATE_OPERATION: ['Thao tác đã được ghi trước đó', '该操作此前已保存'],
  OPERATION_ID_REUSED: ['Mã thao tác bị dùng lại với nội dung khác', '操作编号被用于不同内容'],
  NOT_FOUND: ['Không tìm thấy', '未找到'],
  FEATURE_NOT_ENABLED: ['Chức năng chưa bật', '功能尚未启用'],
  CLIENT_UPDATE_REQUIRED: ['Cần cập nhật app, nháp vẫn được giữ', '需要更新应用，草稿仍会保留'],
  SERVER_BUSY: ['Máy chủ đang bận, thử lại sau ít giây', '服务器繁忙，请稍后重试'],
  QUOTA_EXCEEDED: ['Đã hết hạn mức của Google hôm nay', '今日谷歌配额已用尽'],
  INTERNAL_ERROR: ['Lỗi máy chủ', '服务器错误'],
  SYSTEM_NOT_READY: ['Máy chủ chưa được cài đặt', '服务器尚未初始化'],
  RECOVERY_REQUIRED: ['Thao tác ghi chưa hoàn tất, cần phục hồi', '写入未完成，需要恢复'],
  LINK_FAILED: ['Không lấy được dữ liệu từ app kia', '无法从该App获取数据']
};

/** Lời báo cho mã con trong errors[] */
var SUB_MSG = {
  ID_INVALID: ['Mã định danh không hợp lệ', '标识无效'],
  ID_EXISTS: ['Mã định danh đã tồn tại', '标识已存在'],
  CODE_DUPLICATE: ['Mã đã được dùng', '编号已被使用'],
  CODE_INVALID: ['Mã chỉ gồm chữ hoa, số và . _ / -', '编号只能包含大写字母、数字及 . _ / -'],
  PIN_WEAK: ['PIN quá dễ đoán, hãy chọn PIN khác', 'PIN过于简单，请换一个'],
  PIN_FORMAT: ['PIN phải gồm đúng 6 chữ số', 'PIN必须为6位数字'],
  PIN_SAME: ['PIN mới phải khác PIN hiện tại', '新PIN不能与当前PIN相同'],
  REQUIRED: ['Bắt buộc nhập', '必填'],
  REQUIRED_ONE_LANGUAGE: ['Nhập ít nhất một thứ tiếng', '请至少填写一种语言'],
  INVALID_VALUE: ['Giá trị không hợp lệ', '值无效'],
  INVALID_DATE: ['Ngày không hợp lệ', '日期无效'],
  NOT_FOUND: ['Không tìm thấy hồ sơ liên quan', '未找到相关记录'],
  NEEDS_NETWORK: ['Cần kết nối mạng', '需要网络连接'],
  FILE_TOO_LARGE: ['Tệp quá lớn', '文件过大'],
  FILE_TYPE: ['Loại tệp không được hỗ trợ', '不支持的文件类型'],
  URL_INVALID: ['Liên kết không đúng dạng …/exec của Apps Script', '链接不是 Apps Script 的 …/exec 格式'],
  SELF_ACTION: ['Không thao tác lên chính mình', '不能对自己执行此操作'],
  LAST_ADMIN: ['Phải còn ít nhất một tài khoản Quản trị đang hoạt động', '必须保留至少一个启用的管理员账号'],
  STATUS_INVALID: ['Trạng thái hiện tại không cho thao tác này', '当前状态不允许此操作'],
  // ISO
  DEPT_UNKNOWN: ['Không có bộ phận này (xem cột Bộ phận)', '无此部门（请检查部门列）'],
  GROUP_INVALID: ['Không lấy được nhóm từ mã biểu (dạng BM-<bộ phận>-xx-yy)', '无法从表单编号获取分组（格式 BM-<部门>-xx-yy）'],
  STATUS_SYMBOL: ['Tình trạng biểu phải là ○ ◐ ● hoặc ✕', '表单状态须为 ○ ◐ ● 或 ✕'],
  WHERE_INVALID: ['Nơi làm không thuộc 6 giá trị của danh mục', '执行位置不属于目录的6个取值'],
  PRIORITY_INVALID: ['Ưu tiên chỉ là 1, 2, 3 hoặc để trống', '优先级只能为1、2、3或留空'],
  PERIOD_DAYS_INVALID: ['Chu kỳ hồ sơ là số ngày (1, 7, 31, 92, 183, 366) hoặc để trống', '记录周期为天数（1、7、31、92、183、366）或留空'],
  REV_INVALID: ['Lần ban hành là số (01, 02…)', '发布次数须为数字（01、02…）'],
  CODE_DUPLICATE_FILE: ['Mã biểu bị trùng trong tệp', '文件中表单编号重复'],
  TEMPLATE_UNKNOWN: ['Tệp không đúng khuôn file Excel tổng (thiếu sheet Danh mục tổng hoặc dòng tiêu đề)', '文件不符合总表格式（缺少总清单表或标题行）'],
  TEMPLATE_OLD_EPOCH: ['Tệp xuất từ dữ liệu trước lần đặt lại — xuất lại rồi sửa', '文件导出于数据重置之前，请重新导出后再修改'],
  BATCH_STATE: ['Lô nhập không ở trạng thái cho phép thao tác này', '导入批次状态不允许此操作'],
  IMPORT_SAME_USER: ['Lô nhạy cảm: người ghi phải khác người nhập (trừ Quản trị)', '敏感批次：写入人须与导入人不同（管理员除外）'],
  ROW_CHANGED: ['Biểu đã được sửa sau khi xem trước — nhập lại tệp', '预览后表单已被修改，请重新导入文件'],
  TOO_MANY_ROWS: ['Mỗi lượt gửi tối đa 200 dòng', '每次最多发送200行'],
  KIND_INVALID: ['Loại tài liệu không hợp lệ', '文件类型无效'],
  LEVEL_INVALID: ['Cấp tài liệu không hợp lệ', '文件级别无效'],
  CLAUSE_INVALID: ['Điều khoản ISO 9001 dạng 4.1, 8.5.2 …', 'ISO 9001条款格式为 4.1、8.5.2 …'],
  OUT_OF_SCOPE: ['Ngoài phạm vi bộ phận của bạn', '超出您的部门范围'],
  TOO_LONG: ['Quá dài', '内容过长'],
  CELL_ERROR: ['Ô này đang là lỗi công thức Excel (#N/A, #REF!…) — sửa trong tệp rồi nhập lại', '该单元格为Excel公式错误（#N/A、#REF!等），请在文件中修正后重新导入'],
  TEXT_TOO_LONG: ['Nội dung quá dài (tối đa 20 000 ký tự), hãy rút gọn hoặc đính kèm tệp', '内容过长（最多20000个字符），请精简或改为附件'],
  VERSION_OPEN: ['Biểu đang có phiên bản soạn/chờ duyệt/chờ ban hành — xử lý bản đó trước', '该表单已有编写中/待审批/待发布的版本，请先处理'],
  PDF_REQUIRED: ['Cần tải PDF của phiên bản trước', '请先上传该版本的PDF'],
  VERSION_OWNED: ['Biểu này ban hành bằng Phiên bản (có tệp PDF) — hiện lại chức năng Phiên bản để soạn lần mới', '该表单通过“版本”（PDF文件）发布——请显示“版本”功能后编写新版'],
  TPL_NONE: ['Biểu chưa có mẫu trong Kho tệp mẫu', '模板库中尚无此表单的模板'],
  ITEM_ISSUED: ['Biểu đã ban hành', '该表单已发布'],
  ITEM_NOT_ISSUED: ['Biểu chưa ban hành', '该表单尚未发布'],
  ISSUE_UNDO: ['Chỉ bỏ ban hành được biểu đã ban hành thẳng từ Kho tệp mẫu', '仅可撤销从模板库直接发布的表单'],
  ISSUE_DATE: ['Ngày ban hành không hợp lệ hoặc sau hôm nay', '发布日期无效或晚于今天'],
  RECORDS_FROM: ['Ngày bắt đầu tính hồ sơ phải từ ngày ban hành trở đi (tối đa 1 năm tới)', '开始计算记录的日期不得早于发布日期（最多一年内）'],
  ITEM_NA: ['Biểu đang Không áp dụng (✕) — dùng lại trước', '该表单为不适用（✕），请先恢复使用'],
  FILE_MISSING: ['Tệp không còn trên Drive của máy chủ', '服务器云端硬盘上的文件已不存在'],
  // Hồ sơ (phiên 1c)
  PAGES_INVALID: ['Cần ít nhất 1 ảnh hoặc tệp, tối đa 30', '至少需要1张照片或1个文件，最多30个'],
  RANGE_INVALID: ['Ngày cuối phải từ ngày đầu trở đi', '结束日期须不早于开始日期'],
  RANGE_TOO_LONG: ['Mỗi lần nộp tối đa 400 ngày', '每次提交最多400天'],
  DATE_OUT_OF_RANGE: ['Ngày ngoài khoảng cho phép (không quá 31 ngày sau hôm nay)', '日期超出允许范围（不得晚于今天后31天）'],
  ITEM_NO_RECORD: ['Biểu chưa có (○) hoặc không áp dụng (✕): không nộp hồ sơ', '表单尚未建立（○）或不适用（✕）：不能提交记录'],
  RECORD_FROM_APP: ['Biểu in từ app M&E / Checksheet: ngày có hồ sơ lấy từ app đó, không nộp ở đây', '由机电/点检表App打印的表单：记录日期取自该App，无需在此提交'],
  TOO_MANY_FILES: ['Hồ sơ đã đủ 30 tệp', '该记录已有30个文件'],
  // Kết nối M&E / Checksheet (phiên 2a)
  KEY_FORMAT: ['Mã kết nối là chuỗi dài 24–200 ký tự (chép từ nhật ký của app kia)', '连接码为24–200个字符（从该App的日志复制）'],
  LINK_FAILED: ['Không kết nối được', '无法连接'],
  MIRROR_SAME_ACCOUNT: ['Tài khoản thứ hai phải khác tài khoản đang chạy máy chủ', '第二个账户须与运行服务器的账户不同'],
  // Gmail nhắc hạn (phiên 2b)
  EMAIL_MISSING: ['Người này chưa có email', '此人尚无邮箱'],
  EMAIL_NOT_CONFIRMED: ['Email chưa được Quản trị xác nhận', '邮箱尚未经管理员确认'],
  MAIL_OFF: ['Gmail nhắc hạn đang tắt — bật trước', '邮件提醒已关闭，请先开启'],
  // Phạm vi áp dụng, Kho tệp mẫu (2e)
  APP_SCOPE: ['Bộ phận ngoài phạm vi áp dụng của app (Quản trị → Phạm vi áp dụng)', '该部门不在应用适用范围内（管理→适用范围）'],
  SCOPE_DEPT: ['Phạm vi áp dụng chỉ gồm mã bộ phận có trong danh sách Bộ phận, cách nhau dấu phẩy', '适用范围只能填写部门列表中的部门代码，用逗号分隔'],
  TPL_SHEETS: ['Danh sách sheet của tệp không hợp lệ (tối đa 300 sheet)', '文件的工作表列表无效（最多300个）'],
  TPL_STATE: ['Tệp mẫu đã được thay hoặc đã bỏ', '模板文件已被替换或已删除'],
  // Khắc phục (3a)
  CAPA_NO_CAUSE: ['Cần ghi nguyên nhân gốc trước khi gửi kiểm tra hiệu lực', '提交有效性验证前须填写根本原因'],
  CAPA_ACTIONS_OPEN: ['Còn hành động chưa xong — báo xong hoặc hủy hành động đó trước', '仍有未完成的措施——请先完成或取消'],
  CAPA_NO_ACTION: ['Cần ít nhất một hành động khắc phục đã xong', '至少需要一项已完成的纠正措施'],
  TOO_MANY_ACTIONS: ['Mỗi phiếu tối đa 30 hành động', '每张单最多30项措施'],
  DATE_FUTURE: ['Ngày không được sau hôm nay', '日期不得晚于今天'],
  DATE_PAST: ['Ngày không được trước hôm nay', '日期不得早于今天'],
  CAPA_DATE: ['Ngày phải từ ngày phát hiện tới hôm nay', '日期须在发现日期至今天之间'],
  // Khiếu nại 8D, SCAR (3b)
  CAPA_NO_REPLY: ['Cần ghi phản hồi khách hàng / trả lời của nhà cung cấp trước khi đóng phiếu', '关闭单据前须记录对客户的回复/供应商的回复'],
  CAPA_NOT_PARTY: ['Chỉ phiếu khiếu nại khách hàng hoặc SCAR nhà cung cấp mới có phản hồi', '只有客户投诉或供应商SCAR单才有回复'],
  // Sản phẩm không phù hợp (3c)
  CAPA_NCR_ONLY: ['Phiếu khắc phục nguồn Sản phẩm không phù hợp chỉ lập từ phiếu NC (nút Lập phiếu khắc phục ở phiếu NC)', '来源为不合格品的纠正措施单只能从NC单创建（NC单中的“新建纠正措施单”按钮）'],
  NCR_HAS_CAPA: ['Phiếu NC này đã có phiếu khắc phục', '该NC单已有纠正措施单'],
  NCR_TOP_ONLY: ['Nhân nhượng / dùng nguyên trạng và hủy bỏ chỉ Quản trị (cấp 4) quyết định', '让步接收/原样使用和报废只能由管理员（4级）决定'],
  NCR_RECHECK: ['Có làm lại / sửa chữa / hạ cấp: sản phẩm phải kiểm tra lại Đạt mới đóng phiếu (không đạt thì quyết định lại)', '有返工/返修/降级：产品须复检合格才能关闭（不合格请重新决定）'],
  NCR_NEED_CAPA: ['Quyết định cần phiếu khắc phục — lập phiếu khắc phục trước khi đóng', '决定需要纠正措施——关闭前请先创建纠正措施单'],
  NCR_DATE: ['Ngày phải từ ngày phát hiện / ngày quyết định tới hôm nay', '日期须在发现日期/决定日期至今天之间'],
  TOO_MANY_LINES: ['Tối đa 6 dòng cách xử lý', '最多6行处置方式'],
  // Đánh giá nội bộ (4a)
  AUDIT_YEAR_TAKEN: ['Năm này đã có chương trình đánh giá nội bộ (mở chương trình đó để sửa)', '该年度已有内部审核方案（请打开该方案修改）'],
  AUDIT_STD_USED: ['Còn đợt đánh giá có điều khoản của chuẩn này — bỏ điều khoản đó khỏi đợt trước', '仍有审核包含该标准的条款——请先从审核中移除这些条款'],
  AUDIT_NO_AUDITS: ['Chương trình chưa có đợt đánh giá nào', '方案中尚无审核'],
  AUDIT_NOT_COVERED: ['Chương trình chưa phủ hết điều khoản: thêm đợt có điều khoản đó hoặc đánh dấu Không áp dụng kèm lý do', '方案尚未覆盖全部条款：请添加包含该条款的审核，或标记为不适用并说明理由'],
  AUDIT_TEAM_MAX: ['Đoàn đánh giá tối đa 6 người', '审核组最多6人'],
  AUDIT_TEAM_DUP: ['Người này đã có trong đoàn', '此人已在审核组中'],
  AUDIT_NOT_AUDITOR: ['Người trong app phải có cờ Đánh giá viên (Quản trị → Người dùng) hoặc là Thư ký ISO / Quản trị', '应用内人员须具有审核员标记（管理→用户）或为体系秘书/管理员'],
  AUDIT_OWN_DEPT: ['Đánh giá viên không đánh giá bộ phận của chính mình', '审核员不得审核本部门'],
  AUDIT_ONE_LEAD: ['Mỗi đợt chỉ một trưởng đoàn', '每次审核只能有一名组长'],
  AUDIT_NOT_IN_YEAR: ['Tháng / ngày đánh giá phải trong năm của chương trình', '审核月份/日期须在方案年度内'],
  AUDIT_NO_LEAD: ['Cần chọn trưởng đoàn đánh giá', '须指定审核组长'],
  AUDIT_PROG_LOCKED: ['Chương trình đã gửi duyệt / đã duyệt: bấm Sửa chương trình trước khi thêm, bỏ đợt hoặc đổi bộ phận, tháng, nội dung, điều khoản', '方案已提交审批/已批准：增删审核或修改部门、月份、内容、条款前请先点“修改方案”'],
  AUDIT_TOO_MANY: ['Mỗi chương trình tối đa 40 đợt đánh giá', '每个方案最多40次审核'],
  AUDIT_PROG_NOT_APPROVED: ['Chương trình chưa được duyệt — duyệt chương trình trước khi chốt kế hoạch đợt', '方案尚未批准——请先批准方案再确定审核计划'],
  AUDIT_NO_CHECKS: ['Checklist chưa có câu hỏi nào', '检查表尚无问题'],
  AUDIT_NOT_YET: ['Chưa tới ngày đánh giá', '尚未到审核日期'],
  AUDIT_HAS_RESULTS: ['Đã ghi kết quả — bỏ kết quả trước', '已记录结果——请先清除结果'],
  AUDIT_CLAUSE_NOT_IN: ['Điều khoản không thuộc đợt đánh giá này', '该条款不属于本次审核'],
  AUDIT_CHECKS_MAX: ['Mỗi checklist tối đa 80 câu hỏi', '每份检查表最多80个问题'],
  AUDIT_EVIDENCE: ['Không phù hợp / Cần cải tiến: ghi bằng chứng, nhận xét', '不符合/需改进：请记录证据和说明'],
  AUDIT_STARTED: ['Có đợt đã bắt đầu đánh giá — không hủy được chương trình', '已有审核开始进行——无法取消方案'],
  // Phiên 4b: phát hiện, báo cáo đánh giá, đóng đợt
  AUDIT_CHECK_NOT_NC: ['Chỉ ghi phát hiện từ câu có kết quả Không phù hợp hoặc Cần cải tiến', '只能从结果为“不符合”或“需改进”的问题记录发现项'],
  AUDIT_FINDING_TYPE: ['Câu Không phù hợp → phát hiện Không phù hợp lớn / nhỏ; câu Cần cải tiến → phát hiện Cần cải tiến', '“不符合”问题→严重/一般不符合项；“需改进”问题→改进建议'],
  AUDIT_CHECK_HAS_FINDING: ['Câu hỏi này đã có phát hiện — sửa phát hiện đó', '该问题已有发现项——请修改该发现项'],
  AUDIT_FINDINGS_MAX: ['Mỗi đợt tối đa 40 phát hiện', '每次审核最多40个发现项'],
  AUDIT_HAS_FINDING: ['Câu hỏi đã có phát hiện — bỏ hoặc sửa phát hiện trước khi đổi kết quả', '该问题已有发现项——更改结果前请先删除或修改发现项'],
  AUDIT_UNRECORDED: ['Còn câu hỏi chưa ghi kết quả', '仍有问题未记录结果'],
  AUDIT_FINDING_MISSING: ['Còn câu Không phù hợp / Cần cải tiến chưa ghi phát hiện', '仍有“不符合/需改进”问题未记录发现项'],
  AUDIT_REPORT_DATE: ['Ngày báo cáo phải từ ngày đánh giá tới hôm nay', '报告日期须在审核日期至今天之间'],
  AUDIT_HAS_CAPA: ['Đã có phiếu khắc phục lập từ phát hiện — không rút báo cáo được', '已有根据发现项创建的纠正措施单——无法撤回报告'],
  AUDIT_NOT_REPORTED: ['Đợt chưa gửi báo cáo đánh giá — gửi báo cáo trước khi lập phiếu khắc phục', '审核尚未提交报告——请先提交审核报告再创建纠正措施单'],
  AUDIT_FINDING_HAS_CAPA: ['Phát hiện này đã có phiếu khắc phục', '该发现项已有纠正措施单'],
  AUDIT_FINDING_NO_CAPA: ['Còn phát hiện không phù hợp chưa có phiếu khắc phục', '仍有不符合项尚无纠正措施单'],
  AUDIT_CAPA_OPEN: ['Còn phiếu khắc phục chưa đóng (chưa kiểm tra hiệu lực)', '仍有纠正措施单未关闭（尚未验证有效性）'],
  CAPA_AUDIT_ONLY: ['Phiếu lập từ phát hiện đánh giá nội bộ giữ nguồn Đánh giá', '根据内部审核发现项创建的纠正措施单须保持来源为“审核”'],
  // Phiên 4c: xem xét lãnh đạo, xóa sạch dữ liệu
  MR_PERIOD_LONG: ['Kỳ xem xét tối đa 2 năm', '评审期间最长2年'],
  MR_PERIOD_FUTURE: ['Ngày cuối kỳ không quá 3 tháng sau hôm nay', '期间结束日期不得晚于今天起3个月'],
  MR_HELD_LOCKED: ['Cuộc xem xét đã họp: kỳ, ngày họp và nhận xét đầu vào đã chốt — mở lại để sửa', '评审已召开：期间、会议日期及输入意见已锁定——请重新打开后修改'],
  MR_DECISIONS_MAX: ['Mỗi cuộc xem xét tối đa 30 quyết định', '每次评审最多30项决定'],
  MR_DECISION_KEEP: ['Quyết định đã xong hoặc đã hủy không bỏ khỏi danh sách được', '已完成或已取消的决定不能从列表中删除'],
  MR_DECISION_DONE: ['Đã có quyết định xong — không mở lại cuộc xem xét được', '已有决定完成——无法重新打开评审'],
  MR_MEETING_FUTURE: ['Ngày họp không được sau hôm nay — ghi Đã họp sau buổi họp', '会议日期不得晚于今天——请在会后记录“已召开”'],
  RESET_CONFIRM: ['Gõ đúng chữ XÓA TOÀN BỘ để xác nhận', '请准确输入“XÓA TOÀN BỘ”以确认'],
  RESET_BACKUP_FAILED: ['Sao lưu trước khi xóa không đạt (cần VERIFIED) — chưa xóa gì, thử lại sau ít phút', '清空前备份未通过（需为VERIFIED）——未删除任何数据，请稍后重试'],
  RESET_RUNNING: ['Đang xóa sạch dữ liệu — chờ vài phút rồi mở lại app', '正在清空数据——请等待几分钟后重新打开应用']
};

function fmtMsg_(pair, vars) {
  if (!vars) return pair;
  return pair.map(function (s) {
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; });
  });
}

/** Lỗi API: ném ra ở mọi tầng, dispatcher đổi thành phản hồi */
function apiError_(code, data, errors, msgVars) {
  var e = new Error(code);
  e.apiCode = code;
  e.apiData = data || null;
  e.apiErrors = errors || [];
  e.msgVars = msgVars || null;
  return e;
}

/** Một dòng errors[] */
function fieldError_(field, subCode, row) {
  var m = SUB_MSG[subCode] || [subCode, subCode];
  return { row: row === undefined ? null : row, field: field || null, code: subCode, message_vi: m[0], message_zh: m[1] };
}

function validationError_(errs) {
  return apiError_('VALIDATION_ERROR', null, errs);
}
