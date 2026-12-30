/**
 * Từ điển câu/nhãn giao diện Tiếng Việt -> Tiếng Nhật (日本語) cho toàn bộ modal, nút bấm,
 * cấu hình, trình tạo công thức, biểu đồ, tài liệu và thông báo lỗi của ứng dụng KKV.
 *
 * Nguyên tắc:
 * - Chỉ dùng cho văn bản giao diện (UI chrome, nút, tiêu đề, mô tả, thông báo, tên hàm).
 * - KHÔNG bao giờ dịch dữ liệu nghiệp vụ do người dùng nhập (tên dự án, sản phẩm, mô tả, người phụ trách).
 */
export const uiPhrasesJa: Record<string, string> = {
  // === Nút & nhãn chung ===
  "Hủy": "キャンセル",
  "Lưu": "保存",
  "Đóng": "閉じる",
  "Xóa": "削除",
  "Sửa": "編集",
  "Mở": "開く",
  "Thêm": "追加",
  "Tất cả": "すべて",
  "Thử lại": "再試行",
  "Hoàn tác": "元に戻す",
  "Làm lại": "やり直す",
  "Tiếp tục sửa": "編集を続ける",
  "Tiếp tục chỉnh sửa": "編集を続ける",
  "Bỏ thay đổi": "変更を破棄",
  "Bỏ thay đổi và chuyển trang": "変更を破棄して移動",
  "Bỏ thay đổi chưa lưu?": "未保存の変更を破棄しますか？",
  "Bỏ các thay đổi chưa lưu?": "未保存の変更を破棄しますか？",
  "Bạn có thể tiếp tục chỉnh sửa để lưu thay đổi.": "編集を続けて変更を保存できます。",
  "Rời khỏi trang khi công thức chưa lưu?": "数式を保存せずにページを離れますか？",
  "Công thức đang soạn chưa được lưu. Nếu tiếp tục chuyển trang, các thay đổi hiện tại sẽ bị hủy.":
    "編集中の数式はまだ保存されていません。ページを移動すると変更内容は破棄されます。",
  "Công thức hoặc phạm vi áp dụng có thay đổi chưa được lưu.":
    "数式または適用範囲に未保存の変更があります。",
  "Đang lưu…": "保存中…",
  "Đang tạo…": "作成中…",
  "Đang xóa…": "削除中…",
  "Đang chuyển…": "変換中…",
  "Đang tính trên máy chủ…": "サーバーで計算中…",
  "Chưa chọn": "未選択",
  "chưa chọn": "未選択",
  "Có": "あり",
  "Không": "なし",
  "Có / Không": "あり / なし",
  "Đúng / Sai": "真偽値 (あり/なし)",
  "Mặc định": "デフォルト",
  "(mặc định)": "（デフォルト）",
  "Không có": "なし",
  "Không có mô tả": "説明なし",
  "Thao tác": "操作",
  "Trạng thái": "状態",
  "Thứ tự": "並び順",
  "Nhóm": "グループ",
  "Mã": "コード",
  "Tên": "名称",
  "Tên hiển thị": "表示名",
  "Mô tả": "説明",
  "Chỉnh sửa": "編集",
  "Xem trước": "プレビュー",
  "Xem chi tiết": "詳細を見る",
  "Thu gọn": "折りたたむ",
  "Mở tất cả": "すべて展開",
  "Kết quả": "結果",
  "Kết quả:": "結果:",
  "KẾT QUẢ": "結果",
  "Tháng": "月",
  "tháng": "ヶ月",
  "Dự án": "プロジェクト",
  "dự án": "件",
  "Cột": "列",
  "Dòng": "行",
  "Hàng": "行",
  "Trường": "項目",
  "Ngữ cảnh": "コンテキスト",
  "Giá trị": "値",
  "Định dạng": "表示形式",
  "Hiển thị": "表示",
  "Bắt buộc": "必須",
  "Áp dụng": "適用",
  "Đi": "移動",
  "Từ": "開始",
  "Đến": "終了",
  "và": "および",
  "trái": "左",
  "phải": "右",
  "trước": "前",
  "sau": "後",
  "Khôi phục": "復元",
  "Nhân bản": "複製",
  "Thay đổi": "変更",
  "Bổ sung ngay": "今すぐ補完",
  "Cả năm": "通期",
  "Bỏ chọn": "選択解除",
  "Bỏ qua": "スキップ",
  "Tải xuống": "ダウンロード",
  "Tải tệp gốc": "元ファイルをダウンロード",
  "Tải bản máy chủ": "サーバー版を再読込",
  "Bỏ bản nháp và tải lại": "下書きを破棄して再読込",
  "Về danh sách dự án": "プロジェクト一覧へ",
  "Về danh sách": "一覧に戻る",
  "Thử tính lại": "再計算を試す",
  "(đang ẩn)": "（非表示）",
  "· Ngừng chọn mới": "・新規選択停止中",
  "Ngừng chọn mới": "新規選択停止",
  "· Đã được một hàng khác sử dụng": "・別の行で使用中",
  "· Đã được sử dụng": "・使用中",
  "· Có công thức": "・数式あり",
  "· Cột": "・列",
  "Chưa có": "なし",
  "Chưa nhập": "未入力",
  "Chưa có dữ liệu": "データなし",
  "Chưa có kết quả": "計算結果なし",
  "Chưa cấu hình": "未設定",
  "Đã cấu hình": "設定済み",
  "Hợp lệ": "有効",
  "Có kết quả": "計算済み",
  "Có lỗi": "エラーあり",
  "Lỗi công thức": "数式エラー",
  "Đang hiển thị": "表示中",
  "Đang ẩn": "非表示",
  "Đang sử dụng": "使用中",
  "Không sử dụng": "未使用",
  "Ngừng sử dụng": "使用停止",
  "Chỉ đọc": "読み取り専用",
  "Tự cấu hình": "個別設定",
  "Tự tính": "自動計算",
  "Tính tự động": "自動計算",
  "Nhập liệu": "手入力",
  "Nhập tay": "手入力",
  "Nhập trực tiếp": "直接入力",
  "Nhập trực tiếp theo tháng": "月次直接入力",
  "Giá trị cố định": "固定値",
  "Giá trị tự tính": "自動計算値",
  "Giá trị chung": "共通値",
  "Tự tính bằng công thức": "数式で自動計算",
  "Tự tính theo công thức": "数式による自動計算",
  "Tính bằng công thức": "数式で計算",
  "Đang dùng giá trị thay thế": "代替値を使用中",
  "Dùng giá trị thay thế": "代替値を使用",
  "Đã dùng giá trị thay thế": "代替値を使用済み",

  // === Kiểu dữ liệu, hiển thị, phạm vi, lỗi công thức (domain/field-labels.ts) ===
  "Thông tin dự án": "プロジェクト基本情報",
  "Dữ liệu theo tháng": "月次データ",
  "Dữ liệu lịch": "稼働日カレンダー",
  "Số": "数値",
  "Văn bản": "テキスト",
  "Ngày": "日付",
  "Văn bản nhiều dòng": "複数行テキスト",
  "Văn bản định dạng": "リッチテキスト",
  "Danh sách lựa chọn": "選択リスト",
  "Nhãn": "バッジ",
  "Nhãn trạng thái": "ステータスバッジ",
  "Tiến độ": "進捗",
  "Thanh tiến độ": "進捗バー",
  "Thuộc nhóm": "グループ内",
  "Độc lập": "独立列",
  "Không thể chia cho 0": "0で除算できません",
  "Công thức không hợp lệ": "数式が無効です",
  "Công thức không hợp lệ.": "数式が無効です。",
  "Kiểu dữ liệu không phù hợp": "データ型が一致しません",
  "Không thể tính trực tiếp giữa dữ liệu theo tháng và dữ liệu theo dự án":
    "月次データとプロジェクトデータを直接計算できません",
  "Không tìm thấy trường dữ liệu": "参照項目が見つかりません",
  "Nhiều hàng của cùng dự án đang ánh xạ vào chỉ tiêu này":
    "同一プロジェクトの複数行がこの指標に割り当てられています",
  "Công thức tham chiếu vòng": "循環参照が発生しています",
  "Không thể tính công thức": "数式を計算できません",

  // === Thông tin dự án & danh mục (domain/project-information.ts & ProjectInformationForm.tsx) ===
  "Phân loại và phụ trách": "分類・担当情報",
  "Đối tượng áp dụng": "対象製品・設備",
  "Nội dung cải tiến": "改善内容",
  "Khối / nhóm": "区分",
  "Định hướng trọng điểm": "重点施策",
  "Hạng mục cải tiến": "改善項目",
  "Bộ phận thực hiện": "部署",
  "Bộ phận": "部署",
  "Tên dự án": "プロジェクト名",
  "Người phụ trách": "担当",
  "Tháng bắt đầu": "開始月",
  "Sản phẩm / thiết bị / phạm vi áp dụng": "実施する製品/設備等",
  "Sản phẩm/thiết bị áp dụng": "実施する製品/設備等",
  "Mã sản phẩm / thiết bị": "製品/設備コード",
  "Tên dự án không được để trống.": "プロジェクト名は必須です。",
  "Nhập thông tin nhận diện và phụ trách. Các ô phân loại cho phép tìm hoặc nhập tên mới.":
    "基本情報と担当者を入力します。分類欄は検索または新規名称の入力が可能です。",
  "Xác định sản phẩm, thiết bị hoặc phạm vi triển khai cải tiến.":
    "改善を実施する製品・設備または対象範囲を指定します。",
  "Mô tả hiện trạng, nội dung và cách thực hiện cải tiến.":
    "現状の課題、改善内容および実施方法を記入します。",
  "Nhập hoặc chọn khối / nhóm trước.": "先に区分を選択または入力してください。",
  "Nhập hoặc chọn định hướng trước.": "先に重点施策を選択または入力してください。",

  // === Khoảng tháng & AST (utils/month-range.ts & formula/ast-utils.ts) ===
  "Chưa áp dụng": "未適用",
  "Tất cả các tháng": "全月（1月度〜12月度）",
  "Áp dụng tất cả các tháng": "全月に適用",
  "Chưa áp dụng tháng nào": "適用月なし",
  "Chưa chọn tháng nào": "月が未選択です",
  "Tháng hiện tại": "当月",
  "Tháng trước": "前月",
  "Tháng sau": "翌月",
  "Các tháng chẵn": "偶数月",
  "Các tháng lẻ": "奇数月",
  "Từ đầu năm đến hiện tại": "年初来累計（YTD）",
  "Từ đầu năm đến tháng hiện tại": "年初来累計（当月まで）",
  "Từ đầu năm đến tháng này": "年初来累計（当月まで）",
  "Thực tế": "実績",
  "Kết quả cột": "集計列の結果",

  // === TableWorkspace ===
  "Quay lại chọn ô": "セル選択モードに戻る",
  "Giữ chuột và kéo để cuộn bảng": "ドラッグして表をスクロール",
  "Kéo để cuộn bảng": "ドラッグでスクロール",
  "Về góc trên bên trái": "先頭（左上）へ戻る",
  "Thoát toàn màn hình (Esc)": "全画面表示を終了 (Esc)",
  "Chỉ xem bảng toàn màn hình": "表を全画面表示",

  // === FormulaHoverCard ===
  "Công thức": "数式",
  "CÔNG THỨC": "数式",
  "DỮ LIỆU THAM GIA": "参照データ",

  // === RichTextEditor ===
  "In đậm": "太字",
  "In nghiêng": "斜体",
  "Gạch ngang": "取り消し線",
  "Danh sách dấu chấm": "箇条書き",
  "Danh sách đánh số": "番号付きリスト",
  "Trích dẫn": "引用",
  "Đường phân cách": "区切り線",
  "Xóa định dạng": "書式をクリア",

  // === DynamicProjectFields ===
  "Tiền tố / chú thích trái": "接頭辞 / 左注記",
  "Hậu tố": "単位 / 接尾辞",
  "Tiền tố": "接頭辞",
  "Giá trị do công thức tính; tiền tố và hậu tố vẫn sửa riêng theo dự án":
    "数式で自動計算されます（接頭辞・単位はプロジェクト別に編集可能）",
  "Giá trị cố định; cách hiển thị vẫn sửa riêng theo dự án":
    "固定値です（表示設定はプロジェクト別に編集可能）",
  "Giá trị tự tính; tiền tố và hậu tố vẫn sửa riêng theo dự án":
    "自動計算値です（接頭辞・単位はプロジェクト別に編集可能）",
  "Giá trị cố định; cách hiển thị có thể sửa theo dự án":
    "固定値です（表示設定はプロジェクト別に編集可能）",
  "Tiền tố và hậu tố chỉ áp dụng cho dự án này":
    "接頭辞と単位はこのプロジェクトのみに適用されます",

  // === CreateProjectDialog ===
  "Hãy chọn mẫu cấu hình cho bảng dữ liệu 12 tháng.":
    "12ヶ月データ表のテンプレートを選択してください。",
  "Không thể tạo dự án.": "プロジェクトを作成できませんでした。",
  "Thêm dự án cho năm": "新規プロジェクト追加 · 対象年度:",
  "1. Chọn mẫu cấu hình bảng 12 tháng": "1. 12ヶ月データ表テンプレートを選択",
  "Chọn bộ trường phù hợp trước khi nhập thông tin dự án. Bạn vẫn có thể đổi tên, hậu tố và cột hiển thị sau khi tạo.":
    "基本情報を入力する前にテンプレートを選択してください。作成後も名称・単位・表示列を変更できます。",
  "Chưa có mẫu cấu hình nào để áp dụng.": "適用可能なテンプレートがありません。",
  "Xem trước ·": "プレビュー ·",
  "Xem trước thông tin dự án, cột chung và dữ liệu theo tháng sẽ được tạo.":
    "作成されるプロジェクト項目・集計表列・月次項目のプレビューです。",
  "Thông tin dự án và cột chung": "プロジェクト項目と集計表列",
  "Cột chung:": "集計表列:",
  "Không đưa lên bảng tổng hợp": "集計表に表示しない",
  "Chưa đưa lên bảng tổng hợp": "集計表に未割当",
  "Không có trường thông tin dự án trong mẫu này.":
    "このテンプレートにはプロジェクト項目が含まれていません。",
  "Bảng 12 tháng sẽ bắt đầu trống. Sau khi tạo, mở tab Dữ liệu 12 tháng để thêm hàng cần dùng.":
    "12ヶ月表は空の状態で作成されます。作成後、「12ヶ月データ」タブから必要な行を追加できます。",
  "Tạo dự án": "プロジェクトを作成",

  // === ProjectFieldManagerDrawer ===
  "Tên chỉ tiêu không được để trống.": "項目名は必須です。",
  "Chỉ tiêu tự tính hiện chỉ hỗ trợ kiểu Số.":
    "自動計算項目は現在「数値」型のみサポートしています。",
  "Đã khôi phục tên, hậu tố, vị trí và công thức theo mẫu.":
    "名称・単位・集計列・数式をテンプレート設定に復元しました。",
  "Quản lý chỉ tiêu dự án": "プロジェクト項目の管理",
  "Đóng quản lý chỉ tiêu": "項目管理を閉じる",
  "Tạo chỉ tiêu riêng": "独自項目を作成",
  "Dự án chưa có chỉ tiêu. Hãy chọn mẫu có sẵn hoặc tạo chỉ tiêu riêng.":
    "項目がまだありません。テンプレートから追加するか独自項目を作成してください。",
  "Danh sách chỉ tiêu đang sử dụng": "使用中の項目一覧",
  "Chỉ tiêu riêng": "独自項目",
  "Chỉ tiêu riêng của dự án": "プロジェクト独自項目",
  "Theo mẫu": "テンプレート継承",
  "Đã tùy chỉnh so với mẫu": "テンプレートからカスタマイズ済み",
  "Đưa lên trên": "上へ移動",
  "Đưa xuống dưới": "下へ移動",
  "Tên hiển thị trong dự án": "プロジェクト内の表示名",
  "Vị trí trên bảng tổng hợp": "集計表上の表示列",
  "Kiểu dữ liệu": "データ型",
  "Có thể thay đổi vì đây là chỉ tiêu riêng.": "独自項目のため変更可能です。",
  "Kiểu dữ liệu do mẫu quản lý.": "データ型はテンプレート側で管理されています。",
  "Cách hiển thị": "表示形式",
  "Cách nhập": "入力方法",
  "Số chữ số thập phân": "小数点以下の桁数",
  "Cấu hình công thức": "数式を設定",
  "Ẩn khỏi dự án": "プロジェクトから非表示",
  "Xóa chỉ tiêu": "項目を削除",
  "Khôi phục theo mẫu": "テンプレート設定に戻す",
  "Tìm chỉ tiêu": "項目を検索",
  "Nhập tên chỉ tiêu": "項目名を入力",
  "Không tìm thấy chỉ tiêu phù hợp.": "一致する項目が見つかりません。",
  "Chưa có chỉ tiêu nào trong mục này.": "このカテゴリには項目がありません。",
  "Đưa lại vào dự án": "プロジェクトに戻す",
  "Thông tin chỉ tiêu mới": "新規項目の設定",
  "Đặt tên, chọn kiểu dữ liệu và cách hiển thị.": "名称・データ型・表示形式を設定します。",
  "Tên chỉ tiêu": "項目名",
  "Ví dụ: Chi phí vật liệu sau cải thiện": "例：改善後の材料費",
  "Định dạng hiển thị": "表示フォーマット",
  "Nhập văn bản có định dạng: in đậm, danh sách, đoạn văn…":
    "太字・箇条書き・段落などのリッチテキストを入力できます",
  "Hậu tố / đơn vị": "単位 / 接尾辞",
  "Ví dụ: USD/kWh, %, giờ": "例：USD/kWh、%、時間",
  "Tạo và thêm vào dự án": "作成してプロジェクトに追加",
  "Xóa chỉ tiêu riêng?": "独自項目を削除しますか？",
  "Có thể khôi phục chỉ tiêu trong tab Không sử dụng. Giá trị, cấu hình và công thức của chỉ tiêu vẫn được giữ để có thể khôi phục.":
    "「未使用」タブからいつでも復元できます。入力値・設定・数式は保持されます。",
  "Đang ánh xạ bảng tổng hợp": "集計表列に割当済み",
  "công thức khác đang tham chiếu chỉ tiêu này:":
    "件の他の数式がこの項目を参照しています:",
  "Hãy sửa các công thức này trước khi xóa chỉ tiêu.":
    "削除する前にこれらの数式を修正してください。",
  "có thể chứa nhiều đoạn và danh sách.": "複数の段落や箇条書きを含めることができます。",
  "Nội dung minh họa": "サンプル内容",
  "Chỉ tiêu mới": "新規項目",
  "Nội dung nhập thử chỉ để xem trước, không được lưu vào dự án.":
    "プレビュー用の試し入力です（プロジェクトには保存されません）。",
  "Giá trị tự tính (minh họa)": "自動計算値（サンプル）",
  "Công thức được cấu hình sau khi tạo chỉ tiêu.":
    "項目を作成した後に数式を設定できます。",
  "Nhập thử": "入力プレビュー",
  "Khi xem dự án": "閲覧時の表示",

  // === MonthlyFieldManagerDialog & ProjectFieldEditor & MonthlyLayoutPreview & ProjectFieldList ===
  "Đã khôi phục bố cục hàng theo mẫu đang áp dụng.":
    "適用中のテンプレートに従って行レイアウトを復元しました。",
  "Quản lý hàng dữ liệu 12 tháng": "12ヶ月データ行の管理",
  "Tạo trường riêng": "独自行を作成",
  "Nội dung quản lý hàng dữ liệu 12 tháng": "12ヶ月データ行の管理内容",
  "Sắp xếp hiển thị": "表示順・レイアウト",
  "Chỉ hàng riêng của dự án mới có thể xóa. Dữ liệu và công thức được giữ cho đến khi hàng được khôi phục.":
    "削除できるのはプロジェクト独自の行のみです。データと数式は復元まで保持されます。",
  "Chưa có hàng dữ liệu riêng nào đã xóa.": "削除済みの独自行はありません。",
  "Hàng riêng · Đã xóa mềm": "独自行・削除済み",
  "Xóa hàng dữ liệu riêng?": "独自データ行を削除しますか？",
  "Hàng sẽ được chuyển vào mục Đã xóa. Giá trị, cấu hình và công thức vẫn được giữ để có thể khôi phục.":
    "行は「削除済み」に移動されます。入力値・設定・数式は保持され、いつでも復元できます。",
  "Các công thức sau vẫn đang tham chiếu hàng này:":
    "以下の数式がこの行を参照しています:",
  "Hãy sửa các công thức này trước khi xóa hàng.":
    "行を削除する前にこれらの数式を修正してください。",
  "Chuyển vào Đã xóa": "削除済みへ移動",
  "Tên hàng không được để trống.": "行名称は必須です。",
  "Tạo trường dữ liệu riêng cho dự án": "プロジェクト独自の月次行を作成",
  "Tên hàng": "行名称",
  "Ví dụ: %, USD, pcs, giờ": "例：%、USD、pcs、時間",
  "Cách nhập dữ liệu": "データ入力方法",
  "Chỉ tiêu trên bảng tổng hợp": "集計表の集計指標",
  "Có thể để trống nếu hàng này chỉ dùng riêng trong dự án.":
    "プロジェクト内のみで使う場合は空欄のままで構いません。",
  "Tạo trường": "行を作成",
  "Chọn một trường ở danh sách bên trái để cấu hình.":
    "左の一覧から設定する項目を選択してください。",
  "Trường đang cấu hình": "設定中の項目",
  "Tên người dùng nhìn thấy": "表示名",
  "Chỉ đổi tên trong dự án này, không làm hỏng công thức.":
    "このプロジェクト内でのみ名称を変更します（数式は維持されます）。",
  "Hậu tố hiển thị": "表示単位 / 接尾辞",
  "Tiền tố hiển thị": "表示接頭辞",
  "Cách tạo dữ liệu": "データ作成方法",
  "Chọn chỉ tiêu chung mà hàng này đóng góp vào. Không ánh xạ thì hàng chỉ dùng trong dự án.":
    "この行が集計される共通指標を選択します。未設定の場合はプロジェクト内のみで表示されます。",
  "Dùng ở cột nào?": "使用する列",
  "Trường đang hiển thị nhưng chưa được bật cho Kế hoạch hoặc Thực tế.":
    "表示設定ですが、計画または実績列が1つも選択されていません。",
  "Công thức được quản lý trong Trình tạo công thức.":
    "数式は数式ビルダーで管理されます。",
  "Người dùng nhập trực tiếp trong chi tiết dự án.":
    "プロジェクト詳細画面から直接入力します。",
  "Cấu hình công thức cho hàng này": "この行の数式を設定",
  "Mở Trình tạo công thức": "数式ビルダーを開く",
  "Xóa hàng riêng": "独自行を削除",
  "Các trường theo tháng": "月次項目一覧",
  "Tìm theo tên trường": "項目名で検索",
  "Chưa chọn cột": "列未選択",
  "Không tìm thấy trường phù hợp.": "一致する項目が見つかりません。",
  "Kéo chỉ tiêu để đổi hàng, kéo tay nắm của hàng để sắp xếp toàn bộ bố cục.":
    "項目をドラッグして行を移動、行のハンドルをドラッグして並び替えできます。",
  "Khôi phục bố cục mẫu": "テンプレート配置に戻す",
  "Thêm hàng": "行を追加",
  "Xem bảng 12 tháng toàn màn hình": "12ヶ月表を全画面プレビュー",
  "Xem trước bảng dữ liệu 12 tháng": "12ヶ月データ表のプレビュー",
  "Ô hiển thị “Nhập” hoặc “Tự tính” theo cấu hình hiện tại.":
    "現在の設定に従い「入力」または「自動計算」と表示されます。",
  "Đóng phần xem trước": "プレビューを閉じる",
  "Chuyển hết chỉ tiêu khỏi hàng trước khi xóa":
    "行を削除する前にすべての項目を別の行へ移動してください",
  "Xóa hàng": "行を削除",
  "Bảng phải có ít nhất một hàng": "表には少なくとも1行必要です",
  "Thả chỉ tiêu vào đây": "ここに項目をドロップ",
  "Chỉ tiêu": "指標",

  // === ProjectDetailPage (context menu & cell detail dialog) ===
  "Chỉ tiêu đã ẩn hoặc xóa": "非表示または削除済みの項目",
  "ô chỉ đọc hoặc nằm ngoài bảng.": "件の読み取り専用または範囲外セルをスキップしました。",
  "Sửa tên, hậu tố, cột và vị trí hàng": "名称・単位・列・行位置を編集",
  "Ẩn hàng khỏi dự án": "プロジェクトから非表示にする",
  "Hàng này chưa ánh xạ chỉ tiêu bảng tổng hợp. Mở Thêm / quản lý hàng để gán chỉ tiêu nếu muốn tính cột tổng hợp.":
    "この行は集計指標に未割当です。集計列を計算するには「行を追加 / 管理」から指標を割り当ててください。",
  "Đính kèm tài liệu": "資料を添付",
  "Xem công thức": "数式を見る",
  "Xem dữ liệu tham gia": "参照データを見る",
  "Điền giá trị sang phải": "右方向へ値をコピー",
  "Dữ liệu tham gia": "参照データ",
  "Không có dữ liệu tham chiếu.": "参照データはありません。",

  // === ProjectDocuments & ProjectDocumentPreview ===
  "Thêm tài liệu": "資料を追加",
  "Tệp phải có nội dung và tối đa 20 MB.": "空でない20 MB以下のファイルを選択してください。",
  "Đang cập nhật tài liệu": "資料を更新中…",
  "Đang tải tài liệu": "資料を読み込み中…",
  "Gỡ liên kết": "リンクを解除",
  "liên kết": "件のリンク",
  "Xem liên kết đang dùng tài liệu": "この資料の添付箇所を表示",
  "Xóa tài liệu": "資料を削除",
  "Tài liệu": "添付資料",
  "Chưa có tài liệu. Chọn tệp hoặc kéo thả vào đây. Tối đa 20 MB mỗi tệp.":
    "添付資料はまだありません。ファイルを選択するかドラッグ＆ドロップしてください（最大20 MB）。",
  "Chọn tài liệu đã có": "既存の資料から選択",
  "Gắn vào": "添付先",
  "Chưa đính kèm tài liệu. Có thể chọn tệp, kéo thả hoặc dán ảnh (Ctrl+V) vào hộp thoại này.":
    "添付された資料はありません。ファイル選択、ドラッグ＆ドロップ、または画像貼り付け（Ctrl+V）が可能です。",
  "Tài liệu không còn liên kết.": "この資料へのリンクはありません。",
  "Xóa tài liệu khỏi dự án?": "プロジェクトから資料を削除しますか？",
  "Đã xóa tài liệu khỏi dự án.": "プロジェクトから資料を削除しました。",
  "Đóng xem trước tài liệu": "資料プレビューを閉じる",
  "Ảnh trước": "前の画像",
  "Ảnh tiếp": "次の画像",
  "Không tải được ảnh. Có thể thử tải tệp gốc.":
    "画像を読み込めませんでした。元ファイルをダウンロードしてご確認ください。",
  "Thu nhỏ ảnh": "縮小",
  "Phóng to ảnh": "拡大",
  "Hàng trước": "前の行",
  "Hàng tiếp": "次の行",
  "Cột trước": "前の列",
  "Cột tiếp": "次の列",
  "Tới hàng": "行へ移動",
  "Đang đọc tệp Excel": "Excelファイルを読み込み中…",
  "Ô trống": "空セル",
  "Chọn một ô để xem giá trị hoặc công thức.": "セルをクリックすると値や数式を確認できます。",
  "Vùng này chỉ có hàng hoặc cột đã ẩn.": "この範囲は非表示の行または列のみです。",
  "Số hàng": "行数",
  "Ảnh nhúng không hiển thị được trong bản xem trước. Hãy tải tệp gốc để xem đầy đủ.":
    "埋め込み画像はプレビュー表示できません。元ファイルをダウンロードしてください。",
  "Ảnh trong tài liệu": "文書内の画像",
  "Đang đọc tài liệu Word": "Word文書を読み込み中…",
  "Tài liệu chưa có nội dung hiển thị.": "表示可能なコンテンツがありません。",

  // === StructureConfigPage, ConfigTemplatesTab, ProjectInformationConfigTab, MonthlySummaryMetricsTab, ProjectFieldOrderEditor ===
  "Tên cột không được để trống.": "列名は必須です。",
  "Cột con phải thuộc một nhóm cha.": "子列は親グループに属している必要があります。",
  "Tên hiển thị không được để trống.": "表示名は必須です。",
  "Mã kỹ thuật của nhóm cha đã tồn tại.": "親グループの技術コードが既に存在します。",
  "Mã kỹ thuật của cột tháng đã tồn tại.": "月次列の技術コードが既に存在します。",
  "nhóm cột tổng hợp": "集計列グループ",
  "cột tháng": "月次列",
  "Xóa cột thông tin tổng hợp?": "集計表プロジェクト列を削除しますか？",
  "Xóa cột": "列を削除",
  "Đây chỉ là các vị trí hiển thị chung trên bảng tổng hợp. Cột không lưu giá trị và không xuất hiện trong Trình tạo công thức; mỗi dự án tự gán chỉ tiêu của mình vào một cột phù hợp.":
    "集計表上の共通表示スロットです。列自体は値を保持せず数式にも出ません。各プロジェクトから該当項目を割り当てます。",
  "Bố cục thông tin tổng hợp": "集計表プロジェクト列のレイアウト",
  "Sắp xếp theo nhóm cha, sau đó gán chỉ tiêu tại màn Quản lý dự án.":
    "親グループごとに並び替え、プロジェクト管理画面から各項目を割り当てます。",
  "Thêm cột": "列を追加",
  "Tên cột": "列名",
  "Mã ổn định": "固定コード",
  "Độ rộng": "幅",
  "Cột độc lập": "独立列",
  "Sửa cột": "列を編集",
  "Xóa cột (không xóa dữ liệu dự án)": "列を削除（プロジェクトデータは保持）",
  "Sửa cột thông tin tổng hợp": "集計表プロジェクト列を編集",
  "Thêm cột thông tin tổng hợp": "集計表プロジェクト列を追加",
  "Cột này chỉ định vị trí trên bảng tổng hợp. Sau khi lưu, vào Quản lý dự án để gán chỉ tiêu thật vào cột.":
    "集計表上の表示位置を定義します。保存後、プロジェクト管理から実際の項目を割り当ててください。",
  "Mã không đổi sau khi đã tạo.": "作成後は変更できません。",
  "Được tự sinh từ tên cột.": "列名から自動生成されます。",
  "Kiểu bố cục": "レイアウト種別",
  "Cột con trong nhóm": "グループ内の子列",
  "Nhóm cha": "親グループ",
  "Chọn nhóm": "グループを選択",
  "Độ rộng (px)": "列幅 (px)",
  "Để trống để dùng độ rộng mặc định.": "空欄の場合はデフォルト幅を使用します。",
  "Hiển thị trên bảng tổng hợp": "集計表に表示する",
  "Lưu cột": "列を保存",
  "Thêm nhóm cột": "列グループを追加",
  "Cột con": "子列数",
  "cột con": "子列",
  "dữ liệu 12 tháng": "12ヶ月データ",
  "công thức": "数式",
  "cấu hình dự án hoặc mẫu": "プロジェクトまたはテンプレート設定",
  "cấu hình tổng hợp": "集計表設定",
  "biểu đồ": "グラフ",
  "Thêm cột tháng": "月次列を追加",
  "Lịch làm việc năm": "稼働日カレンダー · 対象年:",
  "Nhập số ngày làm việc dùng chung cho mọi dự án. Mỗi năm có một bộ 12 tháng độc lập.":
    "全プロジェクト共通の月別稼働日数を入力します（年度ごとに独立して管理されます）。",
  "Mã kỹ thuật": "技術コード",
  "Mã hệ thống đã khóa để các cấu hình liên quan không bị thay đổi":
    "関連設定を保護するためシステムコードはロックされています",
  "Tự sinh từ tên hiển thị; không cần nhập": "表示名から自動生成されます（入力不要）",
  "Thứ tự cột thông tin tổng hợp": "集計表プロジェクト列の並び順",
  "Kéo nhóm cha hoặc cột độc lập để đổi thứ tự. Trong mỗi nhóm, kéo riêng các cột con để sắp xếp từ trái sang phải.":
    "親グループや独立列をドラッグして並び替えます。グループ内の子列も左から右へ並べ替えできます。",
  "Nhóm này chưa có cột con.": "このグループには子列がありません。",

  // ConfigTemplatesTab
  "Tên mẫu không được để trống.": "テンプレート名は必須です。",
  "Mẫu cấu hình dự án": "プロジェクトテンプレート一覧",
  "Mẫu lưu bố cục và công thức dùng chung. Dự án có thể chỉnh bố cục riêng; công thức mẫu chỉ áp dụng khi dự án chưa có công thức riêng.":
    "共通のレイアウトと数式を保持します。プロジェクト独自の調整が可能で、固有数式がない範囲にテンプレート数式が適用されます。",
  "Thêm mẫu": "テンプレートを追加",
  "Lấy cấu hình từ dự án": "プロジェクトから構成を取り込む",
  "Tạo mẫu từ dự án": "プロジェクトからテンプレートを作成",
  "Chưa có mẫu. Hãy tạo mẫu mới hoặc lấy từ một dự án đã cấu hình.":
    "テンプレートがまだありません。新規作成するか既存プロジェクトから作成してください。",
  "Xóa mẫu?": "テンプレートを削除しますか？",
  "Xóa mẫu": "テンプレートを削除",
  "Bảng trống để tự cấu hình": "空のテンプレート（個別構成用）",
  "Bấm “Cấu hình công thức” bên dưới để chỉnh công thức dùng chung của mẫu này.":
    "下の「数式を設定」からこのテンプレート共通の数式を編集できます。",
  "Sửa mẫu": "テンプレートを編集",
  "Sửa mẫu cấu hình": "テンプレートを編集",
  "Thêm mẫu cấu hình": "新規テンプレートを作成",
  "Tên mẫu": "テンプレート名",
  "Tên riêng giúp người dùng hiểu đúng nghiệp vụ; cột chung quyết định vị trí trên bảng tổng hợp.":
    "表示名は業務に合わせて設定し、集計表列は全体表上の表示位置を決めます。",
  "Tên trong dự án": "プロジェクト内の名称",
  "Chỉ tiêu theo tháng của mẫu": "テンプレートの月次項目",
  "Các dự án dùng mẫu sẽ kế thừa những chỉ tiêu, cột nhập và ánh xạ dưới đây.":
    "このテンプレートを使うプロジェクトは以下の月次項目・入力列・集計指標を継承します。",
  "Thêm chỉ tiêu": "項目を追加",
  "Mẫu chưa có chỉ tiêu theo tháng. Hãy thêm chỉ tiêu đầu tiên.":
    "月次項目がまだありません。最初の項目を追加してください。",
  "Định nghĩa kỹ thuật này đang được mẫu khác dùng chung. Bạn vẫn có thể đổi tên và hậu tố riêng cho mẫu này.":
    "この項目定義は他のテンプレートとも共有されています。このテンプレート専用の表示名・単位に変更できます。",
  "Sửa kiểu dữ liệu và cách nhập": "データ型と入力方法を編集",
  "Bỏ chỉ tiêu khỏi mẫu": "テンプレートから項目を外す",
  "Chỉ tiêu tổng hợp": "集計指標",
  "Không tổng hợp": "集計しない",
  "Tạo mẫu và chuyển dự án": "テンプレート作成＆プロジェクト変換",
  "Lưu mẫu": "テンプレートを保存",
  "Sửa định nghĩa chỉ tiêu": "項目定義を編集",
  "Thêm chỉ tiêu cho mẫu": "テンプレートに項目を追加",
  "Lưu chỉ tiêu": "項目を保存",
  "Thêm vào mẫu": "テンプレートに追加",

  // MonthlySummaryMetricsTab
  "Chỉ tiêu bảng tổng hợp": "集計表の共通指標",
  "Chưa có số dự án ánh xạ": "割当プロジェクト数なし",
  "Ánh xạ, công thức và biểu đồ đã lưu vẫn dùng chỉ tiêu này.":
    "既存の割当・数式・グラフでは引き続きこの指標が使用されます。",
  "Cho phép chọn mới": "新規選択を許可",
  "Sửa chỉ tiêu": "指標を編集",
  "Sửa chỉ tiêu tổng hợp": "集計指標を編集",
  "Thêm chỉ tiêu tổng hợp": "集計指標を追加",

  // ProjectInformationConfigTab
  "Nhập tên và chọn danh mục cha.": "名称を入力し、親カテゴリを選択してください。",
  "Thông tin chung của dự án": "プロジェクト基本情報設定",
  "Danh mục và bố cục dùng chung cho form tạo, chỉnh sửa và xem dự án.":
    "作成・編集・閲覧画面で共通利用されるマスター区分とレイアウト設定です。",
  "Danh mục phân loại": "区分・部署マスター",
  "Bố cục và trường thông tin": "基本項目と表示順",
  "Loại danh mục": "マスター種別",
  "Danh mục đang được dùng; có thể ngừng sử dụng.":
    "使用中のため削除できません（使用停止に切替可能）。",
  "Xóa danh mục": "マスターを削除",
  "Chưa có danh mục. Thêm danh mục để lựa chọn khi tạo dự án.":
    "マスター項目がまだありません。プロジェクト作成時に選べるよう追加してください。",
  "Tên dự án và tháng bắt đầu luôn được hiển thị và bắt buộc. Các trường còn lại có thể đổi tên, sắp xếp hoặc ẩn.":
    "「プロジェクト名」と「開始月」は常に表示・必須です。その他の項目は名称変更・並び替え・非表示が可能です。",
  "Tên danh mục": "マスター名称",
  "Cho phép chọn khi tạo dự án": "新規作成時に選択可能にする",
  "Xóa danh mục?": "マスター項目を削除しますか？",

  // === Charts (ChartCard, ChartEditorDialog, ProjectChartsPanel, FlexibleChart, PieChart) ===
  "Phạm vi biểu đồ": "グラフの対象範囲",
  "Biểu đồ tròn": "円グラフ",
  "Vành khuyên": "ドーナツグラフ",
  "Biểu đồ vành khuyên": "ドーナツグラフ",
  "Biểu đồ kết hợp": "複合グラフ",
  "Thanh ngang": "横棒グラフ",
  "Theo tháng": "月別",
  "Theo dự án": "プロジェクト別",
  "Chưa chọn dự án": "プロジェクト未選択",
  "Sửa biểu đồ": "グラフを編集",
  "Xóa biểu đồ": "グラフを削除",
  "Tên biểu đồ không được để trống.": "グラフ名は必須です。",
  "Biểu đồ cần ít nhất một chuỗi dữ liệu.": "少なくとも1つのデータ系列が必要です。",
  "Có chuỗi chưa chọn đủ nguồn dữ liệu.": "データソースが未設定の系列があります。",
  "Đã lưu biểu đồ.": "グラフを保存しました。",
  "Chưa lưu được biểu đồ.": "グラフを保存できませんでした。",
  "Cấu hình biểu đồ theo dự án": "プロジェクト別グラフの設定",
  "Cấu hình biểu đồ tổng hợp": "集計グラフの設定",
  "Thông tin chung": "基本設定",
  "Biểu đồ chỉ chọn kết quả đã được tính; công thức vẫn quản lý tại phần tổng hợp.":
    "計算済みの結果を選択して描画します（数式自体は集計設定で管理されます）。",
  "Tên biểu đồ": "グラフ名",
  "Loại biểu đồ": "グラフ種類",
  "Cột, đường, vùng hoặc điểm": "棒・折れ線・面・散布図",
  "Nhóm dữ liệu theo": "横軸（カテゴリ）",
  "Dự án dùng để xem trước": "プレビュー対象プロジェクト",
  "Phạm vi dự án": "対象プロジェクト範囲",
  "Theo bộ lọc trang": "画面フィルターに連動",
  "Tất cả dự án": "全プロジェクト",
  "Nửa trang": "半幅（2列表示）",
  "Toàn trang": "全幅（1列表示）",
  "Chiều cao": "高さ",
  "Thấp": "低い",
  "Vừa": "標準",
  "Hướng biểu đồ": "グラフ方向",
  "Dọc": "縦向き",
  "Tự động theo số lượng": "件数に応じて自動",
  "Sắp xếp dự án": "プロジェクト並び順",
  "Giá trị cao xuống thấp": "大きい順（降順）",
  "Giá trị thấp lên cao": "小さい順（昇順）",
  "Thứ tự dự án hiện tại": "現在の並び順",
  "Cách xếp các chuỗi cột": "棒グラフの並べ方",
  "Đặt cạnh nhau để so sánh": "集合縦棒（並列比較）",
  "Chồng lên nhau để xem cơ cấu": "積み上げ縦棒（構成比）",
  "Số lát cắt tối đa": "最大セグメント数",
  "Gộp phần còn lại thành Khác": "残りを「その他」にまとめる",
  "Chuỗi dữ liệu": "データ系列",
  "Mỗi chuỗi là một đường hoặc một nhóm cột.": "各系列が1本の折れ線または棒グループになります。",
  "Thêm chuỗi": "系列を追加",
  "Biểu đồ tròn chỉ dùng chuỗi đầu tiên. Các chuỗi còn lại được giữ lại để không mất cấu hình khi chuyển về biểu đồ thường.":
    "円グラフでは最初の系列のみ描画されます（通常グラフへ戻す際のため他系列も保持されます）。",
  "Chuỗi": "系列",
  "Chuỗi 1": "系列 1",
  "Lấy trực tiếp dữ liệu từng tháng của dự án đang chọn.":
    "選択中プロジェクトの月次データを直接参照します。",
  "Dòng tổng hợp nguồn": "参照元の集計行",
  "Nguồn so sánh dự án": "プロジェクト比較データ元",
  "Kết quả cột tổng hợp": "年間集計列の結果",
  "Giá trị của một tháng": "特定月の値",
  "Cột tổng hợp nguồn": "参照元の集計列",
  "Tháng lấy dữ liệu": "参照月",
  "Trường dữ liệu": "データ項目",
  "Cột dữ liệu": "列区分",
  "Cách vẽ": "描画タイプ",
  "Lát cắt": "スライス",
  "Đường": "折れ線",
  "Vùng": "面",
  "Điểm": "ポイント",
  "Trục giá trị": "値軸",
  "Bên trái": "左軸",
  "Bên phải": "右軸",
  "Màu": "色",
  "Hiện giá trị": "データラベルを表示",
  "Có nhiều hậu tố trên cùng trục": "同じ軸に複数の単位が混在しています（軸：",
  "Biểu đồ chưa đặt tên": "無題のグラフ",
  "Lưu biểu đồ": "グラフを保存",
  "Chưa có dữ liệu phù hợp với cấu hình": "設定に一致するデータがありません",
  "Tổng": "合計",
  "Biểu đồ tròn chỉ hiển thị các giá trị lớn hơn 0":
    "円グラフは0より大きい値のみ表示されます",
  "Tỷ trọng": "構成比",
  "Biểu đồ dự án": "プロジェクトグラフ",
  "Dữ liệu của": "対象データ：",
  "Thêm biểu đồ": "グラフを追加",
  "Chưa có biểu đồ dự án": "プロジェクトグラフがまだありません",
  "Tạo biểu đồ từ các hàng dữ liệu 12 tháng của dự án.":
    "プロジェクトの12ヶ月データ行からグラフを作成できます。",
  "Xóa biểu đồ?": "グラフを削除しますか？",
  "Biểu đồ mới": "新規グラフ",

  // === SummaryConfigTab ===
  "Tên cột tổng hợp không được để trống.": "集計列名は必須です。",
  "Hãy chọn ít nhất một cột kết quả.": "少なくとも1つの結果列を選択してください。",
  "Tên dòng tổng hợp không được để trống.": "集計行名は必須です。",
  "Hãy chọn ít nhất cột tháng hoặc một cột tổng hợp để áp dụng.":
    "月次列または集計列を少なくとも1つ選択してください。",
  "Chọn một cột hoặc dòng tổng hợp, sau đó bấm vào ô cần cấu hình. Mỗi trường và cột kết quả có một công thức riêng.":
    "集計列または集計行を選択し、設定するセルをクリックしてください。指標×列ごとに個別の数式を設定できます。",
  "Kết quả năm": "年間集計",
  "ô đã cấu hình": "セル設定済み",
  "Thêm cột tổng hợp": "集計列を追加",
  "Thêm dòng tổng hợp": "集計行を追加",
  "Chưa có cột tổng hợp.": "集計列がまだありません。",
  "Chưa có dòng tổng hợp.": "集計行がまだありません。",
  "Hãy thêm một cột hoặc dòng tổng hợp để bắt đầu.":
    "集計列または集計行を追加して開始してください。",
  "Vùng tổng hợp": "集計エリア",
  "các cột tháng": "月次列",
  "Bấm trực tiếp vào một ô để xem hoặc chỉnh công thức của đúng ô đó.":
    "セルをクリックすると、そのセルの数式を確認・編集できます。",
  "Sửa cột tổng hợp": "集計列を編集",
  "Cột kết quả bên trong": "含める月次列",
  "Phạm vi tháng mặc định khi chèn field": "項目挿入時のデフォルト対象月",
  "Đây chỉ là giá trị gợi ý khi tạo công thức mới. Công thức của từng field vẫn có thể chọn khoảng tháng khác.":
    "新規数式作成時の初期値です。数式ごとに別の期間を指定することも可能です。",
  "Dùng làm cột kết quả năm trên trang dự án":
    "プロジェクト詳細画面の年間集計列として表示する",
  "Sửa dòng tổng hợp": "集計行を編集",
  "Tên dòng": "行名",
  "Hiển thị dưới các cột tháng": "各月列の下に表示する",
  "Áp dụng cho cột tổng hợp": "対象となる集計列",
  "Công thức của dòng sẽ dùng lại cho các cột đã chọn. Ở ô giao, hệ thống tổng hợp kết quả cột của từng dự án thay vì tính lại trực tiếp từ dữ liệu tháng.":
    "選択した集計列でも同じ行の数式が適用されます。交差セルでは各プロジェクトの集計列結果を集計します。",
  "Lưu dòng": "行を保存",
  "Ngoặc đóng không hợp lệ.": "閉じ括弧の位置が不正です。",
  "Công thức tạo vòng lặp giữa các kết quả tổng hợp.":
    "集計結果同士で循環参照が発生しています。",
  "Công thức tổng hợp phải trả về một giá trị, hãy dùng SUM, AVG, LAST…":
    "集計数式は単一値を返す必要があります（SUM、AVG、LAST等を使用してください）。",
  "Đã lưu công thức tổng hợp.": "集計数式を保存しました。",
  "Đã xóa công thức tổng hợp.": "集計数式を削除しました。",
  "Sửa công thức tổng hợp": "集計数式を編集",
  "Tạo công thức tổng hợp": "集計数式を作成",
  "Công thức tổng hợp": "集計数式",
  "Soạn biểu thức": "数式を入力",
  "Xóa công thức": "数式を削除",
  "Không thể tự tham chiếu chính ô tổng hợp đang cấu hình ở cùng kỳ.":
    "同じ期の自分自身の集計セルを直接参照することはできません。",
  "Công thức dòng tổng hợp chỉ hỗ trợ kỳ Tháng hiện tại, Tháng trước hoặc Từ đầu năm đến hiện tại.":
    "集計行の数式では「当月」「前月」「年初来累計」のみ指定可能です。",
  "Thiếu": "不足：",
  "dấu ) ở cuối công thức. Khi lưu, hệ thống sẽ tự bổ sung.":
    "個の「)」が末尾に不足しています。保存時に自動補完されます。",
  "dấu ) ở cuối công thức. Nếu bấm lưu, hệ thống sẽ tự bổ sung.":
    "個の「)」が末尾に不足しています。保存時に自動補完されます。",
  "Dấu ) tại vị trí": "位置",
  "không có dấu ( tương ứng.": "の「)」に対応する「(」がありません。",
  "không có dấu ( tương ứng. Dấu lỗi đã được đánh dấu trong công thức.":
    "の「)」に対応する「(」がありません（該当箇所を強調表示しています）。",
  "Bấm đúp vào tham chiếu để sửa. Chọn tham chiếu rồi nhấn Delete để xóa. Ctrl+Z để hoàn tác.":
    "参照チップをダブルクリックで編集、選択してDeleteで削除、Ctrl+Zで元に戻せます。",
  "Lưu công thức": "数式を保存",
  "2 · Chọn dữ liệu": "2 · 参照データを選択",
  "Tìm trường dữ liệu": "項目を検索",
  "Nhập tên, mã hoặc hậu tố": "名称・コード・単位で検索",
  "Kết quả tổng hợp": "他の集計結果",
  "Chèn kết quả đã tính của một dòng hoặc cột tổng hợp khác.":
    "別の集計行または集計列の計算結果を挿入します。",
  "Dòng tổng hợp": "集計行",
  "Cột tổng hợp": "集計列",
  "3 · Hàm và toán tử": "3 · 関数と演算子",
  "Gõ trực tiếp số, dấu": "数値・記号",
  "Thay đổi tham chiếu": "参照条件を変更",
  "Thiết lập cột, thời điểm và phạm vi dự án cho trường dữ liệu được chèn tiếp theo.":
    "次に挿入する参照項目の列・期間・対象範囲を設定します。",
  "Đóng thay đổi tham chiếu": "参照設定を閉じる",
  "Cột tham chiếu": "参照列",
  "Thời điểm tham chiếu": "参照期間",
  "Dòng lũy kế có thể lấy kết quả của chính nó ở tháng trước.":
    "累計行では前月の自分自身の結果を参照できます。",
  "Khoảng tháng": "期間範囲",
  "Các tháng đã chọn": "指定月のリスト",
  "Các tháng được chọn": "指定月のリスト",
  "Từ tháng": "開始月",
  "Đến tháng": "終了月",
  "Tháng được chọn": "選択月",
  "Xóa công thức tổng hợp?": "集計数式を削除しますか？",
  "Bạn sắp xóa công thức đã lưu tại:": "以下の保存済み数式を削除します：",
  "Sau khi xóa, ô này sẽ chuyển thành “Chưa cấu hình” và không còn được tính trong vùng tổng hợp. Thao tác này không xóa trường dữ liệu nguồn.":
    "削除するとこのセルは「未設定」となり集計対象外になります（元データ項目は削除されません）。",
  "Kết quả xem thử": "計算プレビュー",
  "Chi tiết kết quả xem thử": "計算プレビューの詳細",
  "Kiểm tra với dữ liệu thật": "実データでの計算チェック",
  "Vị trí nhận kết quả:": "結果の出力先：",
  "Dự án kiểm tra": "検証用プロジェクト",
  "Ở bảng tổng hợp, công thức chỉ dùng các dự án theo bộ lọc. Trang cấu hình chưa áp dụng bộ lọc nên phần xem trước dùng toàn bộ dự án trong năm.":
    "集計表ではフィルター結果のみ集計されます。この設定画面では年度の全プロジェクトでプレビューします。",
  "Công thức này tổng hợp dữ liệu của tất cả dự án trong năm.":
    "この数式は対象年度の全プロジェクトデータを集計します。",
  "Tháng ngữ cảnh": "基準月",
  "Dùng cho Tháng hiện tại, Tháng trước hoặc Từ đầu năm đến tháng này.":
    "「当月」「前月」「年初来累計」の基準となる月です。",
  "Công thức đang kiểm tra": "検証中の数式",
  "Công thức hợp lệ": "有効な数式です",
  "Công thức vẫn được tính và đang dùng": "計算は実行され、未入力セル",
  "giá trị chưa nhập như số 0.": "件を0として扱っています。",
  "Dữ liệu thực tế tham gia phép tính": "計算に使用された実データ",
  "Ẩn kết quả các dự án": "全プロジェクトの結果を隠す",
  "Kiểm tra tất cả dự án": "全プロジェクトで検証",

  // === FormulaConfigPage, FormulaReferenceDialog, FormulaExpressionEditor, MonthlyFormulaPreview ===
  "Đóng trình soạn công thức": "数式エディタを閉じる",
  "Biểu thức công thức": "数式",
  "Gõ dấu ( để tự đóng ngoặc; hoặc gõ đúng tên hàm rồi nhấn phím cách hoặc Tab. Chọn hàm sẽ chèn đủ ().":
    "「(」で括弧を自動補完、または関数名入力後にSpace/Tabで挿入できます。",
  "Chọn trường dữ liệu.": "データ項目を選択してください。",
  "Chọn ít nhất một tháng.": "少なくとも1つの月を選択してください。",
  "Tháng bắt đầu phải đứng trước hoặc trùng tháng kết thúc.":
    "開始月は終了月以前に設定してください。",
  "Độ lệch phải là số nguyên từ -12 đến 12.": "オフセットは-12〜12の整数で入力してください。",
  "Sửa tham chiếu": "参照を編集",
  "Trường hiện tại không khả dụng": "現在の項目は利用できません",
  "Thời điểm": "期間",
  "Tháng cố định": "固定月",
  "Lệch số tháng": "月オフセット",
  "Số tháng lệch": "オフセット月数",
  "Cập nhật tham chiếu": "参照を更新",
  "Kết quả theo tháng": "月別計算プレビュー",
  "Đang tính kết quả theo tháng…": "月別の計算結果を読み込み中…",
  "Đang tải cấu hình công thức…": "数式設定を読み込み中…",
  "Chưa có dự án để xem thử công thức.": "数式を検証するプロジェクトがありません。",
  "Công thức mẫu": "テンプレート数式",
  "Cấu hình nền": "基本設定",
  "cấu hình nền": "基本設定",
  "Công thức nền": "基本数式",
  "công thức nền": "基本数式",
  "Không thể dùng chính trường đang tính làm dữ liệu đầu vào.":
    "計算対象の項目自身を入力として参照することはできません。",
  "Không thể dùng chính trường đang tính trong cùng cột ở tháng hiện tại.":
    "当月・同じ列の自分自身を参照することはできません。",
  "Công thức trùng với mẫu nên cấu hình riêng đã được gỡ bỏ.":
    "テンプレートと同一の数式のため、個別上書き設定を解除しました。",
  "Công thức không khác mẫu nên không tạo cấu hình riêng.":
    "テンプレートと同一の数式のため、個別設定は作成されませんでした。",
  "dự án đã chọn": "選択中のプロジェクト",
  "Chưa lưu được công thức.": "数式を保存できませんでした。",
  "Kết quả là một chuỗi giá trị. Hãy dùng SUM/AVG/MIN/MAX để đưa về một giá trị trước khi gán.":
    "結果が配列になっています。SUM/AVG/MIN/MAX等で単一値に集約してください。",
  "Kiểu kết quả của công thức không phù hợp với kiểu dữ liệu của trường đích.":
    "数式の結果型が対象項目のデータ型と一致しません。",
  "Hãy chọn dự án cần áp dụng công thức riêng.":
    "個別数式を適用するプロジェクトを選択してください。",
  "Hãy chọn cột nhận kết quả.": "結果を表示する列を選択してください。",
  "Công thức chưa hoàn chỉnh hoặc sai kiểu dữ liệu.":
    "数式が不完全か、データ型が一致しません。",
  "đã chọn": "選択済み",
  "Đã xóa cấu hình riêng. Dự án đã quay lại sử dụng công thức của mẫu.":
    "個別数式を削除し、テンプレート数式に戻しました。",
  "Đã xóa cấu hình riêng. Mẫu hiện chưa có công thức thay thế cho trường này.":
    "個別数式を削除しました（テンプレート側に代替数式はありません）。",
  "Đang được thay thế bởi công thức riêng": "個別数式で上書き中",
  "Toàn bộ dự án": "プロジェクト全体",
  "Đang dùng mẫu và công thức riêng": "テンプレート＋個別数式を併用中",
  "Đang dùng công thức riêng": "個別数式を使用中",
  "Đang dùng công thức nền": "基本数式を使用中",
  "Công thức riêng của dự án": "プロジェクト固有の数式",
  "Chưa chọn trường": "項目未選択",
  "Các tháng chưa có công thức riêng": "個別上書きのない月",
  "Công thức nền đang ở chế độ chỉ xem.": "基本数式は閲覧専用です。",
  "Chưa chọn trường cần tính.": "計算対象の項目が未選択です。",
  "Chưa chọn cột nhận kết quả.": "結果列が未選択です。",
  "Chưa chọn tháng áp dụng.": "適用月が未選択です。",
  "Chưa chọn dự án áp dụng.": "対象プロジェクトが未選択です。",
  "Công thức đang để trống.": "数式が空です。",
  "Công thức chưa có thay đổi.": "数式に変更がありません。",
  "Công thức có dấu ngoặc đóng không hợp lệ.": "閉じ括弧の位置が不正です。",
  "Mẫu cấu hình": "テンプレート",
  "Chọn mẫu cần sửa": "編集するテンプレートを選択",
  "Dự án đang cấu hình": "設定中のプロジェクト",
  "Nhập mã hoặc hạng mục để tìm": "コードや項目で検索",
  "Trường cần tính": "計算対象項目",
  "Cột nhận kết quả": "結果出力列",
  "Mẫu này chưa có trường dữ liệu. Hãy thêm trường vào mẫu trong Cấu hình dữ liệu trước khi tạo công thức.":
    "このテンプレートには項目がまだありません。先に構造設定から項目を追加してください。",
  "Công thức đang áp dụng": "現在適用中の数式",
  "Áp dụng toàn bộ dự án": "プロジェクト全体に適用",
  "Chưa có công thức cho phạm vi này": "この範囲の数式は未設定です",
  "Nếu dùng lại mẫu, hệ thống sẽ áp dụng công thức này":
    "テンプレートに戻すと、以下の数式が適用されます",
  "Sửa công thức riêng": "個別数式を編集",
  "Dùng lại công thức mẫu…": "テンプレート数式に戻す…",
  "Quay lại công thức mẫu…": "テンプレート数式に戻す…",
  "Xóa cấu hình riêng…": "個別設定を削除…",
  "Xóa công thức riêng…": "個別数式を削除…",
  "Tùy chỉnh riêng": "個別カスタム",
  "Tạo công thức riêng": "個別数式を作成",
  "Mẫu chưa có công thức cho trường và cột này.":
    "テンプレートにこの項目・列の数式はまだ設定されていません。",
  "Các phạm vi đã có công thức riêng sẽ không bị ghi đè; phần còn lại vẫn kế thừa công thức của mẫu.":
    "個別数式が設定されている範囲は上書きされず、残りの範囲のみテンプレート数式を継承します。",
  "Sửa công thức mẫu": "テンプレート数式を編集",
  "Tạo công thức mẫu": "テンプレート数式を作成",
  "Xóa công thức khỏi mẫu": "テンプレートから数式を削除",
  "Xóa công thức khỏi mẫu?": "テンプレートから数式を削除しますか？",
  "Các dự án đang kế thừa mẫu sẽ không còn được tính tự động ở phạm vi này. Công thức riêng của từng dự án vẫn được giữ nguyên.":
    "テンプレートを継承しているプロジェクトではこの範囲の自動計算が停止します（各プロジェクトの個別数式は保持されます）。",
  "CÔNG THỨC SẼ BỊ XÓA": "削除される数式",
  "Áp dụng tất cả các tháng chưa ghi đè": "未上書きのすべての月に適用",
  "Áp dụng toàn bộ dự án chưa ghi đè": "未上書きの全プロジェクトに適用",
  "Giữ lại công thức": "数式を残す",
  "Dùng lại công thức mẫu?": "テンプレート数式に戻しますか？",
  "Xóa cấu hình riêng?": "個別設定を削除しますか？",
  "Kiểm tra thay đổi trước khi xóa cấu hình riêng của dự án này.":
    "個別設定を削除する前に変更内容を確認してください。",
  "Đang áp dụng · cấu hình riêng": "適用中・個別設定",
  "Sau khi quay lại ·": "復元後・",
  "Mẫu hiện chưa có công thức cho trường này. Sau khi xóa cấu hình riêng, trường sẽ không còn được tính tự động.":
    "テンプレートにこの項目の数式はありません。個別設定を削除すると自動計算されなくなります。",
  "Cấu hình riêng sẽ bị xóa. Thao tác này không sửa công thức của mẫu và không ảnh hưởng đến các dự án khác.":
    "個別設定のみ削除されます。テンプレートや他のプロジェクトには影響しません。",
  "Xóa công thức riêng và dùng mẫu": "個別数式を削除してテンプレートに戻す",
  "Xóa cấu hình riêng": "個別設定を削除",
  "Đang sửa công thức riêng": "個別数式を編集中",
  "Về công thức dự án": "プロジェクト数式に戻る",
  "Công thức của": "対象数式：",
  "trường đang chọn": "選択中の項目",
  "Công thức nền · chỉ xem": "基本数式・閲覧専用",
  "Đang bị công thức riêng thay thế": "個別数式で上書き中",
  "Đang áp dụng": "適用中",
  "Mẫu chưa có công thức cho trường này": "テンプレートにこの項目の数式がありません",
  "Công thức riêng": "個別数式",
  "Thêm công thức riêng": "個別数式を追加",
  "Tùy chỉnh riêng cho dự án này": "このプロジェクト専用のカスタマイズ",
  "Chọn tháng áp dụng": "適用月を選択",
  "Công thức riêng chỉ thay thế công thức chung tại những tháng được chọn.":
    "個別数式は選択された月のみ共通数式を上書きします。",
  "Đóng chọn tháng áp dụng": "適用月選択を閉じる",
  "Tháng áp dụng": "適用月",
  "Cấu hình mới sẽ thay thế": "新しい設定は旧数式の",
  "trong công thức cũ. Những tháng không giao nhau vẫn được giữ nguyên.":
    "を置き換えます。重複しない月はそのまま保持されます。",
  "Thiết lập cột và thời điểm cho trường dữ liệu được chèn tiếp theo.":
    "次に挿入する参照項目の列と期間を設定します。",
  "Trường tháng được chèn tiếp theo sẽ đọc từ cột này.":
    "次に挿入する月次項目はこの列の値を参照します。",
  "N tháng trước/sau": "Nヶ月前/後",
  "Một tháng cụ thể": "特定の月",
  "Danh sách tháng": "指定月リスト",
  "Khoảng cách tháng (âm = trước)": "月オフセット（負＝過去）",
  "Tháng tham chiếu": "参照月",
  "Danh sách tháng tham chiếu": "参照月のリスト",
  "Chỉ hiện thông tin dự án": "プロジェクト項目のみ表示",
  "Dùng thêm dữ liệu theo tháng": "月次データも含めて表示",
  "Trường chung:": "共通項目：",
  "Phạm vi:": "範囲：",
  "Có dữ liệu tại:": "データあり：",
  "Công thức:": "数式：",
  "1 · Công thức mẫu": "1 · テンプレート数式",
  "Đang tải số dự án chịu ảnh hưởng…": "影響するプロジェクト数を確認中…",
  "Chưa tải được số dự án chịu ảnh hưởng. Thay đổi sẽ áp dụng ở các phần đang dùng công thức mẫu.":
    "影響件数を取得できませんでした。変更はテンプレート数式を使用中の範囲に適用されます。",
  "ROUND, ROUNDUP và ROUNDDOWN thay đổi giá trị tính toán thật nên các công thức phụ thuộc cũng nhận giá trị đã làm tròn. Nếu chỉ muốn giao diện bớt số lẻ, hãy cấu hình “Số lẻ khi hiển thị” của trường.":
    "ROUND / ROUNDUP / ROUNDDOWN は実際の計算値を丸めるため後続の数式にも影響します。表示桁数のみ調整したい場合は項目の「小数点以下の桁数」を設定してください。",
  "Không thể tham chiếu chính ô đang tính.": "計算中のセル自身は参照できません。",
  "Trường này chưa được cấu hình cho cột đã chọn.":
    "この項目は選択した列に設定されていません。",
  "SẼ LƯU CHO": "保存先",
  "Chưa thể lưu:": "保存できません：",
  "Lưu công thức mẫu": "テンプレート数式を保存",
  "Cập nhật ghi đè": "個別上書きを更新",
  "Biểu thức nội bộ": "内部数式コード",
  "Kiểm tra dữ liệu đầu vào và ngữ cảnh được dùng trong phép tính.":
    "計算に使用された入力値とコンテキストを確認します。",
  "Đóng chi tiết kết quả": "計算詳細を閉じる",
  "Dữ liệu dự án dùng để xem thử": "プレビューに使用するプロジェクト",
  "Chưa có dự án dùng mẫu này để xem thử.":
    "このテンプレートを使用する検証用プロジェクトがまだありません。",
  "Tháng xem thử": "プレビュー基準月",
  "dữ liệu chưa nhập đang được dùng như 0:": "件の未入力データを0として扱っています：",
  "Chưa có dữ liệu tham chiếu": "参照データなし",

  // === Function catalog descriptions (formula/function-catalog.ts) ===
  "Number hoặc chuỗi số": "数値または数値配列",
  "Làm tròn theo số chữ số như Excel": "Excelと同様に指定桁数で四捨五入します",
  "Làm tròn ra xa 0": "0から離れる方向へ切り上げます",
  "Làm tròn về 0": "0の方向へ切り捨てます",
  "Lấy giá trị tuyệt đối": "絶対値を返します",
  "Chọn giá trị theo điều kiện": "条件に応じて値を返します",
  "Dùng giá trị thay thế khi biểu thức bị lỗi": "数式がエラーの場合に代替値を返します",
  "Đúng khi tất cả điều kiện đều đúng": "すべての条件が真のとき真を返します",
  "Đúng khi có ít nhất một điều kiện đúng": "いずれかの条件が真のとき真を返します",
  "Đảo ngược điều kiện": "論理値を反転します",
  "Kiểm tra giá trị có đang trống hay không": "値が空白かどうかを判定します",
  "Kiểm tra giá trị có phải là số hay không": "値が数値かどうかを判定します",
  "Kiểm tra giá trị có phải là văn bản hay không": "値がテキストかどうかを判定します",
  "Cộng các số hoặc chuỗi số": "数値または範囲の合計を計算します",
  "Tính trung bình cộng": "平均値を計算します",
  "Lấy giá trị nhỏ nhất": "最小値を返します",
  "Lấy giá trị lớn nhất": "最大値を返します",
  "Đếm các giá trị số": "数値の個数を数えます",
  "Nhân các phần tử tương ứng rồi cộng kết quả": "対応する要素同士の積の合計を計算します",
  "Lấy giá trị cuối cùng khác trống trong chuỗi tháng (hàm của hệ thống)":
    "月次系列の最後の非空白値を取得します（システム関数）",
  "Tính tổng lũy kế theo tháng (hàm của hệ thống)":
    "月別の累計値を計算します（システム関数）",

  // === Clipboard, context, services, root ===
  "Nội dung dán có ô văn bản chưa đóng dấu ngoặc kép.":
    "貼り付けデータに閉じられていない引用符があります。",
  "Ngày phải theo định dạng DD/MM/YYYY hoặc YYYY-MM-DD.":
    "日付は DD/MM/YYYY または YYYY-MM-DD 形式で入力してください。",
  "Giá trị phải là Có hoặc Không.": "値は「あり」または「なし」で入力してください。",
  "Giá trị phải là số.": "数値で入力してください。",
  "Đang tạo mẫu và chuyển dự án…": "テンプレート作成とプロジェクト変換を実行中…",
  "Đang đồng bộ dữ liệu": "データを同期中…",
  "Chưa đồng bộ:": "未同期：",
  "Có bản nháp chưa lưu ở trang khác. Bản nháp vẫn được giữ trong phiên; quay lại trang đó để thử lưu hoặc tải bản máy chủ.":
    "別画面に未保存の変更があります。セッション内では保持されているため、元の画面に戻って保存または再読込してください。",
  "Chưa tải được kết quả tính:": "計算結果を取得できませんでした：",
  "Đang tải dữ liệu của trang…": "ページデータを読み込み中…",
  "Bỏ bản nháp và tải bản máy chủ?": "未保存の変更を破棄してサーバー版を読み込みますか？",
  "Các thay đổi chưa đồng bộ trên trang này sẽ bị hủy và thay bằng dữ liệu mới nhất trên máy chủ.":
    "この画面の未同期変更は破棄され、サーバーの最新データに置き換わります。",
  "Đã xảy ra lỗi": "エラーが発生しました",
  "Hệ thống gặp lỗi ngoài dự kiến.": "予期しないエラーが発生しました。",
  "Lỗi": "エラー",
  "Không tìm thấy trang được yêu cầu.": "お探しのページが見つかりません。",
  "Không kết nối được máy chủ. Bản nháp được giữ trong phiên này.":
    "サーバーに接続できません。変更はこのセッション内で保持されます。",
  "Không kết nối được máy chủ để xuất báo cáo.":
    "レポート出力サーバーに接続できません。",
  "Không kết nối được máy chủ. Hãy kiểm tra backend rồi thử lại.":
    "サーバーに接続できません。バックエンドの状態を確認して再試行してください。",
  "Không kết nối được máy chủ bản dịch.": "翻訳サーバーに接続できません。",
  "Đang chuyển dự án sang mẫu. Hãy chờ hoàn tất.":
    "プロジェクトをテンプレートへ変換中です。完了までお待ちください。",
  "Dữ liệu chưa tải xong.": "データの読み込みが完了していません。",
  "Chưa tải xong dữ liệu.": "データの読み込みが完了していません。",
  "Dự án không còn tồn tại.": "プロジェクトが存在しません。",
  "Hãy mở lại bản xem trước từ dữ liệu máy chủ.":
    "サーバーデータからプレビューを再度開いてください。",
  "Dữ liệu đã thay đổi. Hãy mở lại bản xem trước.":
    "データが更新されました。プレビューを再度開いてください。",
  "Công thức tham chiếu trường của dự án khác.":
    "別プロジェクトの項目を参照する数式が含まれています。",

  // === Mảnh câu ghép phổ biến trong JSX ===
  "” sẽ bị xóa. Các dự án đang hoạt động phải ngừng dùng mẫu trước khi xóa.":
    "」を削除します。稼働中のプロジェクトがある場合は先にテンプレートを解除してください。",
  "Mẫu “": "テンプレート「",
  "Cột “": "列「",
  "” sẽ bị xóa khỏi bảng tổng hợp. Chỉ tiêu và dữ liệu của từng dự án vẫn được giữ nguyên.":
    "」を集計表から削除します。各プロジェクトの項目とデータは保持されます。",
  "Danh mục “": "マスター「",
  "” sẽ bị xóa khỏi cấu hình.": "」を設定から削除します。",
  "Biểu đồ “": "グラフ「",
  "” sẽ bị xóa. Dữ liệu và công thức nguồn không bị ảnh hưởng.":
    "」を削除します。元データや数式には影響しません。",
  "; bố cục biểu đồ dùng chung cho màn hình chi tiết dự án.":
    " のデータ（グラフ配置はプロジェクト詳細画面で共通利用されます）。",
  ". Hãy chuyển một chuỗi sang trục còn lại để biểu đồ dễ đọc.":
    "）。見やすくするため、いずれかの系列を反対側の軸へ切り替えてください。",
  ", phép so sánh hoặc tên hàm trong ô công thức. Có thể bắt đầu bằng dấu = như Excel.":
    "、比較演算子、関数名を直接入力できます。Excelと同様に「=」から始めることも可能です。",
  "Chỉ tiêu “": "指標「",
  "” đang lấy dữ liệu từ hàng “": "」は現在「",
  "”. Hãy đổi ánh xạ hoặc ẩn hàng đó trước.":
    "」行からデータを取得しています。先に割当を変更するか非表示にしてください。",
  "Hàng này và chỉ tiêu “": "この行と指標「",
  "” phải có cùng kiểu dữ liệu.": "」は同じデータ型である必要があります。",
  "dự án cùng hạng mục “": "件のプロジェクトが同じ改善項目「",
  "”. Hãy đối chiếu tên, bộ phận và sản phẩm khi cấu hình công thức; mỗi dự án có dữ liệu và công thức riêng.":
    "」に属しています。数式設定時はプロジェクト名・部署・製品を確認してください（各プロジェクトは独立しています）。",
  "dự án có ít nhất một cấu hình riêng. Các cấu hình riêng đó không bị xóa; chỉ phần đang kế thừa công thức mẫu bị ảnh hưởng.":
    "件のプロジェクトに個別数式があります。個別設定は保持され、テンプレート継承部分のみ影響を受けます。",
  "Không tìm thấy trường phù hợp với “": "一致する項目が見つかりません：「",
  "Dữ liệu tham gia (": "参照データ (",
  "Thu gọn thông tin dự án": "プロジェクト情報を折りたたむ",
  "Hiện thông tin dự án": "プロジェクト情報を表示",
  "1 · Soạn biểu thức": "1 · 数式を作成",
  "Xóa trắng": "クリア",
  "Mẹo soạn công thức": "数式入力のヒント",
  "Dự án tự cấu hình (chưa dùng mẫu)": "カスタム構成プロジェクト（テンプレート未使用）",
  "Tính toán": "計算",
  "Điều kiện": "条件・判定",
  "Tổng hợp": "集計",
  "Tùy chọn tháng": "月を選択",
  "Chọn tháng…": "月を選択…",
  "Nhấn để chèn toán tử": "クリックして演算子を挿入",
  "Xem toàn màn hình": "全画面表示",
  "Thu gọn cửa sổ": "全画面を終了",
  "Mở tab mới": "新しいタブで開く",
  "Thu nhỏ (-)": "縮小 (-)",
  "Phóng to (+)": "拡大 (+)",
  "Xoay trái 90°": "左に90°回転",
  "Xoay phải 90°": "右に90°回転",
  "Xoay phải 90° (R)": "右に90°回転 (R)",
  "Đặt lại góc nhìn": "表示をリセット",
  "Đặt lại góc nhìn (0)": "表示をリセット (0)",
  "Ảnh trước (←)": "前の画像 (←)",
  "Ảnh tiếp (→)": "次の画像 (→)",
  "Lăn chuột để phóng to · Kéo để di chuyển · Nhấp đúp để zoom":
    "ホイールで拡大縮小・ドラッグで移動・ダブルクリックでズーム",
  "Đang tải danh sách tài liệu…": "添付資料を読み込み中…",
  "Chỉnh tiền tố / hậu tố": "接頭辞・接尾辞を編集",
  "Ẩn chỉnh tiền tố / hậu tố": "接頭辞・接尾辞を隠す",
  "Đang chèn:": "挿入設定:",
  "Tìm theo tên dự án, bộ phận, sản phẩm hoặc mã…": "プロジェクト名・部署・対象製品・コードで検索…",
  "Tài liệu đính kèm": "添付資料",
  "Dự án này chưa có tài liệu đính kèm.": "このプロジェクトには添付資料がまだありません。",
  "Mở dự án để tải tài liệu": "プロジェクトを開いて資料を追加",
  "Tài liệu chung": "プロジェクト共通資料",
  "Mở chi tiết dự án": "プロジェクト詳細を開く",
  "1 · Công thức tổng hợp": "1 · 集計数式",
  "Phạm vi tháng mặc định khi chèn chỉ tiêu": "指標挿入時の既定月範囲",
  "Đây chỉ là giá trị gợi ý khi tạo công thức mới. Công thức của từng chỉ tiêu vẫn có thể chọn khoảng tháng khác.":
    "新規数式作成時の既定値です。各指標の数式ごとに別の月範囲も選択できます。",
  "Tên cột tổng hợp đã tồn tại. Vui lòng chọn tên khác.":
    "同じ名前の集計列が既に存在します。別の名前を入力してください。",
  "Tên dòng tổng hợp đã tồn tại. Vui lòng chọn tên khác.":
    "同じ名前の集計行が既に存在します。別の名前を入力してください。",
  "Không có tháng trước": "前月なし",
  "Không có tháng sau": "翌月なし",
  "Ngoài phạm vi năm": "年度範囲外",
  "Dòng tổng hợp hiển thị dưới cột này": "この列の下に表示する集計行",
  "Không hiện ở chân bảng": "フッターに表示しない",
  "12 tháng": "12ヶ月",
  "Chưa chọn vị trí hiển thị": "表示位置未選択",
  "Sửa thông tin": "基本情報を編集",
  "Sửa dữ liệu 12 tháng": "12ヶ月データを編集",
  "Kế hoạch năm": "年間計画",
  "Thực tế năm": "年間実績",
  "Tỷ lệ đạt kế hoạch": "計画達成率",
  "Xem & quản lý tài liệu": "資料を表示・管理",
  "Sửa mô tả": "説明を編集",
  "Chưa có mô tả chi tiết cho dự án này.": "このプロジェクトの詳細説明はまだありません。",
  "Quản lý tài liệu": "資料を管理",
  "Riêng": "個別",
  "Quay lại công thức chung": "共通数式に戻す",
  "Quay lại công thức chung?": "共通数式に戻しますか？",
  "Sửa công thức riêng của dự án": "プロジェクト個別数式を編集",
  "Cấu hình công thức riêng cho dự án này": "このプロジェクト専用の集計数式を設定",
  "Sửa công thức tổng hợp riêng của dự án": "プロジェクト個別集計数式を編集",
  "Tạo công thức tổng hợp riêng cho dự án": "プロジェクト個別集計数式を作成",
  "Đã xóa công thức riêng và quay lại công thức chung.": "個別数式を削除し、共通数式に戻しました。",
  "Ô này đang dùng công thức riêng cho dự án, ghi đè công thức chung.":
    "このセルは共通数式を上書きするプロジェクト個別数式を使用しています。",
  "Đang nạp sẵn công thức chung làm mẫu. Lưu lại sẽ tạo công thức riêng chỉ áp dụng cho dự án này.":
    "共通数式をベースとして読み込みました。保存すると、このプロジェクト専用の個別数式が作成されます。",
  "Chưa có công thức chung. Lưu lại sẽ tạo công thức riêng chỉ áp dụng cho dự án này.":
    "共通数式はまだ未設定です。保存すると、このプロジェクト専用の個別数式が作成されます。",
  "Bạn sắp xóa công thức riêng của dự án tại:": "次のプロジェクト個別数式を削除します：",
  "Sau khi xóa, ô này của dự án sẽ tự động tính lại theo công thức chung của hệ thống.":
    "削除すると、このセルは自動的にシステムの共通数式で再計算されます。",
  "Trường thông tin & chỉ tiêu riêng của dự án": "このプロジェクト固有の指標・項目",
  "Dữ liệu 12 tháng của dự án": "このプロジェクトの12ヶ月データ",
  "Chỉ tiêu tổng hợp chung": "共通集計指標",
  "Chèn cặp ngoặc ( ) hoặc bọc vùng đang chọn": "括弧ペア ( ) を挿入、または選択範囲を囲む",
  "Cột đơn": "単一列",
  "Giá trị (Cột đơn)": "値（単一列）",
  "Cột đơn (không chia Kế hoạch / Thực tế)": "単一列（計画／実績に分割しない）",
  "Hiển thị 1 cột duy nhất (gộp 2 tầng tiêu đề), phù hợp cho Chênh lệch năm (TH − KH), % Đạt kế hoạch…":
    "2段ヘッダーを結合した単一列として表示します。年間差異（実績−計画）や計画達成率（%）に適しています。",
  "Công thức riêng theo dự án…": "プロジェクト別数式…",
  "Quản lý công thức riêng theo dự án": "プロジェクト別数式の管理",
  "Chưa có dự án nào dùng công thức riêng cho ô này.": "このセルに個別数式を設定しているプロジェクトはありません。",
  "Thêm công thức riêng cho dự án": "プロジェクト別数式を追加",
  "Chọn dự án": "プロジェクトを選択",
  "Cột thông tin dự án chung": "共通プロジェクト情報列",
  "Lịch làm việc": "稼働カレンダー",
  "Chèn kết quả đã tính của một dòng hoặc cột tổng hợp khác (hỗ trợ cả chỉ tiêu khác).":
    "他の集計行・集計列の計算結果を挿入します（別指標も参照可能）。",
  "Mẫu nhanh:": "クイック数式:",
  "Tổng các tháng": "月次合計",
  "Trung bình": "平均",
  "Chênh lệch (TH − KH)": "差異（実績−計画）",
  "% Đạt KH (chống chia 0)": "達成率%（0除算防止）",
  "Tổng các dự án": "全案件合計",
  "Trung bình các dự án": "全案件平均",
  "Lũy kế theo tháng": "月次累計",
  "Cột:": "列:",
  "Tháng:": "月:",
  "Từ đầu năm": "年初来",
  "Dự án xem thử": "プレビュー対象プロジェクト",
  "Đang có công thức:": "数式設定済み:",
  "Có công thức": "数式あり",
  "Mẫu": "テンプレート",
  "CT": "数式",
  "Lũy kế từ đầu năm": "年初来累計",
  "Tự bọc SUM(…)": "SUM(…)で囲む",
  "Biểu thức đang trả về nhiều giá trị theo tháng/dự án. Cần bọc trong hàm tổng hợp như SUM, AVERAGE…":
    "式が複数月または複数案件の系列を返しています。SUM や AVERAGE などの集計関数で囲んでください。",
  "Khi lỗi (vd chia cho 0):": "エラー時（0除算等）:",
  "Báo lỗi": "エラー表示",
  "Để trống (—)": "空欄（—）にする",
  "Trả về 0": "0を返す",
  "Chỉ tính từ tháng bắt đầu của dự án": "プロジェクト開始月以降のみ計算",
  "Để trống nếu tháng chưa nhập dữ liệu": "当月入力が空の場合は空欄にする",
  "Dùng giá trị thay thế khi ô đang trống": "空欄のときに代替値を使用",
  "Làm tròn theo số chữ số như Excel (mặc định 0 chữ số nếu bỏ qua)":
    "Excel形式で四捨五入（桁数省略時は整数）",
  "Làm tròn ra xa 0 (mặc định 0 chữ số nếu bỏ qua)": "0から離れる方向へ切り上げ（桁数省略時は整数）",
  "Làm tròn về 0 (mặc định 0 chữ số nếu bỏ qua)": "0に近づく方向へ切り捨て（桁数省略時は整数）",
  "Chọn giá trị theo điều kiện (bỏ nhánh sai sẽ để trống)":
    "条件に応じて値を選択（偽の値を省略時は空欄）",
  "Tổng cả năm:": "年間合計:",
  "Tối đa": "最大",
  "ngày": "日",
  "Kế hoạch": "計画",
  "Xem thử theo:": "検証対象:",
  "Đây là các cột thông tin dự án chung hiển thị trên bảng tổng hợp và có thể dùng làm tham chiếu trong công thức tổng hợp. Mỗi dự án tự gán chỉ tiêu của mình vào cột phù hợp.":
    "集計表に表示される共通プロジェクト情報列です。集計数式からの参照にも利用できます。各プロジェクトの指標を適切な列へ割り当ててください。",
};

