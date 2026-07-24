using System.Drawing;
using System.Windows;
using WinForms = System.Windows.Forms;

namespace MirrorDownloadClient.Views;

/// <summary>
/// 主窗口，左侧导航栏 + 右侧 ContentControl 显示当前视图。
/// 关闭窗口时最小化到系统托盘，通过托盘菜单退出。
/// </summary>
public partial class MainWindow : Window
{
    private WinForms.NotifyIcon? _notifyIcon;
    private bool _forceExit;

    public MainWindow()
    {
        InitializeComponent();
        InitializeTrayIcon();
    }

    /// <summary>
    /// 初始化系统托盘图标与右键菜单。
    /// </summary>
    private void InitializeTrayIcon()
    {
        _notifyIcon = new WinForms.NotifyIcon
        {
            Icon = SystemIcons.Application,
            Visible = true,
            Text = "镜像下载加速客户端"
        };

        // 双击托盘图标显示窗口
        _notifyIcon.DoubleClick += (_, _) => ShowMainWindow();

        // 右键菜单
        var contextMenu = new WinForms.ContextMenuStrip();
        contextMenu.Items.Add("显示主窗口", null, (_, _) => ShowMainWindow());
        contextMenu.Items.Add(new WinForms.ToolStripSeparator());
        contextMenu.Items.Add("退出", null, (_, _) => ExitApplication());

        _notifyIcon.ContextMenuStrip = contextMenu;
    }

    /// <summary>
    /// 显示主窗口并激活。
    /// </summary>
    private void ShowMainWindow()
    {
        Show();
        WindowState = WindowState.Normal;
        Activate();
    }

    /// <summary>
    /// 强制退出应用程序。
    /// </summary>
    private void ExitApplication()
    {
        _forceExit = true;
        _notifyIcon?.Dispose();
        Application.Current.Shutdown();
    }

    /// <summary>
    /// 关闭窗口时最小化到托盘而非退出（除非强制退出）。
    /// </summary>
    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        if (!_forceExit)
        {
            e.Cancel = true;
            Hide();
            _notifyIcon?.ShowBalloonTip(
                2000, "镜像下载加速客户端",
                "已最小化到系统托盘，下载任务继续运行。",
                WinForms.ToolTipIcon.Info);
            base.OnClosing(e);
        }
        else
        {
            _notifyIcon?.Dispose();
            base.OnClosing(e);
        }
    }
}
