/**
 * database 类软件的 platformUrls / versionSync 配置
 *
 * 新增软件：在此对象内追加一条 `'<id>': { platformUrls?, versionSync, checksums? }`。
 * id 必须与 workers/src/data/catalog.json 中的条目 id 一致。
 */
export default {
  'redis-7.2.3': {
    // Windows 无官方构建，采用社区维护的 redis-windows（跟随上游版本，当前 8.x）；
    // macOS/Linux 走 redis.io 官方源码包。两者版本号同源，故可共用一个 version。
    platformUrls: {
      windows: 'https://github.com/redis-windows/redis-windows/releases/download/{version}/Redis-{version}-Windows-x64-msys2-with-Service.zip',
      macos: 'https://download.redis.io/releases/redis-{version_no_v}.tar.gz',
      linux: 'https://download.redis.io/releases/redis-{version_no_v}.tar.gz',
    },
    versionSync: {
      type: 'github-releases',
      repo: 'redis-windows/redis-windows',
      // 发行版资产名随版本变化，用正则自愈，避免模板拼错
      assetMatch: {
        windows: '^Redis-[\\d.]+-Windows-x64-msys2-with-Service\\.zip$',
      },
    },
  },
  'mysql-8.2.0': {
    // id 保持稳定（历史链接兼容），当前目录版本已升级到 9.7 LTS 系列。
    // 直连官方 CDN（cdn.mysql.com）而非 dev.mysql.com/get 跳转器：
    // 后者对数据中心 IP 有反爬限制，Worker 侧会稳定失败。
    platformUrls: {
      windows: 'https://cdn.mysql.com/Downloads/MySQL-{version_major_minor}/mysql-{version}-winx64.msi',
      macos: 'https://cdn.mysql.com/Downloads/MySQL-{version_major_minor}/mysql-{version}-macos15-arm64.dmg',
      linux: 'https://cdn.mysql.com/Downloads/MySQL-{version_major_minor}/mysql-{version}-linux-glibc2.28-x86_64.tar.xz',
    },
    // 官方下载页对数据中心 IP 返回 403；改用 GitHub Tags API 跟踪
    // 9.7 LTS 版本线（tag 形如 mysql-9.7.4.1），按版本号取最高补丁。
    versionSync: {
      type: 'github-tags',
      repo: 'mysql/mysql-server',
      tagRegex: '^mysql-(9\\.7\\.[0-9]+(?:\\.[0-9]+)?)$',
    },
  },
  'postgresql-16.1': {
    // Windows/macOS 用 EDB 官方安装包；EDB 不提供 Linux 安装包
    // （其 linux 路径恒定 403），故 Linux 改指 postgresql.org 官方源码包。
    platformUrls: {
      windows: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-windows-x64.exe',
      macos: 'https://get.enterprisedb.com/postgresql/postgresql-{version}-1-osx.dmg',
      linux: 'https://ftp.postgresql.org/pub/source/v{version}/postgresql-{version}.tar.gz',
    },
    // postgresql.org/versions.json 只分别给出 major 与 latestMinor 两个独立字段，
    // 拼成完整 "X.Y" 需要连接两字段（当前同步器不支持），故保留静态。
    versionSync: { type: 'static' },
  },
  'mongodb-7.0.4': {
    platformUrls: {
      windows: 'https://fastdl.mongodb.com/windows/mongodb-windows-x86_64-{version}.zip',
      macos: 'https://fastdl.mongodb.com/osx/mongodb-macos-x86_64-{version}.tgz',
      linux: 'https://fastdl.mongodb.com/linux/mongodb-linux-x86_64-ubuntu2204-{version}.tgz',
    },
    versionSync: {
      type: 'json-api',
      // downloads.mongodb.org/current.json 的 versions[0] 为当前最新正式版（如 9.0.2）。
      // 仅取顶层数组下标（同步器的 pick.where 只能作用于顶层数组，无法筛选嵌套的 versions）。
      url: 'https://downloads.mongodb.org/current.json',
      jsonPath: { version: 'versions.0.version' },
    },
  },
};
