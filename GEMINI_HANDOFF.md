# Bàn giao dự án KKV cho Gemini

Tài liệu này được đối chiếu với source trong workspace ngày 21/12/2026. Đây là hướng dẫn tiếp quản, không phải yêu cầu viết lại ứng dụng. Chưa chạy lại test/build trong lượt viết tài liệu này; các con số test trong lịch sử chat không đại diện cho phiên bản hiện tại.

## 1. Mục tiêu và cách làm việc

Ứng dụng quản lý cải tiến KKV, nhập dữ liệu theo dự án/năm, cấu hình chỉ tiêu và công thức, tổng hợp nhiều dự án và vẽ biểu đồ. Có một nhà máy, chưa cần đăng nhập; một dự án thuộc riêng một năm.

Người dùng muốn giao diện tiếng Việt, ít thông tin thừa, dễ thao tác với công thức và không phải cuộn qua lại. Chỉ giữ nguyên tên hàm quen thuộc như SUM, IF, AVERAGE. Code cần tách hàm/component rõ ràng, JSX xuống dòng; không viết cả khối giao diện trên một dòng.

Khi người dùng chỉ hỏi/đề nghị phân tích thì phân tích trước; khi cho phép code mới sửa chức năng. Dữ liệu là test, người dùng cho phép thay schema và bỏ tương thích cũ để thiết kế sạch. Quyền đó không có nghĩa được tự ý xóa database hoặc bỏ thay đổi đang có của người dùng.

Worktree hiện có rất nhiều file sửa, xóa và file mới chưa commit. Đặc biệt toàn bộ backend đang hiện là untracked trong git status. Giữ nguyên những thay đổi đó; không reset/checkout để quay về HEAD. Kiểm tra AGENTS.md nếu có trước khi sửa.

## 2. Stack và chạy ứng dụng

- Workspace Windows/PowerShell: `D:\WebCaiTienKKV`.
- Frontend: `frontend`, React 19, TypeScript, React Router SPA, Material UI 7, Vite 8; rich text dùng TipTap.
- Backend: `backend/backend`, ASP.NET Core .NET 8, EF Core SQL Server 8.0.22.
- Database SQL Server đã tạo và có chuỗi `ConnectionStrings:DefaultConnection` trong cấu hình runtime. Không in mật khẩu hoặc chép chuỗi kết nối vào tài liệu.
- Backend hiện dùng **5096**, không phải cổng 5031 của bản đầu. Profile http: `http://0.0.0.0:5096`.
- Frontend mặc định 5173, host `0.0.0.0`; `/api` proxy tới `http://localhost:5096`.
- Người phát triển chủ động chạy backend bằng Run and Debug. Không tự khởi động/dừng backend nếu chưa được yêu cầu; kiểm tra đúng đường dẫn tiến trình vì máy có thể chạy backend dự án khác.

Đọc thêm `frontend/README.md`, `backend/README.md`, `.vscode/launch.json`, `frontend/vite.config.ts`, `backend/backend/Properties/launchSettings.json`.

## 3. Trạng thái hiện tại: đã vượt qua các giai đoạn đầu trong chat

Đã có code lưu SQL cho dự án, field, mẫu, bố cục, giá trị, công thức riêng, chỉ tiêu/ánh xạ/tổng hợp và biểu đồ. Đã có engine .NET tính field, metric, dòng/cột tổng hợp, ô giao nhau, theo bộ lọc và xem trước công thức.

Frontend hiện dùng **WorkspaceStore theo phạm vi trang/năm/dự án**. Đã bỏ cách lưu toàn bộ snapshot vào localStorage, seed runtime và fallback tính toán frontend khi API lỗi. Không khôi phục các cơ chế này dựa vào lịch sử chat cũ.

Các file đã bị bỏ gồm `app/data/seed.ts`, `domain/state-validation.ts`, các repository localStorage và `services/kkv-service.ts`. Dữ liệu thử nằm trong `frontend/test-data/`. `createInitialState` tạo state trống phục vụ tải API; không phải nguồn demo cho runtime.

Không mặc định coi tổng hợp/biểu đồ là phần chưa triển khai. Phải kiểm tra source và tái hiện lỗi trước khi xác định công việc tiếp theo.

## 4. Quy tắc nghiệp vụ cần giữ

