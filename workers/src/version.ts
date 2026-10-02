/**
 * 后端版本号（单一数据源）。
 *
 * 根路由 `GET /` 与健康检查 `GET /api/health` 均从此处读取，
 * 避免两处硬编码导致的版本号不一致。发版时只需修改此文件，
 * 并同步各 package.json / csproj 的版本字段。
 */
export const APP_VERSION = '1.4.0';