using System.IO;
using System.Text.Json;
using MirrorDownloadClient.Models;

namespace MirrorDownloadClient.Services;

/// <summary>
/// 一键换源服务：定位配置文件、备份、写入镜像配置、回滚。
/// </summary>
public class SourceSwitchService
{
    private readonly IApiClient _apiClient;

    /// <summary>
    /// 备份目录，位于 %AppData%/MirrorDownloadClient/backups。
    /// </summary>
    private static readonly string BackupDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "MirrorDownloadClient", "backups");

    /// <summary>
    /// 换源操作记录文件，记录每个 manager 最近一次备份的位置。
    /// </summary>
    private static readonly string RecordFile = Path.Combine(BackupDir, "switch_records.json");

    /// <summary>
    /// 允许写入配置文件的根目录白名单（规范化后的全路径前缀）。
    /// 任何解析后的配置路径必须落在其中之一，否则拒绝写入，防止路径遍历攻击。
    /// </summary>
    private static readonly HashSet<string> AllowedConfigRoots = BuildAllowedRoots();

    private static HashSet<string> BuildAllowedRoots()
    {
        var roots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

        // 常见包管理器配置目录
        roots.Add(Path.Combine(appData, "pip"));
        roots.Add(Path.Combine(userProfile, ".npm"));
        roots.Add(Path.Combine(userProfile, ".yarnrc"));
        roots.Add(Path.Combine(userProfile, ".cargo"));
        roots.Add(Path.Combine(userProfile, ".rustup"));
        roots.Add(Path.Combine(userProfile, ".m2"));
        roots.Add(Path.Combine(userProfile, ".gradle"));
        roots.Add(Path.Combine(appData, "git"));
        roots.Add(Path.Combine(home, ".gitconfig"));
        roots.Add(Path.Combine(appData, "npm"));
        roots.Add(Path.Combine(appData, "yarn"));
        roots.Add(Path.Combine(home, ".docker"));
        roots.Add(Path.Combine(home, ".condarc"));
        roots.Add(Path.Combine(userProfile, ".conda"));
        return roots;
    }

    public SourceSwitchService(IApiClient apiClient)
    {
        _apiClient = apiClient;
        Directory.CreateDirectory(BackupDir);
    }

    /// <summary>
    /// 解析配置文件路径，将环境变量占位符展开为实际路径。
    /// 返回 null 表示当前平台不支持；路径非法（不在白名单内）时也返回 null。
    /// </summary>
    public string? ResolveConfigPath(GuideEntry guide)
    {
        string platform = GetCurrentPlatform();
        if (!guide.ConfigPath.TryGetValue(platform, out var rawPath) || string.IsNullOrWhiteSpace(rawPath))
        {
            return null; // 当前平台不支持
        }

        // 展开 %APPDATA% 等环境变量
        var expanded = Environment.ExpandEnvironmentVariables(rawPath);

        // 解析为全路径，消除 .. 等相对路径片段
        string fullPath;
        try
        {
            fullPath = Path.GetFullPath(expanded);
        }
        catch
        {
            return null; // 路径格式非法
        }

        // 路径遍历防护：只允许写入白名单根目录下
        bool isAllowed = AllowedConfigRoots.Any(root =>
            fullPath.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
            string.Equals(fullPath, root, StringComparison.OrdinalIgnoreCase));
        if (!isAllowed)
        {
            return null; // 路径不在允许范围内，拒绝
        }

        return fullPath;
    }

    /// <summary>
    /// 应用换源：备份现有配置 → 写入镜像配置 → 记录备份位置。
    /// 采用事务式处理：若写入新配置失败，自动恢复备份，避免留下半完成状态。
    /// </summary>
    /// <returns>操作结果消息。</returns>
    public async Task<string> ApplyAsync(GuideEntry guide)
    {
        var configPath = ResolveConfigPath(guide);
        if (configPath is null)
        {
            return $"当前平台不支持 {guide.DisplayName} 的一键换源，或目标路径不在允许范围内，请手动执行命令。";
        }

        // 确保目录存在
        var dir = Path.GetDirectoryName(configPath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        // 备份现有配置
        string? backupPath = null;
        bool hadOriginalFile = false;
        if (File.Exists(configPath))
        {
            hadOriginalFile = true;
            backupPath = Path.Combine(BackupDir, $"{guide.Manager}_{DateTime.Now:yyyyMMdd_HHmmss}.bak");
            File.Copy(configPath, backupPath, overwrite: true);
        }

        // 写入新配置；若失败则恢复备份，避免留下空文件或半完成配置
        try
        {
            await File.WriteAllTextAsync(configPath, guide.ConfigFile);
        }
        catch
        {
            // 写入失败：恢复原文件状态
            if (hadOriginalFile && backupPath is not null)
            {
                try { File.Copy(backupPath, configPath, overwrite: true); } catch { /* 恢复失败只能记录 */ }
            }
            else
            {
                // 原本无配置文件：删除可能创建的空文件
                try { if (File.Exists(configPath)) File.Delete(configPath); } catch { /* 忽略 */ }
            }
            throw;
        }

        // 记录备份位置，用于后续回滚
        var records = LoadRecords();
        records[guide.Manager] = new SwitchRecord
        {
            Manager = guide.Manager,
            ConfigPath = configPath,
            BackupPath = backupPath,
            AppliedAt = DateTime.Now,
            RollbackCommand = guide.Rollback
        };
        SaveRecords(records);

        var backupMsg = backupPath is not null ? "已备份原配置" : "原配置不存在，直接创建";
        return $"✅ {guide.DisplayName} 换源成功！{backupMsg}。镜像地址：{guide.Mirror}";
    }

    /// <summary>
    /// 回滚：恢复备份的配置文件。
    /// </summary>
    /// <returns>操作结果消息。</returns>
    public string Rollback(string manager)
    {
        var records = LoadRecords();
        if (!records.TryGetValue(manager, out var record))
        {
            return $"⚠ 未找到 {manager} 的换源记录，无法回滚。";
        }

        if (record.BackupPath is not null && File.Exists(record.BackupPath))
        {
            // 有备份：恢复原文件
            if (File.Exists(record.ConfigPath))
            {
                File.Delete(record.ConfigPath);
            }
            File.Copy(record.BackupPath, record.ConfigPath);
            return $"✅ {manager} 已回滚到原始配置。";
        }
        else
        {
            // 无备份（说明换源前没有原配置）：删除新写入的配置
            if (File.Exists(record.ConfigPath))
            {
                File.Delete(record.ConfigPath);
            }
            return $"✅ {manager} 已删除镜像配置（换源前无原始配置文件）。";
        }
    }

    /// <summary>
    /// 检查指定 manager 是否有换源记录（可用于 UI 显示回滚按钮）。
    /// </summary>
    public bool HasSwitchRecord(string manager)
    {
        return LoadRecords().ContainsKey(manager);
    }

    /// <summary>
    /// 获取所有换源记录。
    /// </summary>
    public Dictionary<string, SwitchRecord> GetAllRecords()
    {
        return LoadRecords();
    }

    /// <summary>
    /// 判断当前操作系统平台。
    /// </summary>
    private static string GetCurrentPlatform()
    {
        return OperatingSystem.IsWindows() ? "windows"
             : OperatingSystem.IsMacOS() ? "macos"
             : "linux";
    }

    private Dictionary<string, SwitchRecord> LoadRecords()
    {
        if (!File.Exists(RecordFile)) return new();
        try
        {
            var json = File.ReadAllText(RecordFile);
            var records = JsonSerializer.Deserialize<Dictionary<string, SwitchRecord>>(json);
            return records ?? new();
        }
        catch { return new(); }
    }

    private void SaveRecords(Dictionary<string, SwitchRecord> records)
    {
        var json = JsonSerializer.Serialize(records, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(RecordFile, json);
    }
}

/// <summary>
/// 换源操作记录，持久化到磁盘用于回滚。
/// </summary>
public class SwitchRecord
{
    public string Manager { get; set; } = string.Empty;
    public string ConfigPath { get; set; } = string.Empty;
    public string? BackupPath { get; set; }
    public DateTime AppliedAt { get; set; }
    public string RollbackCommand { get; set; } = string.Empty;
}
