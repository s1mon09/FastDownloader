using MirrorDownloadClient.Models;

namespace MirrorDownloadClient.Services;

/// <summary>
/// 下载服务接口，负责管理下载任务（启动、暂停、恢复、取消）。
/// 具体的断点续传、SHA256 校验在 Task 8 中填充实现。
/// </summary>
public interface IDownloadService
{
    /// <summary>
    /// 当前所有下载项。
    /// </summary>
    IReadOnlyList<DownloadItem> Items { get; }

    /// <summary>
    /// 启动一个下载任务。
    /// </summary>
    /// <param name="software">要下载的软件条目。</param>
    /// <returns>新创建的下载项。</returns>
    Task<DownloadItem> StartDownloadAsync(SoftwareEntry software);

    /// <summary>
    /// 暂停指定下载。
    /// </summary>
    void Pause(string downloadId);

    /// <summary>
    /// 恢复指定下载。
    /// </summary>
    void Resume(string downloadId);

    /// <summary>
    /// 取消指定下载。
    /// </summary>
    void Cancel(string downloadId);
}
