import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import TocSidebar from '../components/TocSidebar';
import type { TocItem } from '../components/TocSidebar';
import CopyButton from '../components/CopyButton';
import Explainer, { StepsStrip } from '../components/Explainer';

/** 站点规范域名（与 robots.txt / sitemap / 预渲染页保持一致） */
const SITE_ORIGIN = 'https://kodao.site';

/** 页面目录（同时作为侧边栏概要与小节顺序的单一真相来源） */
const QS_SECTIONS: TocItem[] = [
  { id: 'first-download', label: '第一次下载', hint: '四步拿到安装包' },
  { id: 'avoid-piracy', label: '如何避免盗版', hint: '认准官方与校验' },
  { id: 'speed-up', label: '安装后加速换源', hint: '依赖安装提速' },
  { id: 'slow-fail', label: '下载慢 / 失败', hint: '排查与兜底' },
  { id: 'popular', label: '热门软件快速上手', hint: '高频软件直达' },
];

/** 热门软件速查 — 按场景分组，链接使用版本无关 slug，避免版本升级后失效 */
const POPULAR_GROUPS: { group: string; icon: string; items: { slug: string; name: string }[] }[] = [
  {
    group: '浏览器',
    icon: '\u25A6',
    items: [
      { slug: 'chrome', name: 'Google Chrome' },
      { slug: 'firefox', name: 'Mozilla Firefox' },
      { slug: 'edge', name: 'Microsoft Edge' },
      { slug: 'brave', name: 'Brave' },
    ],
  },
  {
    group: '代码编辑器',
    icon: '\u2318',
    items: [
      { slug: 'vscode', name: 'Visual Studio Code' },
      { slug: 'cursor', name: 'Cursor' },
      { slug: 'sublime-text', name: 'Sublime Text' },
      { slug: 'neovim', name: 'Neovim' },
    ],
  },
  {
    group: '开发工具',
    icon: '\u2699',
    items: [
      { slug: 'git', name: 'Git' },
      { slug: 'docker-desktop', name: 'Docker Desktop' },
      { slug: 'postman', name: 'Postman' },
      { slug: '7zip', name: '7-Zip' },
    ],
  },
  {
    group: '语言运行时',
    icon: '\u21BB',
    items: [
      { slug: 'python', name: 'Python' },
      { slug: 'node', name: 'Node.js' },
      { slug: 'go', name: 'Go' },
      { slug: 'rust-latest', name: 'Rust' },
    ],
  },
  {
    group: '安全与隐私',
    icon: '\u26BF',
    items: [
      { slug: 'tor-browser', name: 'Tor Browser' },
      { slug: 'keepassxc', name: 'KeePassXC' },
      { slug: 'veracrypt', name: 'VeraCrypt' },
      { slug: 'cryptomator', name: 'Cryptomator' },
    ],
  },
  {
    group: '多媒体',
    icon: '\u25B6',
    items: [
      { slug: 'vlc', name: 'VLC' },
      { slug: 'gimp', name: 'GIMP' },
      { slug: 'blender', name: 'Blender' },
      { slug: 'audacity', name: 'Audacity' },
    ],
  },
];

