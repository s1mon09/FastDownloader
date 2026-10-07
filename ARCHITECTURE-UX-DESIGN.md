# 架构感知下载体验设计

## 目标与交互原则

让普通用户无需先理解 `x64 / AMD64 / ARM64 / Apple Silicon` 的差别，也尽量避免装错包。首页提供可手动纠正的“我的设备”档案（系统 + 芯片），下载弹窗将可信的设备档案用于推荐；最终下载动作仍然是一个明确的主按钮。

系统与架构优先使用浏览器明确提供的 Client Hints；系统再回退到 UA 和 `navigator.platform`，CPU 只接受明确的架构/位数线索。不把所有 Mac 都猜成 Intel，也不把“浏览器没暴露架构”当作 x64。Android/iOS/iPadOS/Windows Phone 不误归类为 Linux/macOS/Windows；ChromeOS 也不自动映射成 Linux 桌面目标。移动设备芯片不用于推荐桌面安装包。无法确认时，设备档案分别显示系统/芯片未知，不将内部 Windows/x64 占位值当成识别结果；首页不据此过滤或标记卡片，下载弹窗要求用户先确认桌面系统与必要的架构。用户可点“重新识别”清除手动覆盖，再在本机读取浏览器公开提示。识别不收集序列号等硬件标识，也不单独上传结果；手动偏好仅保存在本机。

目录中的架构字段只录入有官方依据的实际包。若厂商提供通用包（如 Node.js macOS `.pkg`），显示为“通用版”，不要求用户在 Intel 与 Apple 芯片之间做无意义选择；若暂未维护独立架构包，说明仍采用官方默认链接，不伪称已兼容 ARM64。选中一个下载资产不会反向修改用户的设备芯片偏好。

## 入口与信息层级

1. **首页设备档案**：在搜索和目录之前分别显示操作系统、CPU 架构的自动识别/本机保存/未知/移动设备状态；系统与芯片均可手动调整，并可一键清除手动覆盖后重新识别。未知系统不会默认按 Windows 筛选；未知芯片不会默认按 x64 推荐。选择器提供纠正入口，且说明检测仅在本机读取浏览器公开提示。
2. **软件卡片**：仅对确实有架构专属包且与可信设备架构精确匹配的软件显示短标签（例如“推荐 · ARM64”或“通用版”），不在其余条目堆叠技术徽章。
3. **下载弹窗**：保持系统选择在前；当该软件当前系统有多个架构包时提供明确选项，附带常见设备解释；主按钮和复制链接始终对应当前选中架构。仅有一个与设备匹配的包时可直接推荐；只有不匹配包或设备芯片未知时，不预选架构，用户明确选择后才可下载。支持单一通用包时说明可用于 Intel 与 Apple Silicon。
4. **边界提示**：数据未确认、浏览器未能识别或目标架构无包时，给出可理解的提示和手动调整入口；Android/iOS/Windows Phone 不映射为桌面平台；ChromeOS 不自动映射为 Linux 桌面目标；未匹配的系统在弹窗中必须先手动确认，之后才生成下载链接。不把另一种处理器架构静默当作兼容包。用户明确手选某个安装包后，不反向覆盖设备芯片偏好。

## 首批已核验的软件架构矩阵

| 软件 | 系统与架构 | 官方包策略 |
| --- | --- | --- |
| Node.js | Windows x64 / ARM64；macOS 通用；Linux x64 / ARM64 | Windows MSI、macOS 官方 `.pkg`、Linux xz 压缩包 |
| Visual Studio Code | Windows、macOS、Linux：x64 / ARM64 | Microsoft stable 下载端点；保留现有 x64 路径并加入 ARM64 路径 |
| kubectl | Windows、macOS、Linux：amd64 / arm64 | Kubernetes 官方二进制路径 |

CPU 架构不代替 Linux 发行版/包格式选择；例如 `.deb`、`.rpm`、AppImage 属于安装包格式维度，未来若产品需要应单独建模。旧版 32 位 x86 也不在本批次中承诺支持。

