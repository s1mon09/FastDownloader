using System.Collections.Concurrent;
using System.Collections.ObjectModel;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using MirrorDownloadClient.Models;

namespace MirrorDownloadClient.Services;

/// <summary>
/// 下载服务实现：支持真实 HTTP 下载、进度报告、暂停/恢复/取消、断点续传（Range）、
/// SHA256 校验，以及瞬时失败的指数退避自动重试。
/// </summary>
public class DownloadService : IDownloadService
{
    private readonly IApiClient _apiClient;
    private readonly HttpClient _httpClient;
    private readonly ObservableCollection<DownloadItem> _items = new();

    /// <summary>
    /// 每个 DownloadItem 对应的 CancellationTokenSource，用于暂停/取消。
    /// 使用 ConcurrentDictionary 以保证后台下载任务与 UI 线程并发访问的线程安全。
    /// </summary>
    private readonly ConcurrentDictionary<string, CancellationTokenSource> _ctsMap = new();

    /// <summary>
    /// 下载目录，默认为用户"下载"文件夹下的 MirrorDownloadClient 子目录。
    /// </summary>
    private static readonly string DownloadDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        "Downloads",
        "MirrorDownloadClient");

    /// <summary>
    /// 缓冲区大小：256 KB。在高速网络下比 80 KB 默认值有更好的吞吐量。
    /// </summary>
    private const int BufferSize = 262144;

    /// <summary>
    /// 瞬时失败最大重试次数（不含首次尝试）。
    /// </summary>
    private const int MaxRetries = 2;

    /// <summary>
    /// 重试之间的基础延迟（毫秒），实际延迟按指数退避：base * 2^(attempt-1)。
    /// </summary>
    private const int RetryBaseDelayMs = 1000;

    public DownloadService(IApiClient apiClient, HttpClient httpClient)
    {
        _apiClient = apiClient;
        _httpClient = httpClient;
        Directory.CreateDirectory(DownloadDir);
    }

    /// <inheritdoc />
    public IReadOnlyList<DownloadItem> Items => _items;

    /// <inheritdoc />
    public async Task<DownloadItem> StartDownloadAsync(SoftwareEntry software)
    {
        string downloadUrl = await _apiClient.GetDownloadUrlAsync(software.Id);

        var item = new DownloadItem
        {
            Id = Guid.NewGuid().ToString("N"),
            SoftwareId = software.Id,
            FileName = Path.GetFileName(new Uri(downloadUrl).LocalPath),
            DownloadUrl = downloadUrl,
            TotalBytes = software.Size,
            DownloadedBytes = 0,
            Status = DownloadStatus.Pending,
            Sha256 = software.Sha256,
            LocalPath = Path.Combine(DownloadDir, GetSafeFileName(software)),
            TempFilePath = Path.Combine(DownloadDir, GetSafeFileName(software) + ".part")
        };

        _items.Insert(0, item);

        // 启动后台下载任务
        _ = Task.Run(() => DownloadAsync(item));
        return item;
    }

    /// <inheritdoc />
    public void Pause(string downloadId)
    {
        var item = FindItem(downloadId);
        if (item is null || item.Status != DownloadStatus.Downloading) return;

        if (_ctsMap.TryGetValue(downloadId, out var cts))
        {
            cts.Cancel();
        }

        item.Status = DownloadStatus.Paused;
    }

    /// <inheritdoc />
    public void Resume(string downloadId)
    {
        var item = FindItem(downloadId);
        // 允许从 Paused 或 Failed 状态恢复：Failed 视为重试。
        // 这样 UI 中对失败项显示的"恢复"按钮才能真正触发重新下载。
        if (item is null || item.Status is not (DownloadStatus.Paused or DownloadStatus.Failed)) return;

        item.ErrorMessage = string.Empty;
        _ = Task.Run(() => DownloadAsync(item));
    }

    /// <inheritdoc />
    public void Cancel(string downloadId)
    {
        var item = FindItem(downloadId);
        if (item is null) return;
        if (item.Status is not (DownloadStatus.Downloading or DownloadStatus.Paused)) return;

        if (_ctsMap.TryGetValue(downloadId, out var cts))
        {
            cts.Cancel();
            _ctsMap.TryRemove(downloadId, out _);
        }

        item.Status = DownloadStatus.Canceled;

        // 清理临时文件
        try
        {
            if (File.Exists(item.TempFilePath))
            {
                File.Delete(item.TempFilePath);
            }
        }
        catch { /* 忽略清理错误 */ }
    }

    /// <summary>
    /// 核心下载流程：含瞬时失败的指数退避自动重试。
    /// 取消（暂停/取消）不触发重试；SHA256 校验失败不重试（视为永久错误）。
    /// </summary>
    private async Task DownloadAsync(DownloadItem item)
    {
        var cts = new CancellationTokenSource();
        _ctsMap[item.Id] = cts;
        var token = cts.Token;

        item.Status = DownloadStatus.Downloading;
        item.ErrorMessage = string.Empty;

        try
        {
            int attempt = 0;
            while (true)
            {
                try
                {
                    await DownloadOnceAsync(item, token);
                    return; // 下载成功完成（或 SHA256 失败已设置状态）
                }
                catch (OperationCanceledException)
                {
                    // 暂停或取消导致的取消，不重试
                    if (item.Status != DownloadStatus.Canceled)
                    {
                        item.Status = DownloadStatus.Paused;
                    }
                    return;
                }
                catch (Exception ex) when (attempt < MaxRetries && IsTransient(ex))
                {
                    // 瞬时错误：指数退避后重试
                    attempt++;
                    int delayMs = RetryBaseDelayMs * (1 << (attempt - 1));
                    item.ErrorMessage = $"下载失败，{delayMs}ms 后第 {attempt} 次重试：{ex.Message}";
                    try
                    {
                        await Task.Delay(delayMs, token);
                    }
                    catch (OperationCanceledException)
                    {
                        if (item.Status != DownloadStatus.Canceled)
                        {
                            item.Status = DownloadStatus.Paused;
                        }
                        return;
                    }
                    item.Status = DownloadStatus.Downloading;
                    item.ErrorMessage = string.Empty;
                }
                catch (Exception ex)
                {
                    // 非瞬时错误或重试次数用尽
                    item.Status = DownloadStatus.Failed;
                    item.ErrorMessage = ex.Message;
                    return;
                }
            }
        }
        finally
        {
            _ctsMap.TryRemove(item.Id, out _);
        }
    }

    /// <summary>
    /// 执行一次完整的下载尝试：断点续传、进度报告、SHA256 校验。
    /// 抛出异常表示本次尝试失败（调用方决定是否重试）。
    /// </summary>
    private async Task DownloadOnceAsync(DownloadItem item, CancellationToken token)
    {
        // 检查是否有 .part 文件可断点续传
        long existingBytes = 0;
        if (File.Exists(item.TempFilePath))
        {
            var fi = new FileInfo(item.TempFilePath);
            existingBytes = fi.Length;
            item.DownloadedBytes = existingBytes;
        }

        using var request = new HttpRequestMessage(HttpMethod.Get, item.DownloadUrl);

        // 断点续传：如果已有部分数据，发送 Range 请求
        if (existingBytes > 0)
        {
            request.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(existingBytes, null);
        }

        using var response = await _httpClient.SendAsync(
            request, HttpCompletionOption.ResponseHeadersRead, token);
        response.EnsureSuccessStatusCode();

        // 如果服务器返回 206 Partial Content，说明支持续传
        // 如果返回 200 OK，需要从头开始
        bool isResuming = response.StatusCode == System.Net.HttpStatusCode.PartialContent;
        long totalBytes = response.Content.Headers.ContentLength ?? 0;

        if (isResuming)
        {
            // 续传模式：总大小 = 已下载 + 剩余
            item.TotalBytes = existingBytes + totalBytes;
        }
        else
        {
            // 从头开始
            existingBytes = 0;
            item.DownloadedBytes = 0;
            item.TotalBytes = totalBytes > 0 ? totalBytes : item.TotalBytes;
        }

        // 打开文件流（续传用 Append 模式，新下载用 Create 模式）
        var fileMode = isResuming ? FileMode.Append : FileMode.Create;
        using var fileStream = new FileStream(
            item.TempFilePath, fileMode, FileAccess.Write, FileShare.None, BufferSize, useAsync: true);

        using var contentStream = await response.Content.ReadAsStreamAsync(token);

        var buffer = new byte[BufferSize];
        int bytesRead;
        var stopwatch = System.Diagnostics.Stopwatch.StartNew();
        long bytesThisSession = 0;
        int speedUpdateInterval = 0;

        while ((bytesRead = await contentStream.ReadAsync(buffer, token)) > 0)
        {
            await fileStream.WriteAsync(buffer.AsMemory(0, bytesRead), token);
            item.DownloadedBytes += bytesRead;
            bytesThisSession += bytesRead;

            // 每 500ms 更新一次速度显示
            speedUpdateInterval++;
            if (speedUpdateInterval >= 10)
            {
                speedUpdateInterval = 0;
                if (stopwatch.Elapsed.TotalSeconds > 0.5)
                {
                    item.SpeedBytesPerSecond = (long)(bytesThisSession / stopwatch.Elapsed.TotalSeconds);
                    bytesThisSession = 0;
                    stopwatch.Restart();
                }
            }
        }

        stopwatch.Stop();
        item.SpeedBytesPerSecond = 0;

        // 下载完成，重命名 .part 文件为最终文件名
        if (File.Exists(item.LocalPath))
        {
            File.Delete(item.LocalPath);
        }
        File.Move(item.TempFilePath, item.LocalPath);

        // SHA256 校验
        if (!string.IsNullOrEmpty(item.Sha256))
        {
            item.Sha256Verified = await VerifySha256Async(item.LocalPath, item.Sha256, token);
            if (item.Sha256Verified == false)
            {
                item.Status = DownloadStatus.Failed;
                item.ErrorMessage = "SHA256 校验失败，文件可能已损坏";
                return;
            }
        }

        item.Status = DownloadStatus.Completed;
    }

    /// <summary>
    /// 判断异常是否为值得重试的瞬时错误（网络层、超时、IO）。
    /// </summary>
    private static bool IsTransient(Exception ex)
    {
        if (ex is HttpRequestException) return true;
        // TaskCanceledException 包含 HttpClient 超时（无 InnerException）与外部取消（有 InnerException 为 OperationCanceledException）
        // 这里仅当不带 OCE 内部异常时视为超时；带 OCE 内部异常由外层 OperationCanceledException 分支处理。
        if (ex is TaskCanceledException tce && tce.InnerException is not OperationCanceledException) return true;
        if (ex is IOException) return true;
        return false;
    }

    /// <summary>
    /// 计算 SHA256 并与预期值比较。
    /// </summary>
    private static async Task<bool> VerifySha256Async(string filePath, string expectedSha256, CancellationToken ct)
    {
        try
        {
            using var sha256 = SHA256.Create();
            using var stream = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.Read, BufferSize, useAsync: true);
            var hashBytes = await sha256.ComputeHashAsync(stream, ct);
            string actualHash = BitConverter.ToString(hashBytes).Replace("-", "").ToLowerInvariant();
            return string.Equals(actualHash, expectedSha256.ToLowerInvariant(), StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }

    /// <summary>
    /// 生成安全的文件名。
    /// </summary>
    private static string GetSafeFileName(SoftwareEntry software)
    {
        if (!string.IsNullOrEmpty(software.OriginalUrl))
        {
            var name = Path.GetFileName(new Uri(software.OriginalUrl).LocalPath);
            if (!string.IsNullOrEmpty(name)) return name;
        }
        return $"{software.Id}-{software.Version}";
    }

    private DownloadItem? FindItem(string downloadId) =>
        _items.FirstOrDefault(i => i.Id == downloadId);
}
