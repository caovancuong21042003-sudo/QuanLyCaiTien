# Backend KKV

.NET 8, EF Core 8, SQL Server. Sử dụng `ConnectionStrings:DefaultConnection` trong cấu hình runtime hiện có. Không in/lưu chuỗi kết nối trong tài liệu.

## Chạy

Từ repository:

```powershell
dotnet ef database update --project backend/backend
dotnet run --project backend/backend --launch-profile http
```

API tại `http://localhost:5096/api`, lắng nghe `0.0.0.0:5096` để truy cập bằng IP LAN. Frontend Vite/reverse proxy chuyển tiếp `/api`; truy cập frontend bằng IP LAN vẫn dùng cùng origin.

Thông thường dùng Run and Debug với cấu hình `Backend: C# Debug (0.0.0.0:5096)`. Agent không tự khởi động backend nếu người phát triển chưa yêu cầu.

## API

| Endpoint | Mục đích |
| --- | --- |
| `GET /api/health` | Kiểm tra kết nối SQL |
| `GET /api/workspaces?year=...&view=...&projectId=...` | Snapshot của phạm vi đang mở |
| `PATCH /api/workspaces` | Bản vá các bản ghi, kiểm tra giá trị trước khi sửa |
| `POST /api/workspaces/template` | Tạo mẫu từ dự án và chuyển nguồn trong transaction |
| `POST /api/projects`, `DELETE /api/projects/{id}` | Tạo và xóa mềm dự án |
| `GET /api/projects`, `GET/PUT /api/projects/{id}` | API thông tin dự án, PUT kiểm tra rowversion |
| `POST /api/calculations/batch` | Tính các ô được yêu cầu, theo năm và bộ lọc |
| `POST /api/calculations/evaluate` | Xem trước AST, một `context` hoặc danh sách `contexts` cùng năm |

Các view: `list`, `structure`, `project`, `formula`, `table`, `summary`, `charts`. View project yêu cầu projectId; trình công thức gửi projectId của dự án xem thử. Danh sách/cấu trúc loại dữ liệu riêng; bảng/biểu đồ không trả monthlyValues. Backend tính vẫn đọc dữ liệu cần thiết của năm để xử lý công thức liên dự án.

PATCH nhận `{scope, changes:[{collection,key,before,value}]}`. `before:null` là tạo bản ghi; `value:null` là xóa. Chỉ xóa cứng những loại bản ghi được domain cho phép. Field đã lưu phải xóa mềm. Dữ liệu ngoài phạm vi dự án/năm bị từ chối. Server so sánh bản ghi trước sửa với SQL hiện tại; sửa các ô khác nhau chấp nhận được từ cùng snapshot, sửa cùng bản ghi trả 409. Cấu hình và giá trị được gộp với đầy đủ dữ liệu SQL trong transaction, giữ các dự án/năm chưa tải. Store cấu hình hiện vẫn kiểm tra/lưu cả đồ thị quan hệ trên server; PATCH giảm phạm vi truyền và ghi đè phía client, chưa phải tối ưu từng câu SQL cấu hình.

SQL lưu dự án, field/mẫu/bố cục, cấu hình riêng, giá trị, ghi đè công thức, lịch, chỉ tiêu/ánh xạ/dòng/cột/công thức tổng hợp và biểu đồ. AST lưu JSON. Bỏ thuộc tính ánh xạ nghĩa là kế thừa; null là chủ động không tổng hợp. JSON converter bảo toàn khác biệt này.

FieldFormulaEngine tính field/chỉ tiêu/dòng/cột/ô giao nhau, lọc dự án, lũy kế, tham chiếu chéo tháng/cột, phát hiện vòng, errorPolicy và trace. Các request tính kiểm tra version cấu hình/dữ liệu. Frontend không tính thay khi API lỗi.

Chuyển mẫu kiểm tra version dự án, cấu hình và dữ liệu; giữ ID field thư viện, sao chép field riêng với ánh xạ AST/giá trị/biểu đồ, giữ phụ thuộc ẩn và ghi đè tháng. Trước lưu, đối chiếu kết quả 12 tháng/các cột trước và sau chuyển. Lỗi bất kỳ bước nào rollback toàn bộ. Dialog cấu trúc chỉ xem trước; sửa mẫu sau khi chuyển thành công.

Đã bỏ endpoint PUT snapshot cấu hình/dữ liệu toàn ứng dụng và import snapshot localStorage.

## Thông tin dự án chuẩn hóa

Migration `NormalizeProjectInformation` tạo `ProjectCatalogItems` và `ProjectInformationFields`, chuyển các nhãn phân loại đang có sang danh mục có ID và khóa ngoại. Nhánh phân loại là category → strategicMeasure → improvementItem; department độc lập. Dữ liệu cũ được gắn vào khối mặc định **Khối sản xuất**, có thể chỉnh lại qua giao diện. Dự án có `name` riêng; `targetName`, `targetCode` tách đối tượng áp dụng. Các cột chuỗi phân loại cũ đã được bỏ.

