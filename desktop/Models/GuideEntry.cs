namespace MirrorDownloadClient.Models;

/// <summary>
/// 换源指南条目，对应 GET /api/guide/:manager 返回的结构化换源配置。
/// </summary>
public class GuideEntry
{
    public string Manager { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Mirror { get; set; } = string.Empty;
    public List<string> Commands { get; set; } = new();
    public string ConfigFile { get; set; } = string.Empty;
    public Dictionary<string, string> ConfigPath { get; set; } = new();
    public string Rollback { get; set; } = string.Empty;
}
