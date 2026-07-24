using CommunityToolkit.Mvvm.ComponentModel;

namespace MirrorDownloadClient.Models;

/// <summary>
/// 下载状态枚举。
/// </summary>
public enum DownloadStatus
{
    Pending,
    Downloading,
    Paused,
    Completed,
    Failed,
    Canceled
}

/// <summary>
/// 下载项模型，记录单个下载任务的进度、状态与本地文件路径。
/// 使用 ObservableObject 以便 UI 绑定进度与状态变化。
/// </summary>
public partial class DownloadItem : ObservableObject
{
    [ObservableProperty]
    private string _id = string.Empty;

    [ObservableProperty]
    private string _softwareId = string.Empty;

    [ObservableProperty]
    private string _fileName = string.Empty;

    [ObservableProperty]
    private string _localPath = string.Empty;

    /// <summary>
    /// 临时分块文件路径（.part），下载完成前写入此文件，完成后重命名为 LocalPath。
    /// </summary>
    [ObservableProperty]
    private string _tempFilePath = string.Empty;

    /// <summary>
    /// 实际下载 URL（由 ApiClient.GetDownloadUrlAsync 返回）。
    /// </summary>
    [ObservableProperty]
    private string _downloadUrl = string.Empty;

    [ObservableProperty]
    private long _totalBytes;

    [ObservableProperty]
    private long _downloadedBytes;

    [ObservableProperty]
    private DownloadStatus _status = DownloadStatus.Pending;

    [ObservableProperty]
    private string _errorMessage = string.Empty;

    [ObservableProperty]
    private string _sha256 = string.Empty;

    /// <summary>
    /// SHA256 校验结果：true=通过, false=失败, null=未校验。
    /// </summary>
    [ObservableProperty]
    private bool? _sha256Verified;

    /// <summary>
    /// 下载进度百分比（0-100）。
    /// </summary>
    public double Progress => TotalBytes > 0
        ? (double)DownloadedBytes / TotalBytes * 100
        : 0;

    /// <summary>
    /// 以人类可读形式返回已下载大小（例如 12.3 MB）。
    /// </summary>
    public string DisplayDownloaded => FormatSize(DownloadedBytes);

    /// <summary>
    /// 以人类可读形式返回总大小。
    /// </summary>
    public string DisplayTotal => FormatSize(TotalBytes);

    /// <summary>
    /// 下载速度（字节/秒），由 DownloadService 在下载过程中更新。
    /// </summary>
    [ObservableProperty]
    private long _speedBytesPerSecond;

    /// <summary>
    /// 人类可读的下载速度。
    /// </summary>
    public string DisplaySpeed => SpeedBytesPerSecond > 0
        ? $"{FormatSize(SpeedBytesPerSecond)}/s"
        : "—";

    private static string FormatSize(long bytes)
    {
        if (bytes <= 0) return "0 B";
        string[] units = { "B", "KB", "MB", "GB", "TB" };
        double size = bytes;
        int unitIndex = 0;
        while (size >= 1024 && unitIndex < units.Length - 1)
        {
            size /= 1024;
            unitIndex++;
        }
        return $"{size:0.##} {units[unitIndex]}";
    }

    /// <summary>
    /// 当下载字节数变化时同步刷新 Progress 绑定。
    /// </summary>
    partial void OnDownloadedBytesChanged(long value)
    {
        OnPropertyChanged(nameof(Progress));
        OnPropertyChanged(nameof(DisplayDownloaded));
    }

    partial void OnTotalBytesChanged(long value)
    {
        OnPropertyChanged(nameof(Progress));
        OnPropertyChanged(nameof(DisplayTotal));
    }

    partial void OnSpeedBytesPerSecondChanged(long value)
    {
        OnPropertyChanged(nameof(DisplaySpeed));
    }
}
