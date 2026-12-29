using backend.Data;
using backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace backend.Controllers;

[ApiController]
[Route("api/localization")]
public sealed class LocalizationController(LocalizationStore store) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? language = null, CancellationToken ct = default)
    {
        try { return new JsonResult(await store.List(language, ct), WorkspaceStore.Json); }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Dữ liệu đang được cập nhật đồng thời. Hãy thử tải lại."); }
    }

    [HttpPut]
    public async Task<IActionResult> Save(SaveLocalizedTextsRequest request, CancellationToken ct)
    {
        try { return new JsonResult(await store.Save(request, ct), WorkspaceStore.Json); }
        catch (ConfigurationValidationException e) { return Problem(statusCode: 400, detail: e.Message); }
        catch (SqlException e) when (e.Number is 1205 or -2) { return Problem(statusCode: 409, detail: "Máy chủ đang lưu thay đổi khác. Hãy thử lưu lại."); }
    }
}
