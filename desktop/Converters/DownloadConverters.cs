using System.Globalization;
using System.Windows;
using System.Windows.Data;
using MirrorDownloadClient.Models;

namespace MirrorDownloadClient.Converters;

/// <summary>
/// DownloadStatus → 状态徽章背景色
/// </summary>
public class StatusToColorConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        if (value is DownloadStatus status)
        {
            return status switch
            {
                DownloadStatus.Downloading => "#6366F1",
                DownloadStatus.Paused => "#F59E0B",
                DownloadStatus.Completed => "#10B981",
                DownloadStatus.Failed => "#EF4444",
                DownloadStatus.Canceled => "#9CA3AF",
                _ => "#9CA3AF"
            };
        }
        return "#9CA3AF";
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

/// <summary>
/// DownloadStatus → 暂停按钮可见性（仅 Downloading 时可见）
/// </summary>
public class StatusToPauseVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return value is DownloadStatus.Downloading ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

/// <summary>
/// DownloadStatus → 恢复按钮可见性（Paused 或 Failed 时可见）
/// </summary>
public class StatusToResumeVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return value is DownloadStatus.Paused or DownloadStatus.Failed ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

/// <summary>
/// DownloadStatus → 取消按钮可见性（Downloading 或 Paused 时可见）
/// </summary>
public class StatusToCancelVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return value is DownloadStatus.Downloading or DownloadStatus.Paused ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

/// <summary>
/// DownloadStatus → 打开文件按钮可见性（仅 Completed 时可见）
/// </summary>
public class StatusToOpenVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return value is DownloadStatus.Completed ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

/// <summary>
/// bool? → Visibility（SHA256 校验通过时显示）
/// </summary>
public class BoolToVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return value is true ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}

/// <summary>
/// 字符串 → Visibility：空字符串（或 null）显示，非空隐藏。
/// 用于搜索框水印占位符。
/// </summary>
public class EmptyToVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return string.IsNullOrEmpty(value as string) ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