/**
 * Dịch các chuỗi động có biến nội suy (số lượng, tên tháng, mã HTTP, tên mục...).
 */
export function translateDynamicUiJa(text: string): string | undefined {
  let m: RegExpMatchArray | null;

  if ((m = text.match(/^T(\d{1,2})$/))) return `${m[1]}月度`;
  if ((m = text.match(/^T(\d{1,2})–T(\d{1,2})$/))) return `${m[1]}月度〜${m[2]}月度`;
  if ((m = text.match(/^Tháng (\d{1,2})$/))) return `${m[1]}月度`;
  if ((m = text.match(/^Tháng (\d{1,2})–(\d{1,2})$/))) return `${m[1]}月度〜${m[2]}月度`;
  if ((m = text.match(/^(\d+) tháng đã chọn$/))) return `${m[1]}ヶ月選択中`;
  if ((m = text.match(/^Áp dụng (.+)$/))) {
    const inner = translateDynamicUiJa(m[1]) ?? uiPhrasesJa[m[1]] ?? m[1].replace(/T(\d{1,2})/g, "$1月度");
    return `適用範囲: ${inner}`;
  }
  if ((m = text.match(/^Áp dụng: (.+)$/))) {
    const inner = translateDynamicUiJa(m[1]) ?? uiPhrasesJa[m[1]] ?? m[1].replace(/T(\d{1,2})/g, "$1月度");
    return `適用範囲: ${inner}`;
  }
  if ((m = text.match(/^Phạm vi riêng: (.+)$/))) {
    const inner = translateDynamicUiJa(m[1]) ?? uiPhrasesJa[m[1]] ?? m[1].replace(/T(\d{1,2})/g, "$1月度");
    return `個別範囲: ${inner}`;
  }
  if ((m = text.match(/^Phạm vi mặc định: (.+)$/))) {
    const inner = translateDynamicUiJa(m[1]) ?? uiPhrasesJa[m[1]] ?? m[1].replace(/T(\d{1,2})/g, "$1月度");
    return `デフォルト期間: ${inner}`;
  }
  if ((m = text.match(/^(\d+) tháng (trước|sau)$/)))
    return `${m[1]}ヶ月${m[2] === "trước" ? "前" : "後"}`;
  if ((m = text.match(/^Từ đầu năm đến tháng (\d{1,2})$/))) return `年初〜${m[1]}月度累計`;

  if ((m = text.match(/^Chuỗi (\d+)$/))) return `系列 ${m[1]}`;
  if ((m = text.match(/^(\d+) lỗi$/))) return `${m[1]}件エラー`;
  if ((m = text.match(/^(\d+) dự án theo bộ lọc$/))) return `フィルター結果 ${m[1]}件`;
  if ((m = text.match(/^(\d+) dự án trong năm$/))) return `年度内全 ${m[1]}件`;
  if ((m = text.match(/^(\d+) dự án đang ánh xạ$/))) return `${m[1]}件のプロジェクトで割当済み`;
  if ((m = text.match(/^(\d+) dự án đã ánh xạ$/))) return `${m[1]}件のプロジェクトで割当済み`;
  if ((m = text.match(/^(\d+) chỉ tiêu đang dùng$/))) return `使用中の項目: ${m[1]}件`;
  if ((m = text.match(/^(\d+) giá trị đã lưu$/))) return `保存済みデータ: ${m[1]}件`;
  if ((m = text.match(/^(\d+) công thức riêng$/))) return `個別数式: ${m[1]}件`;
  if ((m = text.match(/^(\d+) giá trị chưa nhập được dùng như 0$/)))
    return `未入力 ${m[1]}件を0として計算`;
  if ((m = text.match(/^(\d+) giá trị bằng 0$/))) return `値0が ${m[1]}件`;
  if ((m = text.match(/^(\d+) dự án thuộc mẫu$/))) return `テンプレート使用: ${m[1]}件`;
  if ((m = text.match(/^Có (\d+) dự án cùng hạng mục “(.*)”\. Hãy đối chiếu/)))
    return `同じ改善項目「${m[2]}」のプロジェクトが${m[1]}件あります。数式設定時はプロジェクト名・部署・製品を確認してください（各プロジェクトは独立しています）。`;
  if ((m = text.match(/^(\d+) dự án chỉ dùng mẫu$/))) return `テンプレート継承のみ: ${m[1]}件`;
  if ((m = text.match(/^(\d+) dự án có tùy chỉnh riêng$/))) return `個別カスタマイズあり: ${m[1]}件`;
  if ((m = text.match(/^(\d+) dự án \((\d{4})\) · (\d+) công thức$/)))
    return `${m[1]}件 (${m[2]}年) · 数式 ${m[3]}件`;
  if ((m = text.match(/^Cột \((\d+)\)$/))) return `集計列 (${m[1]})`;
  if ((m = text.match(/^Dòng \((\d+)\)$/))) return `集計行 (${m[1]})`;
  if ((m = text.match(/^Cấu hình hàng \((\d+)\)$/))) return `行設定 (${m[1]})`;
  if ((m = text.match(/^Đã xóa \((\d+)\)$/))) return `削除済み (${m[1]})`;
  if ((m = text.match(/^Khác \((\d+) (tháng|dự án)\)$/)))
    return `その他 (${m[1]}${m[2] === "tháng" ? "ヶ月" : "件"})`;
  if ((m = text.match(/^Tổng · (.+)$/))) return `合計 · ${m[1]}`;
  if ((m = text.match(/^Cột (.+)$/))) return `列: ${m[1]}`;
  if ((m = text.match(/^Cột: (.+)$/))) return `列: ${uiPhrasesJa[m[1]] ?? m[1]}`;
  if ((m = text.match(/^Tháng: (.+)$/))) return `月: ${uiPhrasesJa[m[1]] ?? m[1]}`;
  if ((m = text.match(/^ · (.+) \(đang ẩn\)$/))) return ` · ${m[1]}（非表示）`;
  if ((m = text.match(/^(.+) tháng (\d{1,2})$/))) return `${m[1]} ${m[2]}月度`;
  if ((m = text.match(/^Mẫu: (.+)$/))) return `テンプレート: ${m[1]}`;
  if ((m = text.match(/^Mẫu (.+)$/))) return `テンプレート「${m[1]}」`;
  if ((m = text.match(/^mẫu “(.+)”$/))) return `テンプレート「${m[1]}」`;
  if ((m = text.match(/^mẫu (.+)$/))) return `テンプレート「${m[1]}」`;
  if ((m = text.match(/^Theo mẫu (.+)$/))) return `テンプレート継承: ${m[1]}`;
  if ((m = text.match(/^Kế thừa từ mẫu (.+)$/))) return `テンプレート「${m[1]}」を継承`;
  if ((m = text.match(/^Đang kế thừa mẫu (.+)$/))) return `テンプレート「${m[1]}」を継承中`;
  if ((m = text.match(/^(.+) · kế thừa công thức nền$/))) return `${m[1]} · 基本数式を継承`;
  if ((m = text.match(/^Trường chung: (.+)$/))) return `共通項目: ${m[1]}`;
  if ((m = text.match(/^Trường riêng của dự án: (.+)$/))) return `プロジェクト独自項目: ${m[1]}`;
  if ((m = text.match(/^Cấu hình công thức: (.+)$/))) return `数式を設定: ${m[1]}`;
  if ((m = text.match(/^Sửa (.+)$/))) return `${uiPhrasesJa[m[1]] ?? m[1]}を編集`;
  if ((m = text.match(/^Thêm (.+)$/))) return `${uiPhrasesJa[m[1]] ?? m[1]}を追加`;
  if ((m = text.match(/^Xóa (.+)$/))) return `${uiPhrasesJa[m[1]] ?? m[1]}を削除`;
  if ((m = text.match(/^Hiển thị (.+)$/))) return `${m[1]}を表示`;
  if ((m = text.match(/^Bắt buộc (.+)$/))) return `${m[1]}を必須にする`;
  if ((m = text.match(/^Đưa (.+) lên$/))) return `${m[1]}を上へ移動`;
  if ((m = text.match(/^Đưa (.+) xuống$/))) return `${m[1]}を下へ移動`;
  if ((m = text.match(/^Sắp xếp (.+)$/))) return `${m[1]}を並び替え`;
  if ((m = text.match(/^(.+) không được để trống\.$/))) return `${m[1]}は必須です。`;
  if ((m = text.match(/^Đã thêm (\d+) tài liệu\.$/))) return `${m[1]}件の資料を追加しました。`;
  if ((m = text.match(/^Xem tài liệu đính kèm (.+) \((\d+)\)$/)))
    return `${m[1]}の添付資料を表示 (${m[2]}件)`;
  if ((m = text.match(/^Đính kèm tài liệu vào (.+)$/))) return `${m[1]}に資料を添付`;
  if ((m = text.match(/^Đã khôi phục “(.+)”\.$/))) return `「${m[1]}」を復元しました。`;
  if ((m = text.match(/^Đã thêm “(.+)” vào dự án\.$/))) return `「${m[1]}」をプロジェクトに追加しました。`;
  if ((m = text.match(/^Đã xóa “(.+)”\. Có thể khôi phục trong tab Không sử dụng\.$/)))
    return `「${m[1]}」を削除しました。「未使用」タブから復元できます。`;
  if ((m = text.match(/^Đã chuyển “(.+)” vào mục Đã xóa\. Dữ liệu vẫn được giữ\.$/)))
    return `「${m[1]}」を削除済みへ移動しました（データは保持されます）。`;
  if ((m = text.match(/^Đã tạo “(.+)”\. Hãy cấu hình công thức cho chỉ tiêu này trong Trình tạo công thức\.$/)))
    return `「${m[1]}」を作成しました。数式ビルダーで計算式を設定してください。`;
  if ((m = text.match(/^Đã tạo “(.+)”\. Bạn có thể nhập giá trị ngay trên dự án\.$/)))
    return `「${m[1]}」を作成しました。プロジェクト画面で値を入力できます。`;
  if ((m = text.match(/^Không thể xóa: có (\d+) dự án đang dùng mẫu này\.$/)))
    return `削除できません：${m[1]}件のプロジェクトがこのテンプレートを使用中です。`;
  if ((m = text.match(/^Không thể xóa “(.+)” vì đang được biểu đồ dùng: (.+)\. Hãy gỡ khỏi biểu đồ trước\.$/)))
    return `「${m[1]}」はグラフ（${m[2]}）で使用中のため削除できません。先にグラフから解除してください。`;
  if ((m = text.match(/^Hàm “(.+)” không được hỗ trợ\.$/)))
    return `関数「${m[1]}」はサポートされていません。`;
  if ((m = text.match(/^Hàm (.+) sai số lượng tham số\.$/)))
    return `関数 ${m[1]} の引数の数が正しくありません。`;
  if ((m = text.match(/^Không thể xóa “(.+)” vì đang được ánh xạ, dùng trong công thức tổng hợp hoặc biểu đồ\. Hãy gỡ liên kết trước\.$/)))
    return `「${m[1]}」は割当・集計数式・グラフで使用中のため削除できません。先に解除してください。`;
  if ((m = text.match(/^Không thể xóa vì cột đang được dùng trong: (.+)\.$/))) {
    const reasons = m[1]
      .split(", ")
      .map((r) => uiPhrasesJa[r] ?? r)
      .join("、");
    return `次の箇所で使用中のため削除できません：${reasons}。`;
  }
  if ((m = text.match(/^Tạo mẫu và chuyển dự án (.+)$/)))
    return `テンプレート作成＆プロジェクト変換: ${m[1]}`;
  if ((m = text.match(/^(.+) - bản sao$/))) return `${m[1]} - コピー`;
  if ((m = text.match(/^Mẫu từ (.+)$/))) return `${m[1]} テンプレート`;
  if ((m = text.match(/^Tạo từ dự án (.+) \((.+)\)\.$/)))
    return `プロジェクト「${m[1]}」(${m[2]})から作成。`;
  if ((m = text.match(/^Tạo từ cấu hình của dự án (.+)\.$/)))
    return `プロジェクト「${m[1]}」の構成から作成。`;
  if ((m = text.match(/^Thay đổi sẽ áp dụng cho (\d+) dự án ở những phần đang dùng công thức mẫu\.$/)))
    return `変更はテンプレート数式を使用中の ${m[1]}件のプロジェクトに適用されます。`;
  if ((m = text.match(/^Mặc định theo cột nhận kết quả: (.+)\. Chỉ đổi khi cần tham chiếu chéo\.$/)))
    return `既定は結果出力列（${m[1]}）です。別列をクロス参照する場合のみ変更してください。`;
  if ((m = text.match(/^Mặc định theo cột nhận kết quả: (.+)\.$/)))
    return `既定は結果出力列（${m[1]}）です。`;
  if ((m = text.match(/^Đã tự bổ sung (\d+) dấu \) ở cuối và lưu công thức tổng hợp\.$/)))
    return `末尾の「)」を${m[1]}個自動補完して集計数式を保存しました。`;
  if ((m = text.match(/^Đã tự bổ sung (\d+) dấu \) ở cuối\. (.+)$/))) {
    const rest = translateDynamicUiJa(m[2]) ?? uiPhrasesJa[m[2]] ?? m[2];
    return `末尾の「)」を${m[1]}個自動補完しました。${rest}`;
  }
  if ((m = text.match(/^Dấu \) tại vị trí (\d+) không có dấu \( tương ứng\.$/)))
    return `位置 ${m[1]} の「)」に対応する「(」がありません。`;
  if ((m = text.match(/^Đã lưu công thức riêng cho (.+)\.$/)))
    return `${m[1]} の個別数式を保存しました。`;
  if ((m = text.match(/^Đã lưu cấu hình ghi đè cho (.+), (.+)\.$/)))
    return `${m[1]}（${translateDynamicUiJa(m[2]) ?? m[2]}）の個別上書き設定を保存しました。`;
  if ((m = text.match(/^Đã cập nhật công thức của (.+) cho (.+)\.$/)))
    return `${translateDynamicUiJa(m[1]) ?? uiPhrasesJa[m[1]] ?? m[1]} の数式（${m[2]}）を更新しました。`;
  if ((m = text.match(/^Đã cập nhật công thức của (.+)\.$/)))
    return `${translateDynamicUiJa(m[1]) ?? uiPhrasesJa[m[1]] ?? m[1]} の数式を更新しました。`;
  if ((m = text.match(/^Đã xóa công thức (.+) khỏi mẫu “(.+)”\.$/)))
    return `テンプレート「${m[2]}」から ${m[1]} の数式を削除しました。`;
  if ((m = text.match(/^(.+) không được cấu hình cho cột (.+) trong mẫu này\.$/)))
    return `「${m[1]}」はこのテンプレートの「${m[2]}」列に設定されていません。`;
  if ((m = text.match(/^(.+) không được cấu hình cho cột (.+) ở dự án này\.$/)))
    return `「${m[1]}」はこのプロジェクトの「${m[2]}」列に設定されていません。`;
  if ((m = text.match(/^Công thức của mẫu (.+) đang ở chế độ chỉ xem\.$/)))
    return `テンプレート「${m[1]}」の数式は閲覧専用です。`;
  if ((m = text.match(/^(.+) · Năm (\d{4})$/))) return `${m[1]} · ${m[2]}年`;
  if ((m = text.match(/^(\d+) dự án · Năm (\d{4})$/))) return `${m[1]}件 · ${m[2]}年`;
  if ((m = text.match(/^ · Hậu tố: (.+)$/))) return ` · 単位: ${m[1]}`;
  if ((m = text.match(/^(.+) \(công thức mẫu\)$/))) return `${m[1]}（テンプレート数式）`;
  if ((m = text.match(/^Công thức tổng hợp (.+)$/))) return `集計数式: ${m[1]}`;
  if ((m = text.match(/^Dùng cùng công thức cho (.+)\.$/))) {
    const targets = m[1]
      .replaceAll("các cột tháng", "月次列")
      .replaceAll(" và ", "および");
    return `${targets}で共通の数式を使用します。`;
  }
  if ((m = text.match(/^Yêu cầu không thể hoàn tất \(mã (\d+)\)\.$/)))
    return `リクエストを完了できませんでした（コード ${m[1]}）。`;
  if ((m = text.match(/^Không thể tải kết quả tính từ máy chủ \(HTTP (\d+)\)\.$/)))
    return `サーバーから計算結果を取得できませんでした（HTTP ${m[1]}）。`;
  if ((m = text.match(/^Yêu cầu bản dịch thất bại \((\d+)\)\.$/)))
    return `翻訳リクエストに失敗しました（${m[1]}）。`;
  if ((m = text.match(/^Không thể lưu hoặc tải dự án \((\d+)\)\.$/)))
    return `プロジェクトの保存または読み込みに失敗しました（${m[1]}）。`;
  if ((m = text.match(/^Yêu cầu thất bại \((\d+)\)\.$/)))
    return `リクエストに失敗しました（${m[1]}）。`;
  if ((m = text.match(/^Xuất báo cáo thất bại \((\d+)\)\.$/)))
    return `レポート出力に失敗しました（${m[1]}）。`;
  if ((m = text.match(/^\+(\d+) riêng$/)))
    return `+${m[1]}件個別`;
  if ((m = text.match(/^Quản lý (\d+) công thức riêng theo dự án$/)))
    return `${m[1]}件のプロジェクト別数式を管理`;
  if ((m = text.match(/^\+(\d+) dự án dùng riêng$/)))
    return `+${m[1]}件のプロジェクトで個別数式を使用`;
  if ((m = text.match(/^Không thể xử lý tài liệu \((\d+)\)\.$/)))
    return `資料の処理に失敗しました（${m[1]}）。`;

  return undefined;
}