/** 小节标题 — 带序号与锚点链接 */
function QsHeading({ id, children }: { id: string; children: ReactNode }) {
  const idx = QS_SECTIONS.findIndex((s) => s.id === id) + 1;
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
function QsCmd({ text }: { text: string }) {
  return (
    <div className="cmd-block">
      <span className="cmd-prompt">$</span>
      <code className="cmd-text">{text}</code>
      <CopyButton text={text} label="复制" />
    </div>
  );
}

/**
 * 快速上手专题页 /quickstart
 *
 * 按「新手场景」而非功能组织，一个零基础用户可以从头读到会：
 * 1. 第一次下载  2. 如何避免盗版与捆绑  3. 安装后加速换源  4. 下载慢/失败怎么办  5. 热门软件直达
 */
export default function QuickStartPage() {
  const [progress, setProgress] = useState(0);

  // SEO：动态 title / meta description / canonical
  useEffect(() => {
    const prevTitle = document.title;
    const descMeta = document.querySelector('meta[name="description"]');
    const prevDesc = descMeta?.getAttribute('content') ?? '';
    const canonical = document.querySelector('link[rel="canonical"]');
    const prevCanonical = canonical?.getAttribute('href') ?? '';
    const newTitle = '快速上手 · 下载 / 校验 / 换源 新手一条龙 | MIRROR_STATION';
    const newDesc =
      '新手快速上手：四步完成一次安全下载，教你识别盗版与捆绑安装包，安装后一键换源加速，下载慢或失败时的排查与兜底方法，并直达热门软件安装指南。';
    document.title = newTitle;
    if (descMeta) descMeta.setAttribute('content', newDesc);
    if (canonical) canonical.setAttribute('href', `${SITE_ORIGIN}/quickstart/`);
    return () => {
      document.title = prevTitle;
      if (descMeta) descMeta.setAttribute('content', prevDesc);
      if (canonical) canonical.setAttribute('href', prevCanonical);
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
        <div className="page-eyebrow">QUICKSTART // 快速上手</div>
        <h1 className="page-title">
          快速<span className="accent">上手</span>
          <span className="cursor" aria-hidden="true" />
        </h1>
        <p className="page-sub">
          零基础也不怕。跟着下面 5 个场景走一遍，你就能安全、快速地下载并装好任意软件，还能避开盗版与捆绑安装包。
        </p>
      </div>

      {/* 阅读指引 */}
      <div className="read-guide reveal" style={{ animationDelay: '40ms' }}>
        <div className="read-guide-item">
          <span className="read-guide-k">适用人群</span>
          <span className="read-guide-v">第一次下载开源软件、担心下到盗版的新手</span>
        </div>
        <div className="read-guide-item">
          <span className="read-guide-k">预计阅读</span>
          <span className="read-guide-v">约 4 分钟，5 个场景按需跳读</span>
        </div>
        <div className="read-guide-item">
          <span className="read-guide-k">读完你能</span>
          <span className="read-guide-v">安全下载、校验文件、换源加速并排查下载问题</span>
        </div>
      </div>

      <div className="docs-layout reveal" style={{ animationDelay: '60ms' }}>
        {/* 左侧：目录概要侧边栏 */}
        <TocSidebar items={QS_SECTIONS} title="上手路线">
          <div className="toc-quicklinks">
            <span className="toc-quicklinks-title">快捷入口</span>
            <Link to="/" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u25A6'}</span> 软件目录
            </Link>
            <Link to="/guides" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u21C4'}</span> 换源指南
            </Link>
            <Link to="/docs" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u2261'}</span> 使用文档
            </Link>
            <Link to="/github" className="toc-quicklink">
              <span className="toc-quicklink-icon">{'\u238B'}</span> GitHub 加速
            </Link>
          </div>
        </TocSidebar>

        {/* 右侧：文章主体 */}
        <article className="doc-article">
          {/* 01 第一次下载 */}
          <section className="doc-section">
            <QsHeading id="first-download">第一次下载</QsHeading>
            <p className="doc-p">
              整个过程只有四步：<b>搜索 → 选镜像下载 → 校验文件 → 按指南安装</b>。
              全程不需要注册，也不用去搜索结果里找不知名的第三方下载站。
            </p>
            <StepsStrip
              steps={[
                { n: 1, label: '搜索并打开软件' },
                { n: 2, label: '点下载选镜像' },
                { n: 3, label: '校验 SHA256' },
                { n: 4, label: '照安装指南装好' },
              ]}
            />
            <ol className="doc-steps">
              <li>
                在
                <Link to="/" className="link-cyan"> 软件目录 </Link>
                的搜索框输入软件名（支持中文与俗称，如「谷歌浏览器」「大模型」），或按左侧类别浏览。
              </li>
              <li>
                进入详情页后点击<b>「下载」</b>按钮，在弹窗中选择一个镜像源（默认已推荐最快线路）开始下载。
                详情页会显示文件大小与支持平台，先确认是否适合你的系统。
              </li>
              <li>
                下载完成后，用详情页给出的 <b>SHA256 校验和</b>核对一次文件，确认没有下载损坏或被替换。
                复制校验命令即可，无需手写。
              </li>
              <li>
                回到详情页切换到<b>「安装指南」</b>板块，按 <b>1 → N</b> 的步骤操作；
                带命令的步骤可直接点「复制」粘贴到终端执行。
              </li>
            </ol>
            <Explainer variant="info" title="校验文件只需一条命令">
              在文件所在目录打开终端，执行下面对应系统的命令，把输出与详情页的校验和对比即可（大小写不敏感）。
            </Explainer>
            <div className="doc-cmd-group">
              <span className="doc-cmd-label">Windows PowerShell</span>
              <QsCmd text="Get-FileHash 文件名 -Algorithm SHA256" />
              <span className="doc-cmd-label">macOS / Linux</span>
              <QsCmd text="shasum -a 256 文件名" />
              <span className="doc-cmd-label">Windows CMD</span>
              <QsCmd text="certutil -hashfile 文件名 SHA256" />
            </div>
          </section>

          {/* 02 如何避免盗版 */}
          <section className="doc-section">
            <QsHeading id="avoid-piracy">如何避免盗版与捆绑安装包</QsHeading>
            <p className="doc-p">
              从搜索引擎下载软件时，最危险的不是「慢」，而是<b>下到被篡改的安装包</b>：
              体积莫名变大、安装时偷偷装上全家桶、甚至夹带木马。记住下面几条，基本可以完全避开。
            </p>
            <Explainer variant="warn" title="认准两件事：官方渠道 + 文件校验">
              本站所有文件都<b>直接来自软件官方发行渠道</b>，只做镜像与转发，不修改任何内容。
              你也可以用详情页提供的<b>官方主页</b>按钮前往官网自行核对。
            </Explainer>
            <div className="qs-compare">
              <div className="qs-compare-col bad">
                <span className="qs-compare-head">这些要警惕</span>
                <ul className="doc-list">
                  <li>搜索结果的「XX 软件下载站」「高速下载器」「极速安装包」</li>
                  <li>需要先装下载器、或跳转到网盘才能拿到安装包</li>
                  <li>文件名叫「绿色版 / 破解版 / 免安装特别版」</li>
                  <li>安装过程中默认勾选了一堆与软件无关的程序</li>
                </ul>
              </div>
              <div className="qs-compare-col good">
                <span className="qs-compare-head">这些才安全</span>
                <ul className="doc-list">
                  <li>从本站镜像站下载，或直接前往软件<b>官方网站</b></li>
                  <li>下载后比对详情页给出的 <b>SHA256</b> 校验和</li>
                  <li>安装时留意每一步的勾选项，取消无关的附带安装</li>
                  <li>系统提示「未知发布者」时，先核对来源再决定是否继续</li>
                </ul>
              </div>
            </div>
            <p className="doc-p doc-p-dim">
              提示：本站在详情页提供「反馈下载失效」入口。若发现文件异常（损坏、被杀毒软件报毒），
              可一键反馈，我们会核实并下线该镜像。
            </p>
          </section>

          {/* 03 安装后加速换源 */}
          <section className="doc-section">
            <QsHeading id="speed-up">安装后加速换源</QsHeading>
            <p className="doc-p">
              很多人装完 Python、Node.js 或 Rust 后，发现后续 <code>pip install</code>、<code>npm install</code>
              依然很慢——这是因为包管理器的默认源在国外。<b>换源</b>就是把默认源换成国内镜像，
              通常能让依赖安装提速 <b>10-50 倍</b>。
            </p>
            <Explainer variant="info" title="换源只改配置，不动已装软件">
              换源命令只修改包管理器的配置文件，不会卸载或影响任何已安装的软件；
              每个命令都提供对应的<b>恢复官方源</b>方法，随时可以还原。
            </Explainer>
            <p className="doc-p">按你使用的工具，到换源指南里找到对应命令（也可在任意软件详情页的「换源命令」板块复制）：</p>
            <div className="doc-cards">
              <div className="doc-card">
                <span className="doc-card-icon">{'\u03C0'}</span>
                <span className="doc-card-title">Python / AI</span>
                <span className="doc-card-desc">pip、conda、huggingface</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2B21'}</span>
                <span className="doc-card-title">前端 / Node</span>
                <span className="doc-card-desc">npm、yarn、pnpm</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2699'}</span>
                <span className="doc-card-title">Rust / Go</span>
                <span className="doc-card-desc">cargo、go、composer</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2615'}</span>
                <span className="doc-card-title">JVM / 构建</span>
                <span className="doc-card-desc">maven、gradle</span>
              </div>
              <div className="doc-card">
                <span className="doc-card-icon">{'\u2318'}</span>
                <span className="doc-card-title">系统 / 容器</span>
                <span className="doc-card-desc">apt、brew、docker</span>
              </div>
            </div>
            <p className="doc-p">
              <Link to="/guides" className="btn btn-cyan">
                查看完整换源指南 <span className="arrow">{'\u2192'}</span>
              </Link>
            </p>
          </section>

          {/* 04 下载慢 / 失败 */}
          <section className="doc-section">
            <QsHeading id="slow-fail">下载慢 / 下载失败怎么办</QsHeading>
            <p className="doc-p">按下面顺序排查，绝大多数情况都能解决：</p>
            <div className="doc-faq">
              <details className="doc-faq-item" open>
                <summary>下载速度很慢</summary>
                <p>
                  在下载弹窗里<b>换一个镜像源</b>重试（如华为云、南京大学）。不同网络到各节点的链路质量不同，
                  换源往往能立刻提速。国内线路正常时可达数 MB/s。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>下载中断 / 卡住不动</summary>
                <p>
                  重新点击下载即可<b>断点续传</b>，无需从头再来。大文件建议用支持续传的下载工具
                  （如 aria2、IDM）接管直链。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>所有镜像都很慢或超时</summary>
                <p>
                  基本都是所处网络到镜像节点的临时链路问题。平台会自动<b>回退到代理下载</b>保证「下得到」，
                  也可以稍后重试。若长期异常，多半是本机网络或代理设置的问题。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>文件下载完却打不开 / 报损坏</summary>
                <p>
                  先用详情页的 <b>SHA256</b> 校验和核对文件；若不一致说明传输过程中损坏，
                  重新下载一次即可。若多次损坏或被杀毒软件报毒，请点击详情页的
                  <b>「反馈下载失效」</b>告知我们，核实后会下线该镜像。
                </p>
              </details>
              <details className="doc-faq-item">
                <summary>需要从 GitHub 下载但连不上</summary>
                <p>
                  GitHub 的 Release 资产服务器在海外，国内直连常常超时。用
                  <Link to="/github" className="link-cyan"> GitHub 加速 </Link>
                  页把地址转换成国内可达的加速直链，速度会明显改善。
                </p>
              </details>
            </div>
          </section>

          {/* 05 热门软件快速上手 */}
          <section className="doc-section">
            <QsHeading id="popular">热门软件快速上手</QsHeading>
            <p className="doc-p">
              下面是使用频率最高的软件。点击卡片会<b>直达其详情页的「安装指南」</b>，
              可按步骤完成下载、校验与安装。
            </p>
            <div className="qs-picks">
              {POPULAR_GROUPS.map((g) => (
                <div className="qs-pick-group" key={g.group}>
                  <span className="qs-pick-group-head">
                    <span className="qs-pick-icon" aria-hidden="true">{g.icon}</span>
                    {g.group}
                  </span>
                  <div className="qs-pick-list">
                    {g.items.map((it) => (
                      <Link key={it.slug} className="qs-pick" to={`/software/${it.slug}#install`}>
                        <span className="qs-pick-name">{it.name}</span>
                        <span className="qs-pick-arrow" aria-hidden="true">{'\u2192'}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <Explainer variant="info" title="找不到想要的软件？">
              先试中文名或俗称（如「火狐」→ Firefox、「大模型」→ Ollama、「json 处理」→ jq）。
              目录仍在持续扩充，也欢迎通过失效反馈入口告诉我们你希望收录的软件。
            </Explainer>
          </section>

          {/* 返回顶部 */}
          <nav className="doc-pager" aria-label="小节导航">
            <a className="doc-pager-link next" href="#first-download">
              <span className="doc-pager-dir">回到开头</span>
              <span className="doc-pager-label">第一次下载</span>
            </a>
          </nav>
        </article>
      </div>
    </>
  );
}
