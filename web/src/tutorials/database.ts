/**
 * 数据库类软件专题教程
 *
 * 覆盖 id：redis-7.2.3、mysql-8.2.0、postgresql-16.1、mongodb-7.0.4
 * 安装包文件名与 workers/src/data/catalog.json 的 platformUrls 保持一致。
 * 换源仅使用「华为云 mirrors.huaweicloud.com」与「南京大学 mirror.nju.edu.cn」。
 */
import type { SoftwareTutorial } from './types';

const TUTORIALS: Record<string, SoftwareTutorial> = {
  // ============================== Redis ==============================
  'redis-7.2.3': {
    installSteps: [
      {
        title: '下载并解压 Redis 安装包',
        desc:
          'Windows 下载 Redis-8.10.2-Windows-x64-msys2-with-Service.zip，右键解压到 C:\\redis；' +
          'Linux / macOS 下载源码包 redis-8.10.2.tar.gz 后解压。',
        command:
          'Windows: tar -xf Redis-8.10.2-Windows-x64-msys2-with-Service.zip\n' +
          'Linux/macOS: tar -xzf redis-8.10.2.tar.gz',
      },
      {
        title: 'Linux / macOS 编译并安装',
        desc: '进入解压后的源码目录，编译并安装到系统路径（Windows 版为免编译的现成二进制，可跳过此步）。',
        command: 'cd redis-8.10.2 && make && sudo make install',
      },
      {
        title: '启动 Redis 服务',
        desc:
          'Windows 双击 redis-server.exe 启动，或运行服务注册脚本 install_redis_service.bat 注册为开机自启；' +
          'Linux / macOS 使用配置文件启动。',
        command: 'redis-server ./redis.conf',
      },
      {
        title: '验证服务是否正常',
        desc: '另开一个终端执行 redis-cli ping，返回 PONG 表示 Redis 已正常运行。',
        command: 'redis-cli ping   # 期望输出 PONG',
      },
    ],
    swapCommands: [
      {
        title: 'pip 换源到华为云',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple',
        desc: '安装 redis-py 等 Redis 客户端时加速，仅替换 PyPI 下载源。',
      },
      {
        title: 'pip 换源到南京大学',
        command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple',
        desc: '华为云源较慢时可改用南大镜像。',
      },
      {
        title: 'npm 换源到华为云',
        command: 'npm config set registry https://mirrors.huaweicloud.com/repository/npm/',
        desc: '安装 ioredis 等 Node.js 客户端时加速。',
      },
      {
        title: 'npm 换源到南京大学',
        command: 'npm config set registry https://mirror.nju.edu.cn/npm/',
        desc: '华为云源较慢时可改用南大镜像。',
      },
    ],
    plugins: [
      {
        name: 'redis-py（Python 客户端）',
        purpose: 'Python 程序连接与操作 Redis 的官方客户端。',
        installCmd: 'pip install redis -i https://mirrors.huaweicloud.com/repository/pypi/simple',
      },
      {
        name: 'ioredis（Node.js 客户端）',
        purpose: 'Node.js 下高性能 Redis 客户端，支持 Promise 与集群。',
        installCmd: 'npm install ioredis --registry=https://mirrors.huaweicloud.com/repository/npm/',
      },
    ],
    firstRun: [
      {
        title: '设置访问密码',
        desc: '编辑 redis.conf，找到 requirepass 一行，去掉注释并改成强密码，避免未授权访问。',
        command: 'requirepass 你的强密码',
      },
      {
        title: '限制监听范围',
        desc: '将 bind 设置为 127.0.0.1，仅本机可访问；确需远程访问时再按需放开并务必开启密码。',
        command: 'bind 127.0.0.1',
      },
      {
        title: '重启并验证认证',
        desc: '保存配置后重启 Redis，使用密码连接验证。',
        command: 'redis-cli -a 你的强密码 ping   # 期望输出 PONG',
      },
    ],
    tips: [
      '务必设置强密码（requirepass），Redis 默认无密码，暴露到公网会被瞬间入侵。',
      '不要将 6379 端口直接暴露到公网，优先只监听 127.0.0.1 或通过防火墙/内网访问。',
      '生产环境保持 protected-mode yes，并使用 ACL 为不同应用分配最小权限账号。',
    ],
  },

  // ============================== MySQL ==============================
  'mysql-8.2.0': {
    installSteps: [
      {
        title: '下载并运行安装包',
        desc:
          'Windows 双击运行 mysql-8.2.0-winx64.msi；macOS 打开 mysql-8.2.0-macos13-arm64.dmg；' +
          'Linux 解压 mysql-8.2.0-linux-glibc2.17-x86_64.tar.xz 到安装目录。',
        command: 'Linux: tar -xJf mysql-8.2.0-linux-glibc2.17-x86_64.tar.xz',
      },
      {
        title: '按向导完成安装（Windows / macOS）',
        desc:
          '选择 Setup Type（推荐 Server only 或 Custom），一路下一步；端口保持 3306，' +
          '在配置界面设置 root 账号的强密码。',
      },
      {
        title: '（Linux）初始化数据目录',
        desc: '首次使用需初始化数据目录，命令执行完会在输出中给出临时 root 密码，请及时记录。',
        command:
          'cd mysql-8.2.0-linux-glibc2.17-x86_64 && bin/mysqld --initialize --user=mysql --basedir=$PWD --datadir=$PWD/data',
      },
      {
        title: '启动 MySQL 服务',
        desc: 'Windows 在「服务」中启动 MySQL82，或命令行启动；Linux 用 mysqld_safe 后台启动。',
        command: 'Windows: net start MySQL82\nLinux: bin/mysqld_safe --user=mysql &',
      },
      {
        title: '验证安装',
        desc: '查看客户端版本，并用 root 登录确认服务可用。',
        command: 'mysql --version && mysql -u root -p',
      },
    ],
    swapCommands: [
      {
        title: 'pip 换源到华为云',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple',
        desc: '安装 pymysql / mysql-connector 等 Python 连接器时加速。',
      },
      {
        title: 'pip 换源到南京大学',
        command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple',
        desc: '华为云源较慢时可改用南大镜像。',
      },
      {
        title: 'npm 换源到华为云',
        command: 'npm config set registry https://mirrors.huaweicloud.com/repository/npm/',
        desc: '安装 mysql2 等 Node.js 连接器时加速。',
      },
      {
        title: 'npm 换源到南京大学',
        command: 'npm config set registry https://mirror.nju.edu.cn/npm/',
        desc: '华为云源较慢时可改用南大镜像。',
      },
    ],
    plugins: [
      {
        name: 'mysql2（Node.js 连接器）',
        purpose: 'Node.js 下连接 MySQL 的推荐驱动，支持 Promise 与连接池。',
        installCmd: 'npm install mysql2 --registry=https://mirrors.huaweicloud.com/repository/npm/',
      },
      {
        name: 'PyMySQL（Python 连接器）',
        purpose: '纯 Python 实现的 MySQL 客户端，无需额外编译依赖。',
        installCmd: 'pip install pymysql -i https://mirrors.huaweicloud.com/repository/pypi/simple',
      },
    ],
    firstRun: [
      {
        title: '执行安全初始化',
        desc: '运行官方安全脚本：设置 root 密码强度、删除匿名用户、禁止 root 远程登录、删除测试库。',
        command: 'mysql_secure_installation',
      },
      {
        title: '按需创建业务账号',
        desc: '不要用 root 跑业务，创建专用账号并只授予必要权限。',
        command:
          "mysql -u root -p -e \"CREATE USER 'app'@'localhost' IDENTIFIED BY '强密码'; GRANT ALL ON appdb.* TO 'app'@'localhost'; FLUSH PRIVILEGES;\"",
      },
      {
        title: '确认服务已启动',
        desc: '登录后执行状态命令，确认版本与运行状态正常。',
        command: 'mysql -u root -p -e "SELECT VERSION();"',
      },
    ],
    tips: [
      '务必为 root 设置强密码，并删除匿名用户与测试数据库。',
      '不要将 3306 端口暴露到公网，仅允许内网或受信任 IP 访问。',
      '禁止 root 从远程登录，业务使用最小权限的独立账号。',
    ],
  },

  // ============================ PostgreSQL ============================
  'postgresql-16.1': {
    installSteps: [
      {
        title: '下载并运行安装包',
        desc:
          'Windows 双击运行 postgresql-16.1-1-windows-x64.exe；macOS 打开 postgresql-16.1-1-osx.dmg；' +
          'Linux 可编译源码包 postgresql-16.1.tar.gz。',
      },
      {
        title: '按向导完成安装（Windows / macOS）',
        desc:
          '选择安装目录，设置超级用户 postgres 的强密码，端口保持默认 5432，一路下一步完成安装。',
      },
      {
        title: '（Linux）编译并安装',
        desc: '解压源码后配置、编译并安装到系统路径。',
        command: 'tar -xzf postgresql-16.1.tar.gz && cd postgresql-16.1 && ./configure && make && sudo make install',
      },
      {
        title: '（Linux）初始化数据库集群',
        desc: '创建数据目录并初始化，initdb 会创建超级用户 postgres。',
        command: 'sudo -u postgres initdb -D /var/lib/pgsql/data',
      },
      {
        title: '启动 PostgreSQL 服务',
        desc: 'Windows 在「服务」中启动 postgresql-x64-16；Linux 用 pg_ctl 启动。',
        command: 'Linux: sudo -u postgres pg_ctl -D /var/lib/pgsql/data start',
      },
      {
        title: '验证安装',
        desc: '查看版本并登录数据库，确认服务正常。',
        command: 'psql --version && psql -U postgres -c "SELECT version();"',
      },
    ],
    swapCommands: [
      {
        title: 'pip 换源到华为云',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple',
        desc: '安装 psycopg 等 Python 驱动时加速。',
      },
      {
        title: 'pip 换源到南京大学',
        command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple',
        desc: '华为云源较慢时可改用南大镜像。',
      },
      {
        title: 'npm 换源到华为云',
        command: 'npm config set registry https://mirrors.huaweicloud.com/repository/npm/',
        desc: '安装 pg 等 Node.js 驱动时加速。',
      },
      {
        title: 'apt 换源到南京大学',
        command: "sudo sed -i 's|archive.ubuntu.com|mirror.nju.edu.cn|g' /etc/apt/sources.list",
        desc: 'Linux 上用发行版源安装 PostgreSQL 时加速，仅替换系统软件源地址。',
      },
    ],
    plugins: [
      {
        name: 'psycopg（Python 驱动）',
        purpose: 'PostgreSQL 官方推荐的 Python 驱动，支持异步。',
        installCmd: 'pip install "psycopg[binary]" -i https://mirrors.huaweicloud.com/repository/pypi/simple',
      },
      {
        name: 'pg（Node.js 驱动）',
        purpose: 'Node.js 连接 PostgreSQL 的主流驱动。',
        installCmd: 'npm install pg --registry=https://mirrors.huaweicloud.com/repository/npm/',
      },
    ],
    firstRun: [
      {
        title: '为 postgres 设置密码',
        desc: '登录后修改超级用户密码，避免空密码或弱密码。',
        command: "psql -U postgres -c \"ALTER USER postgres WITH PASSWORD '强密码';\"",
      },
      {
        title: '配置客户端认证方式',
        desc: '编辑 pg_hba.conf，远程连接使用 scram-sha-256 加密认证，拒绝 trust 明文方式。',
        command: 'host all all 0.0.0.0/0 scram-sha-256',
      },
      {
        title: '限制监听地址',
        desc: '在 postgresql.conf 中将 listen_addresses 设为本地或内网地址，重启生效。',
        command: 'listen_addresses = \'localhost\'',
      },
    ],
    tips: [
      '务必为 postgres 用户设置强密码，不要使用默认或空密码。',
      '不要将 5432 端口暴露到公网，仅允许内网或受信任 IP 连接。',
      'pg_hba.conf 中使用 scram-sha-256 认证，禁止 trust / md5 明文或弱认证。',
    ],
  },

  // ============================== MongoDB ==============================
  'mongodb-7.0.4': {
    installSteps: [
      {
        title: '下载并解压安装包',
        desc:
          'Windows 解压 mongodb-windows-x86_64-7.0.4.zip；macOS 解压 mongodb-macos-x86_64-7.0.4.tgz；' +
          'Linux 解压 mongodb-linux-x86_64-ubuntu2204-7.0.4.tgz。',
        command:
          'Windows: tar -xf mongodb-windows-x86_64-7.0.4.zip\n' +
          'macOS: tar -xzf mongodb-macos-x86_64-7.0.4.tgz\n' +
          'Linux: tar -xzf mongodb-linux-x86_64-ubuntu2204-7.0.4.tgz',
      },
      {
        title: '创建数据与日志目录',
        desc: 'MongoDB 不会自动创建数据目录，需手动建好数据目录和日志目录。',
        command: 'mkdir -p data/db data/log',
      },
      {
        title: '启动 mongod 服务',
        desc: '指定数据目录启动数据库进程，日志写入日志文件。',
        command: 'mongod --dbpath ./data/db --logpath ./data/log/mongod.log --fork',
      },
      {
        title: '（Windows）注册为系统服务',
        desc: 'Windows 可将 mongod 注册为服务，实现开机自启；Linux 可编写 systemd 单元。',
        command: 'mongod --dbpath ./data/db --logpath ./data/log/mongod.log --install --serviceName MongoDB',
      },
      {
        title: '验证安装',
        desc: '查看服务端版本，并用 mongosh 连接确认可用。',
        command: 'mongod --version && mongosh',
      },
    ],
    swapCommands: [
      {
        title: 'pip 换源到华为云',
        command: 'pip config set global.index-url https://mirrors.huaweicloud.com/repository/pypi/simple',
        desc: '安装 pymongo 等 Python 驱动时加速。',
      },
      {
        title: 'pip 换源到南京大学',
        command: 'pip config set global.index-url https://mirror.nju.edu.cn/pypi/web/simple',
        desc: '华为云源较慢时可改用南大镜像。',
      },
      {
        title: 'npm 换源到华为云',
        command: 'npm config set registry https://mirrors.huaweicloud.com/repository/npm/',
        desc: '安装 mongodb / mongoose 等 Node.js 驱动时加速。',
      },
      {
        title: 'npm 换源到南京大学',
        command: 'npm config set registry https://mirror.nju.edu.cn/npm/',
        desc: '华为云源较慢时可改用南大镜像。',
      },
    ],
    plugins: [
      {
        name: 'mongodb（Node.js 驱动）',
        purpose: 'MongoDB 官方 Node.js 驱动。',
        installCmd: 'npm install mongodb --registry=https://mirrors.huaweicloud.com/repository/npm/',
      },
      {
        name: 'PyMongo（Python 驱动）',
        purpose: 'MongoDB 官方 Python 驱动，使用广泛。',
        installCmd: 'pip install pymongo -i https://mirrors.huaweicloud.com/repository/pypi/simple',
      },
    ],
    firstRun: [
      {
        title: '创建管理员账号',
        desc: '连接后先在 admin 库创建管理员用户，再启用认证。',
        command:
          "mongosh -e \"use admin; db.createUser({user:'admin', pwd:'强密码', roles:[{role:'root', db:'admin'}]})\"",
      },
      {
        title: '启用身份认证',
        desc: '编辑配置文件开启 authorization，重启后所有连接都需账号密码。',
        command: 'security:\n  authorization: enabled',
      },
      {
        title: '限制监听地址',
        desc: '设置 bindIp 为 127.0.0.1 或内网地址，避免数据库直接暴露到公网。',
        command: 'net:\n  bindIp: 127.0.0.1',
      },
    ],
    tips: [
      '务必创建管理员账号并开启 authorization，MongoDB 默认无认证。',
      '不要将 27017 端口暴露到公网，bindIp 限制为 127.0.0.1 或内网地址。',
      '为不同业务创建最小权限的独立数据库用户，定期轮换密码。',
    ],
  },
};

export default TUTORIALS;