Các trường chuẩn có vai trò cố định và cấu hình nhãn, nhóm, thứ tự, định dạng, hiển thị, bắt buộc. Cấu hình này điều khiển form tạo/chỉnh sửa/xem dự án; các cột nghiệp vụ của bảng tổng hợp vẫn cấu hình tại phần tổng hợp. Backend kiểm tra trường bắt buộc, đúng loại danh mục và đúng nhánh cha/con. Tên và tháng bắt đầu luôn phải có. Trường phân loại con hiển thị/bắt buộc yêu cầu trường cha tương ứng.

Migration `RemoveProjectCode` xóa `Projects.Code`, chỉ mục duy nhất theo mã/năm, vai trò thông tin `code` và `ChartDefinitions.ProjectLabel`. Dự án dùng tên để hiển thị/tìm kiếm và ID nội bộ để liên kết. Tên dự án được phép trùng. Chỉ mục theo năm hỗ trợ phạm vi tải; không đánh chỉ mục trực tiếp tên dài 1.000 ký tự. Mã kỹ thuật của chỉ tiêu/danh mục và mã sản phẩm/thiết bị không thay đổi. Giá trị nhập, công thức và khóa liên kết dự án vẫn được giữ.

`SaveProjectRequest` nhận `name`, `categoryId`, `strategicMeasureId`, `improvementItemId`, `departmentId`, `targetName`, `targetCode` cùng các thông tin tiến độ hiện có. Các nhãn `category`, `strategicMeasure`, `improvementItem`, `department` trong DTO là kết quả tra danh mục, không phải trường chỉnh sửa. Dùng `projectCatalogItems` và `projectInformationFields` trong workspace PATCH để quản lý cấu hình. Thao tác dự án và cấu hình dùng chung transaction lock, tránh đổi nhánh danh mục xen với thao tác lưu dự án.

Form cho nhập tên mới trực tiếp bằng `catalogDrafts`, một map từ `categoryId`, `strategicMeasureId`, `improvementItemId`, `departmentId` sang tên người dùng gõ. Backend chuẩn hóa Unicode/khoảng trắng, tìm tên không phân biệt hoa/thường trong đúng loại và parent, dùng lại ID hiện có hoặc thêm danh mục mới. Toàn bộ danh mục và dự án được ghi trong cùng transaction, dùng chung khóa ghi; danh mục mới làm tăng revision cấu hình để cache khác tải lại. Validation/lưu thất bại không để lại danh mục rác. DTO trả về chỉ chứa ID và nhãn chuẩn, không lưu `catalogDrafts`. Danh mục đã ngừng sử dụng không được tạo lại bằng cách gõ cùng tên.

Danh mục đang được dự án tham chiếu (kể cả dự án xóa mềm) không thể xóa hoặc chuyển sai nhánh. Có thể ngừng sử dụng; dự án đang gắn được giữ nguyên lựa chọn, dự án mới không được gắn danh mục đã ngừng. Nội dung, giá trị nhập và công thức hiện có được giữ qua migration.

## Seed database phát triển mới

Chỉ chạy khi chưa seed dự án/cấu hình/giá trị; không chạy lại trên database đã có dữ liệu:

```powershell
dotnet run --project backend/backend --launch-profile http -- --seed-demo
cd frontend
node scripts/export-configuration-seed.mjs ../.tmp/configuration-seed.json ../.tmp/values-seed.json
cd ..
dotnet run --project backend/backend --launch-profile http -- --seed-configuration .tmp/configuration-seed.json
dotnet run --project backend/backend --launch-profile http -- --seed-values .tmp/values-seed.json
```

Seed chỉ được phép trong Development. Không tự seed khi ứng dụng khởi động.

## Kiểm thử

```powershell
cd frontend
node scripts/export-summary-fixtures.mjs ../.tmp/summary-fixtures.json
cd ..
dotnet run --project backend/calculation-tests -- .tmp/summary-fixtures.json
dotnet run --project backend/calculation-tests -- .tmp/summary-fixtures.json --database
```

Đối chiếu engine .NET với oracle frontend về giá trị, lỗi, fallback và trace. SQL test kiểm tra phạm vi tải, bản vá không mất dữ liệu chưa tải, hai phiên sửa cùng/khác ô, ràng buộc năm, rollback khi bản vá cấu hình/giá trị lỗi; gồm cả chuỗi tạo dự án → cấu hình → nhập liệu → tính → tổng hợp → biểu đồ và chuyển mẫu. Toàn bộ SQL test nằm trong transaction rollback, không giữ thay đổi thử nghiệm. Dùng database phát triển đã chạy migration/seed.

Khi backend đang chạy, `node backend/scripts/test-workspaces.mjs` kiểm tra HTTP, hai client lưu đồng thời, xung đột cùng ô và batch xem trước. Script khôi phục nội dung thông tin dự án và các ô đã sửa trong `finally`; revision vẫn tăng do các lần ghi thử. Mặc định năm 2026, có thể truyền năm khác ở đối số đầu.

Đã bỏ trường hạn hoàn thành khỏi thông tin dự án, form, API và SQL bằng migration `RemoveProjectDeadline`.

Migration `RemoveProjectTargetDetails` bỏ trường thông tin áp dụng bổ sung khỏi cấu hình, API và SQL.
