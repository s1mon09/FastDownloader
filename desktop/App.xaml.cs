using System.Windows;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using MirrorDownloadClient.Services;
using MirrorDownloadClient.ViewModels;
using MirrorDownloadClient.Views;

namespace MirrorDownloadClient;

/// <summary>
/// 应用程序入口，配置 DI 容器并注册 HttpClient、Services、ViewModels 与 Views。
/// </summary>
public partial class App : Application
{
    private const string DefaultApiBaseAddress = "https://mirror-download-platform.s1mon09.workers.dev";

    private readonly IHost _host;

    public App()
    {
        _host = Host.CreateDefaultBuilder()
            .ConfigureServices(ConfigureServices)
            .Build();
    }

    private static void ConfigureServices(IServiceCollection services)
    {
        // HttpClient：默认指向 Cloudflare Workers 生产部署地址
        // 可通过环境变量 UPSTREAM_API 覆盖（例如本地 wrangler dev：http://localhost:8787）。
        string baseAddress = Environment.GetEnvironmentVariable("UPSTREAM_API")
            ?? DefaultApiBaseAddress;

        // 仅允许 HTTPS 或本地回环地址，防止配置失误导致凭据/流量明文外泄
        ValidateApiBaseAddress(baseAddress);

        services.AddHttpClient<ApiClient>(client =>
        {
            client.BaseAddress = new Uri(baseAddress);
            client.Timeout = TimeSpan.FromSeconds(30);
        });

        // API 客户端（typed HttpClient 已注册，ApiClient 通过构造注入 HttpClient）
        services.AddSingleton<IApiClient>(sp =>
            sp.GetRequiredService<ApiClient>());

        // 下载服务（使用独立的 HttpClient，设置更长的超时和 Range 支持）
        services.AddHttpClient<DownloadService>(client =>
        {
            client.BaseAddress = new Uri(baseAddress);
            client.Timeout = TimeSpan.FromHours(1); // 大文件下载需要长超时
        });
        services.AddSingleton<IDownloadService>(sp =>
            sp.GetRequiredService<DownloadService>());

        // 一键换源服务
        services.AddSingleton<SourceSwitchService>();

        // 关于页面健康检查专用 HttpClient（短超时，复用同一后端地址）
        services.AddHttpClient("AboutHealth", client =>
        {
            client.BaseAddress = new Uri(baseAddress);
            client.Timeout = TimeSpan.FromSeconds(10);
        });

        // ViewModels
        services.AddSingleton<CatalogViewModel>();
        services.AddSingleton<DownloadsViewModel>();
        services.AddSingleton<GuidesViewModel>();
        services.AddSingleton<AboutViewModel>();
        services.AddSingleton<MainViewModel>();

        // Views
        services.AddSingleton<MainWindow>();
        services.AddTransient<CatalogView>();
        services.AddTransient<DownloadsView>();
        services.AddTransient<GuidesView>();
        services.AddTransient<AboutView>();
    }

    /// <summary>
    /// 校验 API 地址：仅放行 HTTPS 与本地回环（localhost/127.0.0.1）的 HTTP，
    /// 防止 UPSTREAM_API 配置为远程明文地址导致流量被窃听。
    /// </summary>
    private static void ValidateApiBaseAddress(string baseAddress)
    {
        if (!Uri.TryCreate(baseAddress, UriKind.Absolute, out var uri))
        {
            throw new InvalidOperationException($"UPSTREAM_API 不是合法的绝对地址: {baseAddress}");
        }

        bool isHttps = string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase);
        bool isLoopbackHttp = string.Equals(uri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase)
            && uri.Host is "localhost" or "127.0.0.1" or "[::1]" or "::1";

        if (!isHttps && !isLoopbackHttp)
        {
            throw new InvalidOperationException(
                "UPSTREAM_API 必须是 HTTPS 地址（本地开发可使用 http://localhost）。当前值: " + baseAddress);
        }
    }

    protected override async void OnStartup(StartupEventArgs e)
    {
        await _host.StartAsync();

        var mainWindow = _host.Services.GetRequiredService<MainWindow>();
        var mainViewModel = _host.Services.GetRequiredService<MainViewModel>();
        mainWindow.DataContext = mainViewModel;
        mainWindow.Show();

        base.OnStartup(e);
    }

    protected override async void OnExit(ExitEventArgs e)
    {
        using (_host)
        {
            await _host.StopAsync(TimeSpan.FromSeconds(5));
        }
        base.OnExit(e);
    }
}
