using System.Diagnostics;
using System.Net.Http;
using System.Text.Json;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace MirrorDownloadClient.ViewModels;

/// <summary>
/// 关于页面视图模型，展示应用版本、后端地址、技术栈，
/// 支持在浏览器中打开相关链接以及异步检查后端健康状态。
/// </summary>
public partial class AboutViewModel : ObservableObject
{
    private const string GitHubUrlValue = "https://github.com/s1mon09/FastDownloader";
    private const string WorkerUrlValue = "https://api.kodao.site";
    private const string WebUrlValue = "https://mirror-download-station.pages.dev";

    private readonly HttpClient _httpClient;

    /// <summary>
    /// 应用版本号，从程序集元数据读取（由 MirrorDownloadClient.csproj 的 Version 决定），
    /// 避免与项目版本号脱节。
    /// </summary>
    [ObservableProperty]
    private string _version = typeof(AboutViewModel).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";

    /// <summary>
    /// 后端 API 基础地址（来自 DI 配置的 HttpClient BaseAddress）。
    /// </summary>
    [ObservableProperty]
    private string _apiBaseUrl = WorkerUrlValue;

    /// <summary>
    /// 项目描述。
    /// </summary>
    [ObservableProperty]
    private string _description =
        "镜像下载加速平台客户端，基于 Cloudflare Workers 全球边缘网络提供软件镜像目录、" +
        "代理下载加速与一键换源指南，帮助国内开发者快速获取所需开发工具与依赖。";

    /// <summary>
    /// GitHub 仓库地址。
    /// </summary>
    [ObservableProperty]
    private string _gitHubUrl = GitHubUrlValue;

    /// <summary>
    /// Cloudflare Workers 部署地址。
    /// </summary>
    [ObservableProperty]
    private string _workerUrl = WorkerUrlValue;

    /// <summary>
    /// Web 前端（Cloudflare Pages）地址。
    /// </summary>
    [ObservableProperty]
    private string _webUrl = WebUrlValue;

    /// <summary>
    /// 健康检查结果文本。
    /// </summary>
    [ObservableProperty]
    private string _healthStatus = string.Empty;

    /// <summary>
    /// 是否正在进行健康检查。
    /// </summary>
    [ObservableProperty]
    [NotifyCanExecuteChangedFor(nameof(CheckHealthCommand))]
    private bool _isCheckingHealth;

    /// <summary>
    /// 后端是否健康（最近一次检查结果）。
    /// </summary>
    [ObservableProperty]
    private bool _isHealthy;

    public AboutViewModel(IHttpClientFactory httpClientFactory)
    {
        _httpClient = httpClientFactory.CreateClient("AboutHealth");
        ApiBaseUrl = _httpClient.BaseAddress?.ToString().TrimEnd('/') ?? WorkerUrlValue;
    }

    /// <summary>
    /// 在默认浏览器中打开指定 URL。
    /// </summary>
    [RelayCommand]
    private void OpenUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return;
        }

        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
        }
        catch (Exception ex)
        {
            HealthStatus = $"无法打开链接：{ex.Message}";
        }
    }

    /// <summary>
    /// 异步检查后端健康状态（GET /api/health），并展示返回的状态、版本与目录条目数。
    /// </summary>
    [RelayCommand(CanExecute = nameof(CanCheckHealth))]
    private async Task CheckHealthAsync()
    {
        IsCheckingHealth = true;
        IsHealthy = false;
        HealthStatus = "正在检查后端健康状态……";

        try
        {
            using var response = await _httpClient.GetAsync("api/health");
            if (response.IsSuccessStatusCode)
            {
                string body = await response.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;

                string status = root.TryGetProperty("status", out var statusProp)
                    ? statusProp.GetString() ?? "unknown"
                    : "unknown";
                string backendVersion = root.TryGetProperty("version", out var versionProp)
                    ? versionProp.GetString() ?? "n/a"
                    : "n/a";
                int catalogCount = root.TryGetProperty("catalogCount", out var countProp)
                    ? countProp.GetInt32()
                    : 0;
                bool upstreamConfigured = root.TryGetProperty("upstreamConfigured", out var upstreamProp)
                    && upstreamProp.GetBoolean();

                IsHealthy = status.Equals("ok", StringComparison.OrdinalIgnoreCase);
                HealthStatus = IsHealthy
                    ? $"后端运行正常 | 状态：{status} | 版本：{backendVersion} | 目录条目：{catalogCount} | 上游已配置：{(upstreamConfigured ? "是" : "否")}"
                    : $"后端状态异常：{status}";
            }
            else
            {
                HealthStatus = $"后端响应异常：HTTP {(int)response.StatusCode} {response.StatusCode}";
            }
        }
        catch (TaskCanceledException)
        {
            HealthStatus = "健康检查超时，后端可能未启动或网络不可达。";
        }
        catch (Exception ex)
        {
            HealthStatus = $"健康检查失败：{ex.Message}";
        }
        finally
        {
            IsCheckingHealth = false;
        }
    }

    private bool CanCheckHealth() => !IsCheckingHealth;
}
