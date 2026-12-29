# WebCaiTienKKV frontend

React 19, TypeScript, React Router SPA, Material UI. SQL Server qua backend .NET là nơi lưu dữ liệu nghiệp vụ.

## Chạy và debug

Từ repository:

```powershell
dotnet ef database update --project backend/backend
dotnet run --project backend/backend --launch-profile http
```

Terminal khác:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Vite lắng nghe `0.0.0.0`, mở `http://<IP-máy>:5173` trong LAN. Trình duyệt gọi `/api` cùng origin; Vite proxy sang `localhost:5096`, không cần CORS cho luồng này. Run and Debug dùng cùng cấu hình.

Thông thường khởi động bằng Run and Debug: chọn `Backend: C# Debug (0.0.0.0:5096)` và `Frontend: npm dev (0.0.0.0:5173)`. Backend do người phát triển chủ động chạy; agent không tự khởi động backend nếu chưa được yêu cầu.

## Tải và lưu dữ liệu

- `KkvProvider` giữ năm, trạng thái giao diện và một cache API. Không tải toàn bộ dữ liệu khi khởi động.
- `GET /api/workspaces?year=2026&view=project&projectId=...` lấy dữ liệu theo trang/năm/dự án. Danh sách và cấu trúc không lấy giá trị riêng; bảng và biểu đồ không lấy các giá trị tháng thô. Chi tiết/trình công thức lấy dữ liệu một dự án.
- `PATCH /api/workspaces` chỉ gửi bản ghi thay đổi, kèm giá trị trước khi sửa. Backend gộp với dữ liệu hiện tại trong transaction; không gửi snapshot toàn ứng dụng. Thông tin dự án, cấu hình và giá trị cùng dùng cơ chế này.
- Cache có giới hạn 40 phạm vi sạch; bản nháp chưa lưu được giữ khi chuyển trang. Bộ lọc và tab cấu trúc/biểu đồ được giữ theo năm trong phiên. Đổi dự án khởi tạo lại editor để tránh lẫn dữ liệu.
- Lưu thành công làm mất hiệu lực cache liên quan. Khi trở lại trang, dữ liệu sạch quá 30 giây được tải lại; chuyển cửa sổ, quay lại tab hoặc nhận thông báo từ tab khác cũng tải lại. Đây không phải đồng bộ đẩy liên tục từ server.
- Lỗi mạng/xung đột giữ bản nháp, báo rõ chưa lưu và cho thử lại hoặc chủ động bỏ bản nháp. Đóng/tải lại trình duyệt có cảnh báo khi còn thay đổi chưa lưu. Bản nháp chỉ tồn tại trong bộ nhớ phiên, không phục hồi sau khi đóng trình duyệt.
- Kết quả, trace, tổng hợp theo bộ lọc, ô giao nhau và xem trước công thức lấy từ `/api/calculations`. `CalculationReader` chỉ đọc cache kết quả; chưa có kết quả thì để trống. Evaluator cũ chỉ phục vụ kiểm thử đối chiếu, không nằm trong luồng tính của ứng dụng.
- Tạo mẫu từ dự án tải bản xem trước của đúng dự án, rồi tạo mẫu và chuyển nguồn bằng transaction trên server.
- Không đọc/ghi snapshot nghiệp vụ trong localStorage hoặc sessionStorage; đã bỏ đường import snapshot cũ. Không tự tạo demo khi server rỗng.

## Thông tin dự án

Trong **Cấu hình cấu trúc → Thông tin dự án**:

- Quản lý danh mục theo nhánh **Khối / nhóm → Định hướng trọng điểm → Hạng mục cải tiến**; bộ phận là danh mục riêng. Dự án lưu ID, nhãn được API lấy từ danh mục.
- Trong form dự án có thể gõ để tìm và chọn, hoặc nhập tên mới rồi nhấn Enter/rời ô. Danh mục mới chỉ được tạo cùng lần lưu dự án; bỏ form tạo thì không tạo danh mục. Tên trùng được đối chiếu theo đúng loại và nhánh, bỏ khoảng trắng thừa và không phân biệt hoa/thường.
- Cấu hình nhãn, thứ tự, nhóm, định dạng, hiển thị và bắt buộc cho các trường chuẩn trong form tạo/chỉnh sửa/xem. Tên dự án và tháng bắt đầu luôn bắt buộc. Ẩn trường cha sẽ ẩn các trường phân loại con; đặt con bắt buộc cũng đặt cha bắt buộc.
- Tên dự án là tên riêng, tách khỏi hạng mục phân loại. Đối tượng áp dụng có tên, mã sản phẩm/thiết bị và thông tin bổ sung. Nội dung cải tiến dùng văn bản định dạng.
- Danh sách, bảng tổng hợp và biểu đồ dùng chung bộ lọc theo ID danh mục, tìm được cả tên dự án và mã sản phẩm. Danh mục có thể ngừng sử dụng; backend chặn xóa khi còn được dự án hoặc danh mục con tham chiếu.

Migration `NormalizeProjectInformation` phải được áp dụng trước khi chạy phiên bản này. Dữ liệu cũ được chuyển sang danh mục và tên dự án riêng; không có nhánh tương thích với payload thông tin dự án cũ.

Migration `RemoveProjectCode` bỏ hoàn toàn mã dự án và tùy chọn nhãn theo mã trên biểu đồ. Dự án được tìm/chọn bằng tên và thông tin phân loại; tên được phép trùng, liên kết vẫn dùng `id` nội bộ. Mã sản phẩm/thiết bị và mã kỹ thuật của chỉ tiêu/danh mục vẫn giữ.

## Kiểm tra

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

`test-data/` chỉ dùng kiểm thử/seed. Xem [backend](../backend/README.md) để chạy kiểm thử SQL và đối chiếu engine.

Build SPA ở `build/client`. Production cần fallback về `index.html` và reverse proxy `/api` sang backend.

Đã bỏ trường hạn hoàn thành khỏi thông tin dự án, form, API và SQL bằng migration `RemoveProjectDeadline`.