- ID là khóa liên kết. Tên hiển thị được đổi và được trùng. Không dùng tên, vị trí mảng hoặc code làm khóa quan hệ.
- **Project.code đã bị loại bỏ** bằng migration `RemoveProjectCode`. Dự án hiện có `name` riêng; không tạo lại ô mã dự án hay nhãn biểu đồ theo mã dự án.
- Phân loại dự án dùng ID danh mục: `categoryId → strategicMeasureId → improvementItemId`; `departmentId` độc lập. Nhãn trong DTO là dữ liệu tra cứu, không phải nguồn chỉnh sửa riêng.
- `targetName` và `targetCode` là tên/mã sản phẩm hoặc thiết bị áp dụng. Không nhầm `targetCode` với mã dự án đã bỏ.
- Deadline và targetDetails đã bị bỏ bằng các migration mới. Không thêm lại theo các đoạn chat cũ. Type hiện tại trong `domain/types.ts` và model/migration SQL là căn cứ khi README cũ còn sót mô tả.
- `catalogDrafts` chỉ là tên danh mục người dùng gõ trong form. Backend tìm/tạo đúng nhánh và lưu cùng dự án trong transaction; không lưu nó như thuộc tính nghiệp vụ lâu dài.
- Mẫu thay đổi truyền tới dự án còn kế thừa; phần ghi đè riêng giữ nguyên. Field thư viện, field riêng dự án và field hệ thống có chủ sở hữu rõ ràng.
- Trường theo mẫu được ẩn. Trường riêng được xóa mềm; dữ liệu/công thức liên quan cần được giữ.
- Field riêng của dự án được ánh xạ sang vị trí/chỉ tiêu tổng hợp chung. Ánh xạ hiển thị không tự tạo phép cộng; đọc đúng hàm phân giải trong `metadata.ts` trước khi thay đổi cách nhiều field cùng ánh xạ.
- Không có thuộc tính ghi đè ánh xạ nghĩa là kế thừa; thuộc tính có giá trị **null** nghĩa là chủ động không tổng hợp. Phải giữ khác biệt này qua JSON và SQL.
- Công thức tháng cấu hình theo đúng **một cột nhận kết quả**, có thể áp dụng cho các tháng chọn. Không đưa lại công thức chung cho mọi cột hoặc multi-select cột kết quả.
- Dùng `fieldReference`, `metricReference`, `summaryReference` đúng loại. Metric không phải field riêng dự án; ID cột tùy biến phải ổn định.
- Series phân biệt trục month/project/projectMonth, ghép theo khóa ổn định. LAST/CUMSUM chỉ có ý nghĩa theo chuỗi tháng; không ghép trực tiếp hai trục khác nhau.
- Ô trống trong phép toán số được coi là 0. Tham chiếu tháng ngoài năm trả 0 cho trường số. Lũy kế do người dùng viết tháng trước + tháng hiện tại; không đưa lại UI khởi tạo lũy kế riêng hoặc COALESCE.
- Giữ thứ tự ưu tiên công thức theo code backend: riêng theo dự án/tháng/cột, mẫu và công thức nền; kiểm tra cả quy tắc chủ động vô hiệu hóa công thức nền. UI phải hiển thị đúng nguồn có hiệu lực.
- Không tự thêm ngoặc thừa khi hiển thị công thức. Bảo toàn ý nghĩa biểu thức và cách người dùng đã nhập.

## 5. Tải, lưu và đồng bộ hiện tại

`GET /api/workspaces?year=...&view=...&projectId=...` tải snapshot theo scope. Các view: list, structure, project, formula, table, summary, charts. Project/formula cần projectId thích hợp. Bảng/biểu đồ không lấy toàn bộ monthlyValues thô.

`PATCH /api/workspaces` nhận `{scope, changes:[{collection,key,before,value}]}`:

- before null: tạo; value null: xóa theo quy tắc domain.
- So sánh bản ghi trước sửa với SQL; hai phiên sửa khác ô có thể thành công, sửa cùng bản ghi trả 409.
- Server gộp phạm vi đã tải với dữ liệu SQL đầy đủ trong transaction để giữ dự án/năm chưa tải.
- Đã bỏ endpoint PUT snapshot cấu hình/dữ liệu toàn ứng dụng. Không thêm lại autosave toàn app.

Cache frontend giới hạn khoảng 40 scope sạch; giữ bản nháp khi đổi trang. Tải lại các scope liên quan sau lưu; revalidate khi quay lại trang, focus/visibility hoặc nhận BroadcastChannel từ tab khác. Không có server push liên tục. Bản nháp chỉ giữ trong phiên; lỗi mạng/xung đột phải giữ bản nháp và báo chưa lưu, cho thử lại hoặc bỏ bản nháp có chủ đích.

Store cấu hình backend hiện còn kiểm tra/lưu cả đồ thị cấu hình. Đây là điểm có thể đo và tối ưu sau; không được đánh đổi tính nguyên tử hay làm mất phần chưa tải để giảm số câu SQL.

## 6. Tính toán, biểu đồ và chuyển mẫu

`POST /api/calculations/batch` tính field/metric/summaryColumn/summaryRow/summaryIntersection, kiểm tra version cấu hình, dữ liệu và dự án, có filteredProjectIds.

`POST /api/calculations/evaluate` xem trước AST với context hoặc contexts cùng năm. Frontend dùng `use-backend-preview.ts`; phải hủy/bỏ response cũ khi người dùng đổi biểu thức/ngữ cảnh.

