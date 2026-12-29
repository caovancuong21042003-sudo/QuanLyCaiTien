using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

internal static class WorkspaceWriteLock
{
    // Điều phối đọc (Shared) và ghi (Exclusive) trên một khóa ứng dụng thống nhất,
    // tránh khóa phạm vi RangeS-S/RangeI-N của Serializable gây treo 30s hoặc deadlock SQL.
    public static Task Acquire(KkvDbContext db, CancellationToken ct) =>
        AcquireMode(db, "Exclusive", "Máy chủ đang lưu thay đổi khác. Bản nháp được giữ; hãy thử lưu lại.", ct);

    public static Task AcquireShared(KkvDbContext db, CancellationToken ct) =>
        AcquireMode(db, "Shared", "Dữ liệu đang được cập nhật đồng thời. Hãy thử tải lại.", ct);

    private static async Task AcquireMode(KkvDbContext db, string mode, string busyMessage, CancellationToken ct)
    {
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                DECLARE @result int;
                EXEC @result = sp_getapplock @Resource = 'KKV.Workspace.Write',
                    @LockMode = {mode}, @LockOwner = 'Transaction', @LockTimeout = 10000;
                IF @result < 0 THROW 51000, 'Workspace lock timeout', 1;
                """, ct);
        }
        catch (SqlException e) when (e.Number is 51000 or 1205 or -2)
        {
            throw new ConfigurationConflictException(busyMessage);
        }
    }
}
