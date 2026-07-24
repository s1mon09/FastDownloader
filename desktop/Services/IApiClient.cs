using MirrorDownloadClient.Models;

namespace MirrorDownloadClient.Services;

/// <summary>
/// 后端 API 客户端接口，封装镜像目录、换源指南与下载地址相关请求。
/// </summary>
public interface IApiClient
{
    /// <summary>
    /// 获取全部软件目录。
    /// </summary>
    Task<List<SoftwareEntry>> GetCatalogAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// 按类别获取软件目录。
    /// </summary>
    /// <param name="category">类别标识（例如 language、browser）。</param>
    Task<List<SoftwareEntry>> GetCatalogAsync(string category, CancellationToken cancellationToken = default);

    /// <summary>
    /// 按关键词搜索软件。
    /// </summary>
    /// <param name="query">搜索关键词，匹配名称或描述。</param>
    Task<List<SoftwareEntry>> SearchAsync(string query, CancellationToken cancellationToken = default);

    /// <summary>
    /// 获取指定包管理器的换源指南。
    /// </summary>
    /// <param name="manager">包管理器标识（例如 pip、npm）。</param>
    Task<GuideEntry?> GetGuideAsync(string manager, CancellationToken cancellationToken = default);

    /// <summary>
    /// 获取换源指南列表（所有包管理器概览），对应 GET /api/guides。
    /// 返回每项的 manager 标识，用于动态填充 UI 的包管理器选择列表。
    /// </summary>
    Task<List<string>> GetGuidesListAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// 获取指定软件的镜像下载地址（GET /download/:softwareId）。
    /// </summary>
    /// <returns>可直接发起下载的绝对 URL。</returns>
    Task<string> GetDownloadUrlAsync(string softwareId, CancellationToken cancellationToken = default);
}
