using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using MirrorDownloadClient.Models;
using MirrorDownloadClient.Services;

namespace MirrorDownloadClient.ViewModels;

/// <summary>
/// 软件目录列表视图模型，支持搜索、按类别过滤与发起下载。
/// </summary>
public partial class CatalogViewModel : ObservableObject
{
    private readonly IApiClient _apiClient;
    private readonly IDownloadService _downloadService;

    public ObservableCollection<SoftwareEntry> SoftwareEntries { get; } = new();

    /// <summary>
    /// 分类过滤选项。"全部" 表示不按分类过滤。
    /// 列表与后端 catalog.json 实际分类保持一致（language/browser/editor/tool），
    /// 避免出现选中后过滤出空结果的情况。
    /// </summary>
    public ObservableCollection<string> Categories { get; } =
        new() { "全部", "language", "browser", "editor", "tool" };

    [ObservableProperty]
    private string _searchText = string.Empty;

    [ObservableProperty]
    private string _selectedCategory = "全部";

    [ObservableProperty]
    [NotifyCanExecuteChangedFor(nameof(FilterCommand))]
    private bool _isLoading;

    [ObservableProperty]
    private string _errorMessage = string.Empty;

    public CatalogViewModel(IApiClient apiClient, IDownloadService downloadService)
    {
        _apiClient = apiClient;
        _downloadService = downloadService;
    }

    /// <summary>
    /// 加载软件目录。
    /// </summary>
    [RelayCommand]
    private async Task LoadAsync()
    {
        IsLoading = true;
        ErrorMessage = string.Empty;
        try
        {
            var entries = await _apiClient.GetCatalogAsync();
            SoftwareEntries.Clear();
            foreach (var entry in entries)
            {
                SoftwareEntries.Add(entry);
            }
        }
        catch (Exception ex)
        {
            ErrorMessage = $"加载目录失败：{ex.Message}";
        }
        finally
        {
            IsLoading = false;
        }
    }

    /// <summary>
    /// 根据搜索框与类别过滤条件重新拉取目录。
    /// </summary>
    [RelayCommand(CanExecute = nameof(CanFilter))]
    private async Task FilterAsync()
    {
        IsLoading = true;
        ErrorMessage = string.Empty;
        try
        {
            List<SoftwareEntry> entries;
            if (!string.IsNullOrWhiteSpace(SearchText))
            {
                entries = await _apiClient.SearchAsync(SearchText.Trim());
            }
            else if (!string.IsNullOrEmpty(SelectedCategory) && SelectedCategory != "全部")
            {
                entries = await _apiClient.GetCatalogAsync(SelectedCategory);
            }
            else
            {
                entries = await _apiClient.GetCatalogAsync();
            }

            SoftwareEntries.Clear();
            foreach (var entry in entries)
            {
                SoftwareEntries.Add(entry);
            }
        }
        catch (Exception ex)
        {
            ErrorMessage = $"过滤目录失败：{ex.Message}";
        }
        finally
        {
            IsLoading = false;
        }
    }

    private bool CanFilter() => !IsLoading;

    /// <summary>
    /// 发起指定软件的下载任务。
    /// </summary>
    [RelayCommand]
    private async Task DownloadAsync(SoftwareEntry? software)
    {
        if (software is null)
        {
            return;
        }
        await _downloadService.StartDownloadAsync(software);
    }
}
