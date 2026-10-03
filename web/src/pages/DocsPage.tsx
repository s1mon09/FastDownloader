import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import TocSidebar from '../components/TocSidebar';
import type { TocItem } from '../components/TocSidebar';
import CopyButton from '../components/CopyButton';
import Explainer, { StepsStrip } from '../components/Explainer';

/** 页面目录（同时作为侧边栏概要与小节顺序的单一真相来源） */
const DOC_SECTIONS: TocItem[] = [
  { id: 'intro', label: '平台简介', hint: '这是什么、能做什么' },
  { id: 'quickstart', label: '快速上手', hint: '三步开始使用' },
  { id: 'download', label: '下载与镜像源', hint: '选最快的线路' },
  { id: 'github', label: 'GitHub 加速', hint: 'Release / raw / clone' },
  { id: 'switch', label: '换源加速', hint: '依赖安装提速' },
  { id: 'env', label: '配置环境变量', hint: '解决命令找不到' },
  { id: 'versions', label: '历史版本', hint: '下载指定版本' },
  { id: 'checksum', label: '校验和验证', hint: '确认文件完整' },
  { id: 'shortcuts', label: '键盘快捷键', hint: '键盘流操作' },
  { id: 'faq', label: '常见问题', hint: 'FAQ 速查' },
  { id: 'about', label: '关于本项目', hint: '技术栈与开源' },
];

/** 键盘快捷键表 */
const SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ['/', 'Ctrl', 'K'], desc: '聚焦首页搜索框' },
  { keys: ['g', 'h'], desc: '返回软件目录首页' },
  { keys: ['?'], desc: '显示/隐藏快捷键帮助面板' },
  { keys: ['Esc'], desc: '关闭弹窗与帮助面板' },
];

/** 小节标题 — 带序号与锚点链接 */
function DocHeading({ id, children }: { id: string; children: ReactNode }) {
  const idx = DOC_SECTIONS.findIndex((s) => s.id === id) + 1;
  return (
    <h2 className="doc-h2" id={id}>
      <span className="doc-h2-idx">{String(idx).padStart(2, '0')}</span>
      <span className="doc-h2-text">{children}</span>
      <a className="doc-anchor" href={`#${id}`} aria-label="该小节锚点链接" title="跳转到该小节">
        #
      </a>
    </h2>
  );
}

/** 一条命令（可复制） */
function DocCmd({ text, comment }: { text: string; comment?: string }) {
  return (
    <div className="cmd-block">
      <span className="cmd-prompt">{comment ? '#' : '$'}</span>
      <code className="cmd-text">{text}</code>
      <CopyButton text={text} label="复制" />
    </div>
  );
}

/** 小节小结 — 每节末尾的一句话回顾，降低长文阅读负担 */
function DocSummary({ children }: { children: ReactNode }) {
  return (
    <Explainer variant="info" title="本节小结" icon="✓">
      {children}
    </Explainer>
  );
}

/**
 * 使用文档页 /docs
 *
 * 博客式长文布局：
 * - 左侧 sticky 目录侧边栏（概要 + 锚点跳转 + 滚动高亮）
 * - 右侧文章主体，按小节切分，每节带锚点
 * - 顶部阅读进度条 + 底部上一篇/下一篇
 */
