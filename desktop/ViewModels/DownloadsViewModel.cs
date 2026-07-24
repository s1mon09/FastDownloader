using System.Collections.ObjectModel;
using System.Diagnostics;
using System.IO;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using MirrorDownloadClient.Models;
using MirrorDownloadClient.Services;

namespace MirrorDownloadClient.ViewModels;

/// <summary>
/// 下载列表视图模型，提供暂停 / 恢复 / 取消 / 打开文件 / 打开目录操作。
/// </summary>
public partial class DownloadsViewModel : ObservableObject
{
    private readonly IDownloadService _downloadService;

    public ObservableCollection<DownloadItem> DownloadItems { get; } = new();

    [ObservableProperty]
    private string _errorMessage = string.Empty;

    /// <summary>
    /// 下载目录路径。
    /// </summary>
    private static readonly string DownloadDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        "Downloads",
        "MirrorDownloadClient");

    public DownloadsViewModel(IDownloadService downloadService)
    {
        _downloadService = downloadService;
        RefreshItems();
    }

    /// <summary>
    /// 空状态提示可见性（无下载项时显示）。
    /// </summary>
    public System.Windows.Visibility EmptyStateVisibility =>
        DownloadItems.Count == 0 ? System.Windows.Visibility.Visible : System.Windows.Visibility.Collapsed;

    /// <summary>
    /// 列表可见性（有下载项时显示）。
    /// </summary>
    public System.Windows.Visibility ListVisibility =>
        DownloadItems.Count > 0 ? System.Windows.Visibility.Visible : System.Windows.Visibility.Collapsed;

    /// <summary>
    /// 同步下载服务中的下载项到本地集合。
    /// </summary>
    [RelayCommand]
    private void RefreshItems()
    {
        DownloadItems.Clear();
        foreach (var item in _downloadService.Items)
        {
            DownloadItems.Add(item);
        }
        OnPropertyChanged(nameof(EmptyStateVisibility));
        OnPropertyChanged(nameof(ListVisibility));
    }

    /// <summary>
    /// 暂停指定下载。
    /// </summary>
    [RelayCommand]
    private void Pause(string? downloadId)
    {
        if (!string.IsNullOrEmpty(downloadId))
        {
            _downloadService.Pause(downloadId);
        }
    }

    /// <summary>
    /// 恢复指定下载。
    /// </summary>
    [RelayCommand]
    private void Resume(string? downloadId)
    {
        if (!string.IsNullOrEmpty(downloadId))
        {
            _downloadService.Resume(downloadId);
        }
    }

    /// <summary>
    /// 取消指定下载。
    /// </summary>
    [RelayCommand]
    private void Cancel(string? downloadId)
    {
        if (!string.IsNullOrEmpty(downloadId))
        {
            _downloadService.Cancel(downloadId);
        }
    }

    /// <summary>
    /// 打开已下载完成的文件所在目录。
    /// </summary>
    [RelayCommand]
    private void OpenFile(DownloadItem? item)
    {
        if (item is null || string.IsNullOrEmpty(item.LocalPath) || !File.Exists(item.LocalPath))
        {
            return;
        }

        try
        {
            // 在资源管理器中选中该文件
            Process.Start(new ProcessStartInfo
            {
                FileName = "explorer.exe",
                Arguments = $"/select,\"{item.LocalPath}\"",
                UseShellExecute = true
            });
        }
        catch { /* 忽略打开错误 */ }
    }

    /// <summary>
    /// 打开下载目录。
    /// </summary>
    [RelayCommand]
    private void OpenDownloadFolder()
    {
        try
        {
            if (!Directory.Exists(DownloadDir))
            {
                Directory.CreateDirectory(DownloadDir);
            }
            Process.Start(new ProcessStartInfo
            {
                FileName = DownloadDir,
                UseShellExecute = true,
                Verb = "open"
            });
        }
        catch { /* 忽略打开错误 */ }
    }
}
