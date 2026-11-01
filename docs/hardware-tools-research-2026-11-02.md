# 硬件检测与监控工具来源核验（2026-11-02）

目录新增优先采用官方来源、明确的稳定版和可由 FastDownloader 代理实际传输的安装包。仅能打开产品页、会返回 HTML，或在 Worker 出口被拒绝的地址不作为下载条目。

## 已收录

### CPU-Z

收录 **3.01**（CPUID 于 2026-08-20 发布），Windows x86/x64 安装程序。CPUID 将其称为 freeware；页面没有明确说明企业部署或再分发授权，因此目录只提供官方下载安装，不承诺商业再分发权。CPUID 的版本维护采用静态人工复核，避免未经许可抓取官网。[1] [2] [3]

官方安装包：`https://download.cpuid.com/cpu-z/cpu-z_3.01-en.exe`。下载代理 Range 检查返回 HTTP `206`。

### HWMonitor

收录 **1.68**，Windows x86/x64 便携 ZIP；另有独立 ARM64 发行版，不作为此条目的下载版本。官方指南称基础版可免费使用和分发；PRO 为另行销售的增强版。目录使用静态人工维护，不推测更新地址。[4] [5] [6]

官方 ZIP：`https://download.cpuid.com/hwmonitor/hwmonitor_1.68.zip`。下载代理 Range 检查返回 HTTP `206` 和 `application/zip`。

### LibreHardwareMonitor

收录 **0.9.6**，Windows ZIP，项目许可为 MPL-2.0。GitHub 官方 Latest Release API 用 tag 与资产文件名同步最新正式版；目录匹配官方 `.NET 10` ZIP。该项目 README 警告 `librehardwaremonitor.com` 不是官方站点，应使用官方 GitHub 仓库及发布页。[7] [8] [9] [10]

官方 ZIP：`https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/v0.9.6/LibreHardwareMonitor.NET.10.zip`。下载代理 Range 检查返回 HTTP `206` 和 `application/zip`。

### Fan Control

收录 **284**，Windows 10/11 安装器；项目免费使用，但主程序闭源。版本同步使用官方 GitHub Releases API 的最新正式发布，并匹配官方安装器资产。官方首页显示版本可能滞后，因此以 Releases API 为准。[11] [12] [13]

官方安装器：`https://github.com/Rem0o/FanControl.Releases/releases/download/V284/FanControl_284_net_10_0_Installer.exe`。下载代理 Range 检查返回 HTTP `206`。

## 暂不收录

### GPU-Z

官方发布公告确认 **2.71.0**（2026-09-23）；产品页说明其 Windows x86/x64 支持及免费许可。但 TechPowerUp 下载页对自动访问返回 bot check，未能验证实际安装包直链；该页本身是 HTML，不能当作下载文件。待确认官方二进制入口后再收录。[14] [15] [16]

### HWiNFO

官方稳定版为 **8.54**，但本次对官方直接安装包的请求返回 HTTP 403，未通过 FastDownloader 下载代理验证。版本和许可已核实：64/ARM64 免费版限个人及非商业使用，商业使用需 Pro 许可；待官方文件源能从 Worker 稳定访问后再收录。[17] [18] [19]

### MSI Afterburner

MSI 全球产品页列有 **4.6.6 Final**，但当前可验证入口只有产品页，实际下载跳转带有可能过期的 CDN 签名参数。为了不保存短期 URL 或把网页误作安装包，暂不加入。[20]

### CrystalDiskInfo 与 CrystalDiskMark

官网分别列有 **9.9.3** 和 **9.0.3**，并从 Crystal Dew World 下载页链接到 SourceForge。虽然 Sandbox 的普通 Range 请求能取到二进制，本地 Wrangler Worker 出口在 SourceForge 重定向链上收到 HTTP 403 HTML，FastDownloader 最终返回 502。由于下载代理验证未通过，暂不加入；没有为此扩大 SourceForge 域名白名单。[21] [22] [23] [24] [25]

## 代理验证

2026-11-02 在本地 Wrangler 运行时，对最终收录的四款应用逐一发出 1 KiB Range 请求，均返回 HTTP `206` 和二进制内容。GitHub Release 资产会跳转到 `release-assets.githubusercontent.com`，因此下载代理只增加了这个精确主机到白名单；原有逐跳 HTTPS 与 host 校验保持不变。未验证通过的候选未进入目录。

## 官方来源

[1]: https://www.cpuid.com/softwares/cpu-z.html "CPU-Z 官方产品页"
[2]: https://www.cpuid.com/news/80-cpu-z-validation-v3.html "CPUID CPU-Z 3.01 发布公告"
[3]: https://www.cpuid.com/terms-of-service.html "CPUID 官方网站条款"
[4]: https://www.cpuid.com/softwares/hwmonitor.html "HWMonitor 官方产品页"
[5]: https://download.cpuid.com/hwmonitor/hwm_readme.pdf "CPUID HWMonitor 官方使用指南"
[6]: https://www.cpuid.com/softwares/hwmonitor-arm64.html "HWMonitor ARM64 官方产品页"
[7]: https://github.com/LibreHardwareMonitor/LibreHardwareMonitor "LibreHardwareMonitor 官方项目与 README"
[8]: https://api.github.com/repos/LibreHardwareMonitor/LibreHardwareMonitor/releases/latest "LibreHardwareMonitor 官方 Latest Release API"
[9]: https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/expanded_assets/v0.9.6 "LibreHardwareMonitor v0.9.6 官方发布资产"
[10]: https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/issues/2296 "LibreHardwareMonitor 官方关于冒名网站的说明"
[11]: https://getfancontrol.com/ "Fan Control 官方首页"
[12]: https://api.github.com/repos/Rem0o/FanControl.Releases/releases/latest "Fan Control 官方 Latest Release API"
[13]: https://github.com/Rem0o/FanControl.Releases "Fan Control 官方发布仓库"
[14]: https://www.techpowerup.com/352980/techpowerup-gpu-z-v2-71-0-released "TechPowerUp GPU-Z v2.71.0 官方发布公告"
[15]: https://www.techpowerup.com/gpuz/ "TechPowerUp GPU-Z 官方产品页"
[16]: https://www.techpowerup.com/download/techpowerup-gpu-z/ "TechPowerUp GPU-Z 官方下载页"
[17]: https://www.hwinfo.com/version-history/ "HWiNFO 官方版本历史"
[18]: https://www.hwinfo.com/download/ "HWiNFO 官方下载页"
[19]: https://www.hwinfo.com/licenses/ "HWiNFO 官方许可说明"
[20]: https://www.msi.com/Landing/afterburner "MSI Afterburner 全球官方页面"
[21]: https://crystalmark.info/en/download/ "Crystal Dew World 官方下载页"
[22]: https://crystalmark.info/en/software/crystaldiskinfo/crystaldiskinfo-history/ "CrystalDiskInfo 官方版本历史"
[23]: https://crystalmark.info/en/software/crystaldiskinfo/ "CrystalDiskInfo 官方产品页"
[24]: https://crystalmark.info/en/software/crystaldiskmark/crystaldiskmark-history/ "CrystalDiskMark 官方版本历史"
[25]: https://crystalmark.info/en/software/crystaldiskmark/ "CrystalDiskMark 官方产品页"