export default function DocsPage() {
  const [progress, setProgress] = useState(0);

  // SEO：动态 title 和 meta description
  useEffect(() => {
    const prevTitle = document.title;
    const prevDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    const newTitle = '使用文档 · 下载 / 换源 / 环境变量 完整教程 | MIRROR_STATION';
    const newDesc = 'MIRROR_STATION 使用文档：如何从国内镜像高速下载软件、一键换源加速依赖安装、配置环境变量、下载历史版本，附校验和验证方法与常见问题解答。';
    document.title = newTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', newDesc);
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
    };
  }, []);

  // 阅读进度条
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <>
      {/* 阅读进度条 */}
      <div className="doc-progress" aria-hidden="true">
        <span className="doc-progress-bar" style={{ width: `${progress}%` }} />
      </div>

      <div className="page-head reveal">
        <div className="page-eyebrow">DOCS // 使用文档</div>
        <h1 className="page-title">
          使用<span className="accent">文档</span>
          <span className="cursor" aria-hidden="true" />
        </h1>
        <p className="page-sub">
          从下载软件到换源加速、环境变量配置与常见问题，一篇讲清楚。左侧目录可直接跳转到任意小节。
        </p>
      </div>

      {/* 阅读指引 — 先告诉读者「这是写给谁的、要花多久、读完能做什么」 */}
      <div className="read-guide reveal" style={{ animationDelay: '40ms' }}>
        <div className="read-guide-item">
          <span className="read-guide-k">适用人群</span>
          <span className="read-guide-v">第一次使用本站，或想系统了解全部功能</span>
        </div>
        <div className="read-guide-item">
          <span className="read-guide-k">预计阅读</span>
          <span className="read-guide-v">约 5 分钟，可按需跳读</span>
        </div>
        <div className="read-guide-item">
          <span className="read-guide-k">读完你能</span>
          <span className="read-guide-v">独立完成下载、校验、换源与常见问题排查</span>
        </div>
      </div>

      <div className="docs-layout reveal" style={{ animationDelay: '60ms' }}>
        {/* 左侧：目录概要侧边栏 */}
        <TocSidebar items={DOC_SECTIONS} title="本页概要">
          <div className="toc-quicklinks">
            <span className="toc-quicklinks-title">快捷入口</span>
            <Link to="/" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u25A6'}</span> 软件目录
            </Link>
            <Link to="/guides" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u21C4'}</span> 换源指南
            </Link>
            <Link to="/github" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u238B'}</span> GitHub 加速
            </Link>
            <Link to="/tools" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u2699'}</span> 开发者工具箱
            </Link>
          </div>
        </TocSidebar>

        {/* 右侧：文章主体 */}
        <article className="doc-article">
          {/* 01 平台简介 */}
          <section className="doc-section">
            <DocHeading id="intro">平台简介</DocHeading>
            <p className="doc-p">
              <b>MIRROR_STATION</b> 是一个面向国内开发者的软件下载加速平台。它把散落在各处的开源软件
              汇总到一处，并自动挑选可达的国内镜像线路，让你不必再忍受从国外源下载时的龟速与超时。
            </p>
            <div className="doc-cards">
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2193'}</span>
                <span className="doc-card-title">高速下载</span>
                <span className="doc-card-desc">华为云 / 南京大学等多镜像源竞速，国内线路最高可达数十 MB/s</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u21C4'}</span>
                <span className="doc-card-title">一键换源</span>
                <span className="doc-card-desc">pip / npm / cargo / apt 等包管理器一键切到国内源</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2699'}</span>
                <span className="doc-card-title">工具箱</span>
                <span className="doc-card-desc">命令生成、环境变量配置、镜像测速、一键安装脚本</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2318'}</span>
                <span className="doc-card-title">历史版本</span>
                <span className="doc-card-desc">按需回退到旧版本，兼容老项目与特定环境</span>
              </div>
            </div>
            <DocSummary>
              本站是一个<b>国内镜像加速的软件目录</b>，围绕「高速下载、一键换源、工具箱、历史版本」四件事，
              帮你绕开国外源慢与第三方站不安全的两个坑。
            </DocSummary>
          </section>

          {/* 02 快速上手 */}
          <section className="doc-section">
            <DocHeading id="quickstart">快速上手</DocHeading>
            <p className="doc-p">三步即可完成一次「下载 → 加速 → 安装」的完整流程：</p>
            <StepsStrip
              steps={[
                { n: 1, label: '搜索并打开软件' },
                { n: 2, label: '选镜像源下载' },
                { n: 3, label: '复制换源命令' },
                { n: 4, label: '终端执行安装' },
              ]}
            />
            <ol className="doc-steps">
              <li>
                在
                <Link to="/" className="link-cyan"> 软件目录 </Link>
                搜索软件名（支持中文与俗称，如「谷歌浏览器」「大模型」），或按类别筛选。
              </li>
              <li>
                进入详情页后点击<b>「下载」</b>按钮，在弹窗中选择镜像源（默认推荐最快线路）后开始下载。
              </li>
              <li>
                安装完成后回到本详情页，复制<b>换源命令</b>，在终端粘贴执行，让后续依赖安装也走国内源。
              </li>
              <li>
                遇到「命令找不到」时，前往
                <Link to="/tools" className="link-cyan"> 工具箱 </Link>
                「环境变量配置」生成配置命令。
              </li>
            </ol>
            <DocSummary>
              记住这条主线：<b>搜索 → 选镜像下载 → 复制换源命令 → 终端安装</b>。
              更详细的新手版流程见
              <Link to="/quickstart" className="link-cyan"> 快速上手</Link>。
            </DocSummary>
          </section>

          {/* 03 下载与镜像源 */}
          <section className="doc-section">
            <DocHeading id="download">下载与镜像源</DocHeading>
            <p className="doc-p">
              每个软件的下载弹窗里会列出若干<b>镜像源</b>，例如华为云、南京大学、阿里云。
              它们都是国内可直连的站点，速度远高于原始国外源。
            </p>
            <Explainer variant="info" title="你会被自动分配到最快的线路">
              当访问者位于国内时，后端会把下载请求 <b>302 重定向</b>到已探测可用的国内镜像，
              由镜像直供文件；若镜像不可用则自动回退到平台代理，<b>无需你手动选择</b>。
            </Explainer>
            <ul className="doc-list">
              <li><b>多源竞速：</b>平台会定期探测各镜像可用性，优先选择稳定可达的线路。</li>
              <li><b>断点续传：</b>下载中断后重新点击即可从断点继续，无需从头再来。</li>
              <li><b>代理兜底：</b>所有镜像都不可用时，仍可通过平台代理下载，保证「下得到」。</li>
            </ul>
            <DocSummary>
              国内访问会被自动引到<b>最快镜像</b>；中断可续传，全部镜像不可用时还有代理兜底，
              基本不需要你手动做选择。
            </DocSummary>
          </section>

          {/* 04 GitHub 加速 */}
          <section className="doc-section">
            <DocHeading id="github">GitHub 加速</DocHeading>
            <p className="doc-p">
              GitHub 的 Release 资产与 raw 源码文件服务器在海外，国内直连常常很慢甚至超时。
              <Link to="/github" className="link-cyan"> GitHub 加速 </Link>
              页可以把任意 GitHub 地址转换为国内可达的加速直链。
            </p>
            <ul className="doc-list">
              <li><b>支持类型：</b>Release 资产、raw 源码文件、源码归档（zip / tar.gz）、Gist；blob 页面地址会自动转换为 raw 直链。</li>
              <li><b>断点续传：</b>加速直链透传 Range 请求，可直接交给 IDM / aria2 / curl -O / wget 使用。</li>
              <li><b>备用线路：</b>除本站代理外，同时提供社区公共 gh-proxy 前缀与 jsDelivr CDN 地址。</li>
              <li><b>git clone：</b>克隆走 Git 协议，需使用公共加速前缀（页面已生成单次克隆与全局配置命令）。</li>
            </ul>
            <Explainer variant="info" title="只加速 GitHub 自有域名">
              为保证服务不被滥用，加速接口仅允许 <code>github.com</code> 与 <code>*.githubusercontent.com</code> 域名，
              其他地址会被直接拒绝，因此无法被当作通用代理使用。
            </Explainer>
            <DocSummary>
              任何 GitHub 链接都可以丢进加速页换成国内直链，且支持<b>断点续传</b>；
              克隆仓库则需要使用页面生成的公共加速前缀。
            </DocSummary>
          </section>

          {/* 05 换源加速 */}
          <section className="doc-section">
            <DocHeading id="switch">换源加速</DocHeading>
            <p className="doc-p">
              <b>换源</b>是把包管理器默认的国外源替换为国内镜像。换源后下载与安装依赖的速度通常可提升
              10-50 倍，否则可能出现几十 KB/s 甚至超时。
            </p>
            <Explainer variant="warn" title="只改配置，不动已装软件">
              换源命令<b>只修改配置文件</b>，不会卸载任何软件，随时可以用回滚命令恢复官方源。
            </Explainer>
            <p className="doc-p">
              完整的命令、配置文件说明与回滚方式，见
              <Link to="/guides" className="link-cyan"> 换源指南</Link>。
              你也可以在
              <Link to="/tools" className="link-cyan"> 工具箱</Link>
              里先测速，挑最快的镜像再换源。
            </p>
            <p className="doc-p">目前覆盖的常用源：</p>
            <ul className="doc-list">
              <li><b>Python / AI：</b>pip、conda（含 conda-forge）、huggingface（模型与数据集）</li>
              <li><b>前端 / Node：</b>npm、yarn、pnpm</li>
              <li><b>JVM / 构建：</b>maven、gradle</li>
              <li><b>其他语言：</b>cargo、go、composer、gem</li>
              <li><b>系统与容器：</b>apt、brew、docker（镜像加速器）、flutter（Dart pub）</li>
            </ul>
            <DocSummary>
              换源<b>只改配置文件</b>、不动已装软件，出问题用回滚命令一键还原官方源。
              先测速再换源，通常能提速 10-50 倍。
            </DocSummary>
          </section>

          {/* 06 配置环境变量 */}
          <section className="doc-section">
            <DocHeading id="env">配置环境变量</DocHeading>
            <p className="doc-p">
              安装完 Python / Node.js / Go / Rust / Java 后，终端却提示「命令找不到」，通常是因为
              <b> PATH 环境变量</b>没有配好——系统不知道去哪里找可执行文件。
            </p>
            <p className="doc-p">
              打开
              <Link to="/tools" className="link-cyan"> 开发者工具箱 → 环境变量配置</Link>，
              选择软件与操作系统，即可生成对应的配置命令（Windows 用 <code>setx</code>，
              macOS / Linux 写入 <code>.zshrc</code> / <code>.bashrc</code>）。
            </p>
            <DocSummary>
              遇到「命令找不到」先想 <b>PATH</b>：到工具箱按软件与系统生成配置命令，
              复制执行后<b>重开终端</b>即可生效。
            </DocSummary>
          </section>

          {/* 07 历史版本 */}
          <section className="doc-section">
            <DocHeading id="versions">历史版本</DocHeading>
            <p className="doc-p">
              软件详情页的下载弹窗支持<b>切换版本</b>。需要兼容老项目或特定运行环境时，可以下拉选择历史版本，
              镜像源链接会自动跟随版本变化。
            </p>
            <ul className="doc-list">
              <li>默认展示<b>本平台镜像</b>（服务端多源竞速，最稳定）。</li>
              <li>历史版本会带「历史版本」标记，并支持一键复制直链。</li>
              <li>链接使用不含版本号的固定地址，因此收藏或分享后不会因版本更新而失效。</li>
            </ul>
            <DocSummary>
              在下载弹窗里即可切换到历史版本；链接是<b>版本无关</b>的固定地址，
              收藏或分享后不会因升级而失效。
            </DocSummary>
          </section>

          {/* 08 校验和验证 */}
          <section className="doc-section">
            <DocHeading id="checksum">校验和验证</DocHeading>
            <p className="doc-p">
              软件详情页提供 <b>SHA256 校验和</b>。下载完成后核对一次，即可确认文件完整、未被篡改或损坏。
            </p>
            <div className="doc-cmd-group">
              <span className="doc-cmd-label">Windows PowerShell</span>
              <DocCmd text="Get-FileHash 文件名 -Algorithm SHA256" />
              <span className="doc-cmd-label">macOS / Linux</span>
              <DocCmd text="shasum -a 256 文件名" />
              <span className="doc-cmd-label">Windows CMD</span>
              <DocCmd text="certutil -hashfile 文件名 SHA256" />
            </div>
            <DocSummary>
              花 10 秒核对一次 SHA256，就能确认文件<b>完整、未被篡改或损坏</b>，
              是防止装到盗版包最简单有效的一步。
            </DocSummary>
          </section>

          {/* 09 键盘快捷键 */}
          <section className="doc-section">
            <DocHeading id="shortcuts">键盘快捷键</DocHeading>
            <p className="doc-p">用键盘也能快速完成常用操作：</p>
            <div className="doc-kbd-table">
              {SHORTCUTS.map((s) => (
                <div className="doc-kbd-row" key={s.desc}>
                  <span className="doc-kbd-keys">
                    {s.keys.map((k, i) => (
                      <span key={k} className="doc-kbd-key-wrap">
                        {i > 0 && <span className="doc-kbd-plus">+</span>}
                        <kbd>{k}</kbd>
                      </span>
                    ))}
                  </span>
                  <span className="doc-kbd-desc">{s.desc}</span>
                </div>
              ))}
            </div>
            <p className="doc-p doc-p-dim">
              按下 <kbd>?</kbd> 可在任意页面唤起快捷键帮助面板。
            </p>
            <DocSummary>
              记住 <kbd>Ctrl</kbd>+<kbd>K</kbd> 快速搜索、<kbd>?</kbd> 查看帮助，
              大部分操作都能少碰鼠标。
            </DocSummary>
          </section>

          {/* 10 常见问题 */}
          <section className="doc-section">
            <DocHeading id="faq">常见问题</DocHeading>
            <div className="doc-faq">
              <details className="doc-faq-item">
                <summary>下载速度还是很慢怎么办？</summary>
                <p>
                  可在下载弹窗中切换到其他镜像源重试；若全部较慢，通常是所处网络到镜像节点的链路问题，
                  可稍后重试。国内线路正常时可达数 MB/s。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>换源后出问题如何恢复？</summary>
                <p>
                  换源指南每个包管理器都提供<b>回滚命令</b>，执行后即恢复官方源，已安装的软件不受影响。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>为什么显示的版本和旧版本号不一样？</summary>
                <p>
                  平台会自动同步各软件的最新稳定版，版本号随同步更新。下载链接使用固定地址，
                  因此旧链接不会失效，始终指向当前最新（或你选定的）版本。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>找不到想要的软件？</summary>
                <p>
                  先试试中文名或俗称（如「火狐」→ Firefox、「大模型」→ Ollama、「json 处理」→ jq）。
                  若仍未收录，说明暂未进入目录，后续会持续扩充。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>下载的文件安全吗？</summary>
                <p>
                  文件均来自软件官方发行渠道，平台只做镜像与转发，不修改内容。建议下载后用
                  SHA256 校验和核对一次。
                </p>
              </details>
            </div>
            <DocSummary>
              下载慢多为镜像链路问题，<b>换个镜像源</b>通常即可解决；换源出问题用<b>回滚命令</b>还原；
              文件安全则靠<b>SHA256 校验</b>兜底。
            </DocSummary>
          </section>

          {/* 11 关于本项目 */}
          <section className="doc-section">
            <DocHeading id="about">关于本项目</DocHeading>
            <p className="doc-p">
              MIRROR_STATION 由 Cloudflare Workers + React 构建：后端负责目录同步、镜像探测与下载重定向，
              前端提供目录检索、换源指南与开发者工具箱。
            </p>
            <div className="doc-meta-grid">
              <div className="doc-meta-item">
                <span className="doc-meta-k">后端</span>
                <span className="doc-meta-v">Cloudflare Workers + Hono</span>
              </div>
              <div className="doc-meta-item">
                <span className="doc-meta-k">前端</span>
                <span className="doc-meta-v">React + Vite</span>
              </div>
              <div className="doc-meta-item">
                <span className="doc-meta-k">目录同步</span>
                <span className="doc-meta-v">每日定时同步上游版本</span>
              </div>
              <div className="doc-meta-item">
                <span className="doc-meta-k">镜像策略</span>
                <span className="doc-meta-v">国内多源竞速 + 代理兜底</span>
              </div>
            </div>
            <Explainer variant="info" title="想贡献或反馈？">
              收录更多软件、补充镜像规则或改进交互，都欢迎提出。你可以从
              <Link to="/" className="link-cyan"> 软件目录</Link> 开始体验完整流程。
            </Explainer>
            <DocSummary>
              本站由 <b>Cloudflare Workers + React</b> 驱动，靠「每日目录同步 + 国内多源竞速」工作；
              欢迎通过失效反馈入口告诉我们你希望收录的软件。
            </DocSummary>
          </section>

          {/* 返回顶部 */}
          <nav className="doc-pager" aria-label="小节导航">
            <a className="doc-pager-link next" href="#intro">
              <span className="doc-pager-dir">回到开头</span>
              <span className="doc-pager-label">平台简介</span>
            </a>
          </nav>
        </article>
      </div>
    </>
  );
}