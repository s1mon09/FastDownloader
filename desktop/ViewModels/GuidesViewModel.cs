using System.Collections.ObjectModel;
using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using MirrorDownloadClient.Models;
using MirrorDownloadClient.Services;

namespace MirrorDownloadClient.ViewModels;

/// <summary>
/// 换源指南视图模型，加载包管理器换源配置并支持一键换源、复制命令、回滚。
/// </summary>
public partial class GuidesViewModel : ObservableObject
{
    private readonly IApiClient _apiClient;
    private readonly SourceSwitchService _sourceSwitchService;

    // 换源指南支持的包管理器清单，从后端 /api/guides 动态加载（LoadManagersAsync）。
    // 保留硬编码列表作为后端不可达时的兜底，避免 UI 空白。
    public ObservableCollection<string> Managers { get; } =
        new() { "pip", "npm", "yarn", "pnpm", "composer", "cargo", "docker", "apt", "brew", "maven", "go" };

    public ObservableCollection<GuideEntry> Guides { get; } = new();

    [ObservableProperty]
    private GuideEntry? _selectedGuide;

    [ObservableProperty]
    [NotifyCanExecuteChangedFor(nameof(LoadGuideCommand))]
    private string _selectedManager = "pip";

    [ObservableProperty]
    [NotifyCanExecuteChangedFor(nameof(LoadGuideCommand))]
    [NotifyCanExecuteChangedFor(nameof(ApplyMirrorCommand))]
    private bool _isLoading;

    [ObservableProperty]
    private string _errorMessage = string.Empty;

    /// <summary>
    /// 操作结果消息（换源成功/失败/回滚等）。
    /// </summary>
    [ObservableProperty]
    private string _statusMessage = string.Empty;

    /// <summary>
    /// 当前 manager 是否已有换源记录（控制回滚按钮可见性）。
    /// </summary>
    [ObservableProperty]
    private bool _hasSwitchRecord;

    /// <summary>
    /// 当前平台的配置文件路径。
    /// </summary>
    [ObservableProperty]
    private string _configPathDisplay = string.Empty;

    public GuidesViewModel(IApiClient apiClient, SourceSwitchService sourceSwitchService)
    {
        _apiClient = apiClient;
        _sourceSwitchService = sourceSwitchService;
        // 构造时异步拉取后端列表，失败则保留兜底硬编码列表
        _ = LoadManagersAsync();
    }

    /// <summary>
    /// 从后端 /api/guides 拉取包管理器清单，替换兜底列表。
    /// 失败时静默保留兜底列表，避免影响基本可用性。
    /// </summary>
    private async Task LoadManagersAsync()
    {
        try
        {
            var managers = await _apiClient.GetGuidesListAsync();
            if (managers.Count > 0)
            {
                // 保留当前选中项，避免重置列表后 SelectedManager 失效
                var current = SelectedManager;
                Managers.Clear();
                foreach (var m in managers)
                {
                    Managers.Add(m);
                }
                // 优先恢复原选中项；若后端列表不含则选第一项
                if (Managers.Contains(current))
                {
                    SelectedManager = current;
                }
                else
                {
                    SelectedManager = Managers[0];
                }
            }
        }
        catch
        {
            // 保留兜底列表
        }
    }

    /// <summary>
    /// 加载指定包管理器的换源指南。
    /// </summary>
    [RelayCommand(CanExecute = nameof(CanLoadGuide))]
    private async Task LoadGuideAsync()
    {
        if (string.IsNullOrEmpty(SelectedManager))
        {
            return;
        }

        IsLoading = true;
        ErrorMessage = string.Empty;
        StatusMessage = string.Empty;
        try
        {
            var guide = await _apiClient.GetGuideAsync(SelectedManager);
            if (guide is not null)
            {
                SelectedGuide = guide;
                // 若集合中已存在则替换，否则新增
                var existing = Guides.FirstOrDefault(g => g.Manager == guide.Manager);
                if (existing is not null)
                {
                    int index = Guides.IndexOf(existing);
                    Guides[index] = guide;
                }
                else
                {
                    Guides.Add(guide);
                }

                // 更新 UI 状态
                HasSwitchRecord = _sourceSwitchService.HasSwitchRecord(guide.Manager);
                var resolvedPath = _sourceSwitchService.ResolveConfigPath(guide);
                ConfigPathDisplay = resolvedPath ?? "当前平台不支持一键换源";
            }
            else
            {
                ErrorMessage = $"未找到 {SelectedManager} 的换源指南";
            }
        }
        catch (Exception ex)
        {
            ErrorMessage = $"加载换源指南失败：{ex.Message}";
        }
        finally
        {
            IsLoading = false;
        }
    }

    private bool CanLoadGuide() => !IsLoading && !string.IsNullOrEmpty(SelectedManager);

    /// <summary>
    /// 一键换源：备份现有配置并写入镜像配置。
    /// </summary>
    [RelayCommand(CanExecute = nameof(CanApplyMirror))]
    private async Task ApplyMirrorAsync()
    {
        if (SelectedGuide is null) return;

        IsLoading = true;
        ErrorMessage = string.Empty;
        StatusMessage = string.Empty;

        try
        {
            var result = await _sourceSwitchService.ApplyAsync(SelectedGuide);
            StatusMessage = result;
            HasSwitchRecord = _sourceSwitchService.HasSwitchRecord(SelectedGuide.Manager);
        }
        catch (Exception ex)
        {
            ErrorMessage = $"换源失败：{ex.Message}";
        }
        finally
        {
            IsLoading = false;
        }
    }

    private bool CanApplyMirror() => !IsLoading && SelectedGuide is not null;

    /// <summary>
    /// 回滚：恢复原始配置文件。
    /// </summary>
    [RelayCommand]
    private void Rollback()
    {
        if (SelectedGuide is null) return;

        try
        {
            var result = _sourceSwitchService.Rollback(SelectedGuide.Manager);
            StatusMessage = result;
            HasSwitchRecord = _sourceSwitchService.HasSwitchRecord(SelectedGuide.Manager);
        }
        catch (Exception ex)
        {
            ErrorMessage = $"回滚失败：{ex.Message}";
        }
    }

    /// <summary>
    /// 复制指定文本到剪贴板。
    /// </summary>
    [RelayCommand]
    private void Copy(string? text)
    {
        if (!string.IsNullOrEmpty(text))
        {
            Clipboard.SetText(text);
            StatusMessage = "已复制到剪贴板";
        }
    }
}