`CalculationReader` đọc cache API. Kết quả chưa có thì để trống và thể hiện trạng thái tải/lỗi; không âm thầm tính thay bằng engine frontend. Engine TypeScript cũ được giữ làm oracle kiểm thử đối chiếu.

Trace dùng để mở cây phụ thuộc công thức, giữ đúng dự án/tháng/cột và tiền tố/hậu tố. Không bung toàn bộ phụ thuộc ngay khi hover. Không trộn đầu vào trực tiếp với các phụ thuộc sâu gây hiểu nhầm.

`POST /api/workspaces/template` tạo mẫu từ dự án và chuyển dự án nguồn trong transaction. Giữ ID thư viện, sao chép field riêng, ánh xạ AST/giá trị/biểu đồ, phụ thuộc ẩn và ghi đè tháng. Backend đối chiếu kết quả trước/sau cho các tháng/cột, lỗi thì rollback. Không thay luồng này bằng việc chỉ thêm template ở frontend hoặc tự đổi templateId.

Biểu đồ tổng hợp đọc metricId; biểu đồ dự án đọc fieldId. Cấu hình biểu đồ đã có trong SQL. `domain/ui-features.ts` hiện có `projectChartsVisible = false`: UI biểu đồ dự án đang được chủ động ẩn, không tự bật lại khi chưa được yêu cầu.

## 7. Các file nên đọc trước

Frontend:

1. `app/domain/types.ts`, `initial-state.ts`, `metadata.ts`, `project-information.ts`.
2. `app/context/kkv-context.tsx`.
3. `app/services/workspace-api.ts`, `workspace-store.ts`, `workspace-changes.ts`.
4. `app/services/calculation-reader.ts`, `calculation-cache.ts`, `calculations-api.ts`, `use-backend-preview.ts`, `chart-queries.ts`.
5. Các trang ProjectManagementPage, ProjectDetailPage, ProjectTablePage, FormulaConfigPage, StructureConfigPage, ChartsPage.
6. `components/summary-config/SummaryConfigTab.tsx`, các drawer quản lý field và `ConfigTemplatesTab.tsx`.

Backend:

1. `Program.cs`, model và `Data/KkvDbContext.cs`; migration mới nhất.
2. `Controllers/WorkspacesController.cs`, `Data/WorkspaceStore.cs`.
3. `Data/ConfigurationStore.cs`, `ProjectDataStore.cs`.
4. `Controllers/ProjectsController.cs`, `CalculationsController.cs`.
5. `Calculations/FieldFormulaEngine.cs`, `SummaryFormulaEngine.cs`, AstEvaluator và AstTypeChecker hiện có.
6. `backend/calculation-tests` để hiểu các hành vi đã được kiểm chứng.

## 8. Kiểm chứng trước và sau khi sửa

Frontend, trong `frontend`:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Backend, từ repository:

```powershell
dotnet build backend/backend
cd frontend
node scripts/export-summary-fixtures.mjs ../.tmp/summary-fixtures.json
cd ..
dotnet run --project backend/calculation-tests -- .tmp/summary-fixtures.json
dotnet run --project backend/calculation-tests -- .tmp/summary-fixtures.json --database
```

SQL test dùng transaction rollback. Khi backend đã được người phát triển chạy, có thể chạy `node backend/scripts/test-workspaces.mjs`; script sửa thử rồi khôi phục nội dung trong finally, revision vẫn tăng. Đọc script trước khi chạy. Không áp dụng lại các script API cũ đã không còn khớp thiết kế hiện tại.

Không reset hoặc seed lại database đã có dữ liệu để sửa lỗi UI. Chỉ chạy migration khi đã đọc migration và đúng phạm vi yêu cầu. Nếu binary bị khóa, báo đúng backend KKV cần rebuild; không dừng nhầm process backend dự án khác.

## 9. Việc cần làm khi tiếp quản

Chưa có tính năng mới cụ thể nào được giao trong yêu cầu bàn giao này. Hãy đọc source, xác nhận trạng thái và chờ yêu cầu tiếp theo của người dùng trước khi tự mở rộng nghiệp vụ.

Nếu được giao rà soát, ưu tiên tái hiện các luồng dễ lệch dữ liệu: thêm field → chuyển trang → quay lại; đổi tên/ẩn/xóa mềm; tạo/sửa mẫu; chuyển mẫu; sửa công thức theo tháng/cột; hai tab sửa cùng/khác ô; mất mạng; đổi năm/dự án khi request đang chạy; lọc dự án và xem tổng hợp/biểu đồ. Phân biệt dữ liệu chưa tải, đang tính, chưa lưu và dữ liệu thật sự trống.

Mọi báo cáo phải nêu điều đã xác minh, test đã chạy và phần chưa kiểm tra. Không khẳng định hết bug chỉ vì build/test đạt. Nếu tài liệu này lệch source mới hơn, ưu tiên model, migration và test hiện tại rồi cập nhật tài liệu.
