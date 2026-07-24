using System.Text.Json.Serialization;

namespace MirrorDownloadClient.Models;

/// <summary>
/// 软件目录条目，对应 GET /api/catalog 返回的单个软件。
/// </summary>
public class SoftwareEntry
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Version { get; set; } = string.Empty;
    public string OriginalUrl { get; set; } = string.Empty;
    public string MirrorUrl { get; set; } = string.Empty;
    public long Size { get; set; }
    public string Sha256 { get; set; } = string.Empty;
    public List<string> Platforms { get; set; } = new();
    public string Vendor { get; set; } = string.Empty;
    public string Homepage { get; set; } = string.Empty;

    /// <summary>
    /// 以人类可读形式返回文件大小（例如 12.3 MB）。
    /// </summary>
    [JsonIgnore]
    public string DisplaySize => FormatSize(Size);

    private static string FormatSize(long bytes)
    {
        if (bytes <= 0)
        {
            return "0 B";
        }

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
}
