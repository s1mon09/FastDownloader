using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace MirrorDownloadClient.Converters;

/// <summary>
/// 字符串 → Visibility（非空时可见，空字符串时折叠）。
/// </summary>
public class StringToVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        return !string.IsNullOrEmpty(value as string) ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
