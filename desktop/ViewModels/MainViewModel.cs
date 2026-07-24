using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace MirrorDownloadClient.ViewModels;

/// <summary>
/// 主视图模型，负责视图导航。CurrentView 绑定到 MainWindow 的 ContentControl。
/// </summary>
public partial class MainViewModel : ObservableObject
{
    private readonly CatalogViewModel _catalogViewModel;
    private readonly DownloadsViewModel _downloadsViewModel;
    private readonly GuidesViewModel _guidesViewModel;
    private readonly AboutViewModel _aboutViewModel;

    [ObservableProperty]
    private ObservableObject? _currentView;

    [ObservableProperty]
    private string _currentTitle = "软件目录";

    public MainViewModel(
        CatalogViewModel catalogViewModel,
        DownloadsViewModel downloadsViewModel,
        GuidesViewModel guidesViewModel,
        AboutViewModel aboutViewModel)
    {
        _catalogViewModel = catalogViewModel;
        _downloadsViewModel = downloadsViewModel;
        _guidesViewModel = guidesViewModel;
        _aboutViewModel = aboutViewModel;
        CurrentView = _catalogViewModel;
    }

    /// <summary>
    /// 导航到软件目录视图。
    /// </summary>
    [RelayCommand]
    private void NavigateToCatalog()
    {
        CurrentView = _catalogViewModel;
        CurrentTitle = "软件目录";
    }

    /// <summary>
    /// 导航到下载管理视图。
    /// </summary>
    [RelayCommand]
    private void NavigateToDownloads()
    {
        CurrentView = _downloadsViewModel;
        CurrentTitle = "下载管理";
    }

    /// <summary>
    /// 导航到换源指南视图。
    /// </summary>
    [RelayCommand]
    private void NavigateToGuides()
    {
        CurrentView = _guidesViewModel;
        CurrentTitle = "换源指南";
    }

    /// <summary>
    /// 导航到关于页面。
    /// </summary>
    [RelayCommand]
    private void NavigateToAbout()
    {
        CurrentView = _aboutViewModel;
        CurrentTitle = "关于";
    }
}
