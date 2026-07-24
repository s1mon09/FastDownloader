using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using MirrorDownloadClient.Models;

namespace MirrorDownloadClient.Services;

/// <summary>
/// 基于 HttpClient 的 API 客户端实现，对接 Cloudflare Workers 后端。
/// 默认 BaseAddress 为 http://localhost:8787（对应本地 wrangler dev）。
/// </summary>
public class ApiClient : IApiClient
{
    private readonly HttpClient _httpClient;
    private readonly JsonSerializerOptions _jsonOptions;

    public ApiClient(HttpClient httpClient)
    {
        _httpClient = httpClient;
        _jsonOptions = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        };
    }

    /// <inheritdoc />
    public async Task<List<SoftwareEntry>> GetCatalogAsync(CancellationToken cancellationToken = default)
    {
        var entries = await _httpClient.GetFromJsonAsync<List<SoftwareEntry>>("api/catalog", _jsonOptions, cancellationToken);
        return entries ?? new List<SoftwareEntry>();
    }

    /// <inheritdoc />
    public async Task<List<SoftwareEntry>> GetCatalogAsync(string category, CancellationToken cancellationToken = default)
    {
        var entries = await _httpClient.GetFromJsonAsync<List<SoftwareEntry>>(
            $"api/catalog?category={Uri.EscapeDataString(category)}",
            _jsonOptions,
            cancellationToken);
        return entries ?? new List<SoftwareEntry>();
    }

    /// <inheritdoc />
    public async Task<List<SoftwareEntry>> SearchAsync(string query, CancellationToken cancellationToken = default)
    {
        var entries = await _httpClient.GetFromJsonAsync<List<SoftwareEntry>>(
            $"api/catalog?q={Uri.EscapeDataString(query)}",
            _jsonOptions,
            cancellationToken);
        return entries ?? new List<SoftwareEntry>();
    }

    /// <inheritdoc />
    public async Task<GuideEntry?> GetGuideAsync(string manager, CancellationToken cancellationToken = default)
    {
        var guide = await _httpClient.GetFromJsonAsync<GuideEntry>(
            $"api/guide/{Uri.EscapeDataString(manager)}",
            _jsonOptions,
            cancellationToken);
        return guide;
    }

    /// <inheritdoc />
    public async Task<List<string>> GetGuidesListAsync(CancellationToken cancellationToken = default)
    {
        var resp = await _httpClient.GetFromJsonAsync<GuidesListResponse>(
            "api/guides", _jsonOptions, cancellationToken);
        return resp?.Data?.Select(g => g.Manager).ToList() ?? new List<string>();
    }

    /// <summary>
    /// /api/guides 响应结构，仅用于反序列化 manager 列表。
    /// </summary>
    private class GuidesListResponse
    {
        public List<GuideListItem> Data { get; set; } = new();
        public int Total { get; set; }
    }

    private class GuideListItem
    {
        public string Manager { get; set; } = string.Empty;
    }

    /// <inheritdoc />
    public Task<string> GetDownloadUrlAsync(string softwareId, CancellationToken cancellationToken = default)
    {
        // 下载端点 GET /download/:softwareId 由 Worker 流式代理，
        // 直接返回拼接后的绝对 URL 供 DownloadService 调用。
        string baseUrl = _httpClient.BaseAddress?.ToString().TrimEnd('/') ?? "http://localhost:8787";
        return Task.FromResult($"{baseUrl}/download/{Uri.EscapeDataString(softwareId)}");
    }
}