## 开源实现对照与取舍（2026-10-07）

- [Bowser](https://github.com/bowser-js/bowser) 是 MIT 许可的轻量浏览器/平台解析器；它允许将 `navigator.userAgentData` 与 UA 一起输入，并将 `mobile`、`platform`、`architecture` 等结构化 Client Hints 纳入判断。本项目借鉴其“优先结构化提示、再回退 UA”的次序，但不引入它：本站不需要浏览器名称/版本和兼容性规则，CPU 包选择仍需要本站严格的 unknown/不猜策略。
- [UAParser.js](https://github.com/faisalman/ua-parser-js) 覆盖面更广，并持续扩展 OS、CPU 和 Client Hints 规则；但其 v2 开源版为 AGPLv3，v1 的 README 将 Client Hints 列为不支持。本站只需极少数桌面系统/架构，不为这点功能引入更大的规则库或改变许可证义务。
- [ua-parser/uap-core 的 OS 正则](https://github.com/ua-parser/uap-core/blob/master/regexes.yaml) 将 CrOS 单列为 Chrome OS，而不是 Linux；据此，Chromebook 不直接获得 Linux 桌面安装包推荐。用户若实际使用 Chromebook 的 Linux 开发环境，可在弹窗中明确选择 Linux。 [device-detector-js](https://github.com/varienos/device-detector-js) 也展示了对 Windows Phone、iPad 桌面模式和 Client Hints 的渐进式处理，但仓库当前仅有一个提交；本项目只借鉴边界思路，不引入依赖。
- [UA-CH 规范](https://github.com/WICG/ua-client-hints) 以及 [MDN NavigatorUAData 文档](https://developer.mozilla.org/en-US/docs/Web/API/NavigatorUAData) 表明：`mobile`、`platform` 是低熵属性，`architecture`、`bitness` 通过高熵查询获得；MDN 将 API 标为有限可用。因此实现要消费 `mobile` 信号、对高熵查询失败作降级，并始终保留未知状态与手动确认，而不能把 UA-CH 当成所有浏览器都具备的保证。
- 本轮具体补强：采用 `userAgentData.mobile` 防止移动 UA 被缩减后按桌面安装包推荐；显式排除 Windows Phone/IEMobile；遇到 32 位声明与 64 位架构冲突时拒绝推荐；不再把 BSD 或 ChromeOS 标记映射为 Linux。没有新增运行时依赖。

## 官方依据与直链核验

- Node.js 官方发布目录：[v24.17.0 文件索引](https://nodejs.org/download/release/v24.17.0/)；目录可见 `win-arm64`、Windows ARM64 MSI、macOS/Linux ARM64 二进制。当前目录版本 24.18.0 的 Windows MSI、macOS/Linux ARM64 tar.xz 直链也已 HEAD 核验为 HTTP 200。macOS 官方索引提供单一 `.pkg`，作为通用安装器使用。
- VS Code：[官方下载页](https://code.visualstudio.com/download)明确列出 Windows ARM64、macOS Apple silicon/Intel、Linux ARM64。当前目录 1.127.0 的 ARM64 Windows、macOS、Linux stable 下载端点均已 HEAD 核验为 HTTP 200。
- Kubernetes：[macOS 安装文档](https://kubernetes.io/docs/tasks/tools/install-kubectl-macos/)分别给出 Intel `darwin/amd64` 与 Apple Silicon `darwin/arm64`；[发布下载说明](https://kubernetes.io/releases/download/)说明跨系统与硬件架构发行。当前目录 1.37.1 的 Windows、macOS、Linux ARM64 直链均已 HEAD 核验为 HTTP 200。

## 兼容约定

`architectureUrls` 是可选数据字段，缺失时旧 `platformUrls` 行为保持不变。前端把已确认或用户明确选择的架构作为可选参数传给既有 `/download/:softwareId?platform=...` 路由；Worker 只从打包目录中的静态架构映射选择 URL，不接受用户传入的任意地址。旧客户端省略 `arch` 参数时继续走原系统默认包。
